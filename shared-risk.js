import { t } from "./shared-i18n.js";
// كشف الفيك لوكيشن — علامات مرجّحة مع سبب عربي لكل زيارة.
// قاعدة أساسية: مفيش حكم من علامة واحدة. كل علامة ليها وزن، والمجموع هو اللي يحدد المستوى.
// حد الويب: الـ Geolocation API مفيهوش أي علم عن mock، فده احتمال قوي مع سبب واضح، مش دليل قاطع.
import { haversine } from "./shared-utils.js";

export const RISK_CHECK = 30;     // من هنا: يحتاج مراجعة (أصفر)
export const RISK_SUSPECT = 60;   // من هنا: مشكوك فيه (أحمر)
export const RISK_LABEL = { ok: "OK", check: "Needs review", suspect: "Suspected", unknown: "No location data" };

const num = v => (typeof v === "number" && isFinite(v) ? v : null);
const r6 = v => (num(v) == null ? null : Math.round(v * 1e6) / 1e6);

// يحوّل قراءة الموقع لكتلة geo تُخزَّن مع الزيارة. حقول جديدة فقط، والعقد القديم كما هو.
export function geoOf(pos, saveAtMs) {
  if (!pos || num(pos.lat) == null || num(pos.lng) == null) return null;
  return {
    lat: r6(pos.lat), lon: r6(pos.lng),
    accuracy: num(pos.accuracy),
    altitude: num(pos.altitude),
    altitudeAccuracy: num(pos.altitudeAccuracy),
    heading: num(pos.heading),
    speed: num(pos.speed),
    ts: num(pos.ts),                 // وقت القراءة نفسه (ms) كما رجّعه المتصفح
    saveAt: num(saveAtMs),           // وقت الحفظ على الجهاز
    attempts: num(pos.attempts) || 1,
    lowAccuracy: !!pos.lowAccuracy,
    source: pos.source || "web-geolocation"
  };
}

// ctx: { ref: {lat,lng}|null, history: [{geo, atMs}] }
// حقائق الموك من تطبيق أندرويد (لو الزيارة متسجلة من الـAPK): دي إشارات من نظام التشغيل نفسه.
function mockFlags(geo) {
  const m = geo && geo.mock;
  if (!m) return [];
  const out = [];
  if (m.flag) out.push({ code: "native_mock", label: "The rep's phone reported a mocked location", weight: 100 });
  if (m.mockKey) out.push({ code: "mock_key", label: "Mock location is enabled on the phone", weight: 35 });
  if (m.apps && m.apps.length) out.push({ code: "mock_apps", label: `${t("Location-changer apps installed")}: ${m.apps.slice(0, 3).join(", ")}`, weight: 40 });
  if (m.root) out.push({ code: "root_device", label: "The phone is rooted", weight: 15 });
  return out;
}

export function computeRisk(geo, ctx = {}) {
  const fromApp = mockFlags(geo);
  if (!geo || (num(geo.accuracy) == null && !fromApp.length)) {
    return { score: 0, level: "unknown", flags: [], label: RISK_LABEL.unknown, v: 1 };
  }
  const flags = fromApp.slice();
  const add = (code, label, weight) => flags.push({ code, label, weight });
  const acc = geo.accuracy;
  const hist = (ctx.history || []).filter(h => h && h.geo && num(h.geo.accuracy) != null);

  // 1) دقة صفر: قراءة حقيقية ليها هامش دايمًا
  if (num(acc) != null && acc <= 0) add("zero_accuracy", t("Impossible accuracy: 0 m"), 40);

  // 2) دقة مقربة متكررة بنفس القيمة
  if (acc > 0 && acc % 5 === 0) {
    const same = hist.filter(h => h.geo.accuracy === acc).length;
    if (same >= 2) add("round_accuracy", `Constant accuracy ${acc} m in ${same + 1} visits`, 15);
  }

  // 3) نفس الإحداثيات بالظبط في زيارات سابقة
  const sameCoord = hist.filter(h => num(h.geo.lat) != null && Math.abs(h.geo.lat - geo.lat) < 1e-6 && Math.abs(h.geo.lon - geo.lon) < 1e-6).length;
  if (sameCoord >= 1) add("static_coords", sameCoord >= 3 ? `${t("Same coordinates across")} ${sameCoord + 1} ${t("visits")}` : t("Exactly the same coordinates as an earlier visit"), sameCoord >= 3 ? 35 : 25);

  // 4) الموقع على نقطة العيادة نفسها (قراءة حقيقية نادرًا ما تيجي على النقطة بالظبط)
  if (ctx.ref && num(ctx.ref.lat) != null) {
    if (haversine(geo.lat, geo.lon, ctx.ref.lat, ctx.ref.lng) < 0.5) add("on_pin", "Location exactly on the clinic point (less than half a metre)", 20);
  }

  // 5) سرعة مستحيلة بين آخر زيارة مسجّلة والزيارة دي
  const withTime = hist.filter(h => num(h.atMs) > 0).sort((a, b) => b.atMs - a.atMs);
  const last = withTime[0];
  if (last && num(geo.saveAt) > 0) {
    const dtH = Math.abs(geo.saveAt - last.atMs) / 3600000;
    const km = haversine(last.geo.lat, last.geo.lon, geo.lat, geo.lon) / 1000;
    if (dtH > 0.0005 && km > 0.5) {
      const sp = km / dtH;
      if (sp > 400) add("impossible_speed", `${t("Impossible speed:")} ${Math.round(sp)} ${t("km/h between two visits")}`, 40);
      else if (sp > 180) add("high_speed", `${t("Unrealistic speed:")} ${Math.round(sp)} ${t("km/h between two visits")}`, 30);
    }
  }

  // 6) دقة عالية من غير ارتفاع ولا سرعة خالص
  if (acc > 0 && acc <= 30 && num(geo.altitude) == null && num(geo.altitudeAccuracy) == null && num(geo.speed) == null) {
    add("no_sensors", "Reading with no altitude and no speed despite its accuracy", 10);
  }

  // 7) وقت قراءة الموقع قديم عن وقت الحفظ
  if (num(geo.ts) > 0 && num(geo.saveAt) > 0 && geo.saveAt - geo.ts > 120000) add("stale_reading", "Location reading time is more than two minutes older than the save time", 10);

  const score = Math.min(100, flags.reduce((s, f) => s + f.weight, 0));
  const level = score >= RISK_SUSPECT ? "suspect" : score >= RISK_CHECK ? "check" : "ok";
  return { score, level, flags, label: RISK_LABEL[level], v: 1 };
}

// يُحسب وقت العرض كمان (لوحة المدير) عشان يلتقط التكرار اللي ظهر بعد الزيارة.
// الزيارات القديمة اللي مفيهاش geo بتتعامل «مفيش بيانات موقع» — مش شك.
export function riskForVisit(v, all = [], ref = null) {
  if (!v || !v.geo) return { score: 0, level: "unknown", flags: [], label: RISK_LABEL.unknown, v: 1 };
  const atMs = num(v.geo.saveAt) || (v.deviceTime ? Date.parse(v.deviceTime) || 0 : 0);
  const history = (all || []).filter(o => o && o.id !== v.id && o.geo).map(o => ({
    geo: o.geo,
    atMs: num(o.geo.saveAt) || (o.deviceTime ? Date.parse(o.deviceTime) || 0 : 0)
  }));
  return computeRisk({ ...v.geo, saveAt: atMs }, { ref, history });
}

// مصدر تسجيل الزيارة: تطبيق أندرويد ولا متصفح — بيظهر للمدير عشان يعرف الزيارة جاية منين.
export function visitSource(v) {
  const g = v && v.geo, p = (v && v.platform) || {};
  if (g && (g.source === "android-native" || g.mock)) {
    const ver = g.mock && g.mock.appVer ? " · " + g.mock.appVer : "";
    return { app: true, type: "app", label: "Android app" + ver };
  }
  const ty = p.type || "";
  return { app: false, type: ty || "web", label: ty === "ios" ? "iPhone browser" : ty === "android" ? "Android browser" : "Browser" };
}

// اسم تطبيق/مزوّد الموقع المزوّر اللي الـAPK سجّله مع الزيارة
export function fakeAppOf(v) {
  const m = v && v.geo && v.geo.mock;
  if (!m) return "";
  if (m.app) return String(m.app);
  const apps = Array.isArray(m.apps) ? m.apps.filter(Boolean).map(String) : [];
  return apps.slice(0, 2).join(", ");
}
export function fakeProviderOf(v) {
  const m = v && v.geo && v.geo.mock;
  return m && m.provider ? String(m.provider) : "";
}
// أهم سببين للعلامة، مع نص السبب اللي الـAPK بيبعته لو موجود
export function riskWhy(risk, v) {
  const m = v && v.geo && v.geo.mock;
  if (m && m.reason) return String(m.reason);
  const flags = (risk && risk.flags) || [];
  if (!flags.length) return "";
  return flags.slice().sort((a, b) => b.weight - a.weight).map(f => f.label).slice(0, 2).join(" · ");
}

// أقصر سبب يظهر في الجدول
export function riskShort(risk) {
  if (!risk || !risk.flags || !risk.flags.length) return risk && risk.level === "unknown" ? "No location data" : "";
  return risk.flags.slice().sort((a, b) => b.weight - a.weight)[0].label;
}
