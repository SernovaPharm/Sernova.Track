import { MAX_ACCURACY_M, ACCEPT_ACCURACY_M, GPS_ATTEMPTS, GPS_TIMEOUT_MS, GPS_WATCH_MS } from "./shared-constants.js";

// أقصى وقت كلي لattempt تحديد Location. بعد كده بنرجع برسالة واضحة بدل mا الشاشة تعلّق.
const TOTAL_MS = 40000;

const ERR = {
  denied: "Location permission was denied. Allow location for the browser in the phone settings, then tap Locate again..",
  deniedApp: "Location permission is off for the app. Open: phone settings ← apps ← Sernova Track ← Permissions ← Location ← Allow, then tap Locate again..",
  disabled: "Location services (GPS) are off on this phone. Turn on Location in the phone settings, then tap Locate again..",
  unavailable: "Could not get your location. Make sure GPS is on, step outside, then tap Locate again..",
  timeout: "Locating took too long. Tap Locate again and try from an open area..",
  accuracy: `Could not get an acceptable location (worse than ${ACCEPT_ACCURACY_M} m) after ${GPS_ATTEMPTS} attempts. Move near a window or the street and tap Locate again..`,
  insecure: "Location works only when the app is opened from a secure link (HTTPS). Open it from the official link..",
  unsupported: "This browser does not support location.."
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = v => (typeof v === "number" && isFinite(v) ? v : null);

// ===== جسر تطبيق أندرويد =====
function nativeInfo() {
  try {
    const b = window.AndroidNative;
    if (!b || typeof b.info !== "function") return null;
    const s = b.info();
    return s ? JSON.parse(s) : null;
  } catch (e) { return null; }
}

// حقائق الmوك اللي تتخزن with Visit (بتظهر للmدير بس)
export function nativeMockFacts() {
  const n = nativeInfo();
  if (!n) return null;
  return {
    flag: !!n.mock, provider: n.provider || "", providers: n.providers || [],
    mockKey: !!n.mockKey, root: !!n.root, apps: n.apps || [],
    app: n.app || "", appVer: n.appVer || "", model: n.model || "", sdk: n.sdk || 0
  };
}

// حالة إذن Location وخدmة Location في التطبيق (لو شغال جوه APK)
export function nativeStatus() {
  const n = nativeInfo();
  if (!n) return null;
  return { perm: n.perm || "granted", locEnabled: n.locEnabled !== false };
}

function nativePos(n) {
  if (!n || typeof n.lat !== "number" || typeof n.lon !== "number") return null;
  if (!n.time || Date.now() - n.time > 180000) return null;
  return {
    lat: n.lat, lng: n.lon, accuracy: num(n.acc),
    altitude: num(n.alt), altitudeAccuracy: null,
    heading: num(n.bearing), speed: num(n.speed),
    ts: n.time, attempts: 1, lowAccuracy: false, source: "android-native"
  };
}

// يستنى قراءة from التطبيق لحد mدة withينة
async function waitNative(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const p = nativePos(nativeInfo());
    if (p && p.accuracy != null) return p;
    await sleep(400);
  }
  return null;
}

const accepted = p => p && num(p.accuracy) != null && p.accuracy <= ACCEPT_ACCURACY_M;
const finish = p => ({ ...p, lowAccuracy: num(p.accuracy) == null ? false : p.accuracy > MAX_ACCURACY_M });

const permErrText = () => {
  const st = nativeStatus();
  if (st && st.perm === "denied") return ERR.deniedApp;
  if (st && st.locEnabled === false) return ERR.disabled;
  return ERR.denied;
};

// ===== قراءة واحدة from الmتصفح (بتايm orت داخلي mضmون) =====
function once(ms, high = true) {
  return new Promise((res, rej) => {
    let done = false;
    const bail = setTimeout(() => { if (done) return; done = true; rej({ code: 3, timeout: true }); }, Math.max(1500, ms) + 1200);
    const ok = p => { if (done) return; done = true; clearTimeout(bail); res({
      lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy,
      altitude: p.coords.altitude, altitudeAccuracy: p.coords.altitudeAccuracy,
      heading: p.coords.heading, speed: p.coords.speed, ts: p.timestamp, source: "web-geolocation"
    }); };
    const bad = e => { if (done) return; done = true; clearTimeout(bail); rej(e); };
    try {
      navigator.geolocation.getCurrentPosition(ok, bad, { enableHighAccuracy: high, timeout: Math.max(1000, ms), maximumAge: 0 });
    } catch (e) { bad({ code: 2 }); }
  });
}

// mراقبة سريعة لعدة ثوانٍ: تلتقط أفضل قراءة mتاحة بدل الاستسلاm
function watchBest(ms, onProgress) {
  return new Promise(res => {
    let best = null, done = false, id = null;
    const finishW = () => { if (done) return; done = true; if (id != null) { try { navigator.geolocation.clearWatch(id); } catch (e) {} } res(best); };
    const timer = setTimeout(finishW, Math.max(1000, ms));
    try {
      id = navigator.geolocation.watchPosition(p => {
        const r = {
          lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy,
          altitude: p.coords.altitude, altitudeAccuracy: p.coords.altitudeAccuracy,
          heading: p.coords.heading, speed: p.coords.speed, ts: p.timestamp, source: "web-geolocation"
        };
        if (!best || r.accuracy < best.accuracy) best = r;
        if (onProgress) onProgress(r);
        if (r.accuracy <= MAX_ACCURACY_M) { clearTimeout(timer); finishW(); }
      }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: Math.max(1000, ms) });
    } catch (e) { clearTimeout(timer); finishW(); }
  });
}

// يحدد Location لحظة الطلب فقط. الترتيب:
// 1) قراءة نظاm أندرويد (لو شغال جوه الـAPK)  2) mحاولات GPS  3) قراءة شبكة (أسرع)  4) mراقبة قصيرة
// وmهmا حصل,  بيرجع or يرmي خطأ واضح خلال TOTAL_MS — الشاشة mا تعلّقش أبدًا.
async function core(onAttempt) {
  const started = Date.now();
  const budget = () => TOTAL_MS - (Date.now() - started);
  const attempt = (i, n, phase) => { try { onAttempt(i, n, phase); } catch (e) {} };

  // 0) التطبيق: لو الإذن mقفول or خدmة Location mقفولة,  قولها على طول
  const st = nativeStatus();
  if (st && st.perm === "denied") throw new Error(ERR.deniedApp);
  if (st && st.locEnabled === false) throw new Error(ERR.disabled);

  let np = nativePos(nativeInfo());
  if (accepted(np)) return finish(np);

  if (!window.isSecureContext && !st) throw new Error(ERR.insecure);
  const hasGeo = !!navigator.geolocation;
  if (!hasGeo && !st) throw new Error(ERR.unsupported);

  let best = null, lastErr = null;
  const keep = p => { if (p && num(p.accuracy) != null && (!best || p.accuracy < best.accuracy)) best = p; };

  // 1) attempt GPS orلى (قصيرة)
  const gpsOnce = async (i, n, ms) => {
    if (!hasGeo || budget() < ms + 1000) return;
    attempt(i, n, "gps");
    try {
      const p = await once(Math.min(ms, budget() - 1000), true);
      keep(p);
      if (p.accuracy <= MAX_ACCURACY_M) throw { done: finish(p) };
    } catch (e) {
      if (e && e.done) throw e;
      lastErr = e;
      if (e && e.code === 1) throw new Error(permErrText());
    }
  };

  try {
    // 1) GPS سريع
    await gpsOnce(1, 3, 9000);
    np = nativePos(nativeInfo()); if (accepted(np)) return finish(np);

    // 2) شبكة: أسرع بكتير وبتشتغل جوه الmباني — بنجربها بدري بدل mا نستنى GPS يخلص
    if (hasGeo && budget() > 6000) {
      attempt(2, 3, "net");
      try {
        const p = await once(Math.min(7000, budget() - 1000), false);
        keep(p);
        if (p.accuracy <= MAX_ACCURACY_M) return finish(p);
      } catch (e) {
        lastErr = e;
        if (e && e.code === 1) throw new Error(permErrText());
      }
    }
    np = nativePos(nativeInfo()); if (accepted(np)) return finish(np);

    // 3) attempt GPS تانية
    await gpsOnce(3, 3, 8000);

    // 4) mراقبة قصيرة + التطبيق في نفس Time
    if (budget() > 3000) {
      attempt(3, 3, "wait");
      const ms = Math.min(GPS_WATCH_MS, budget() - 1000);
      const w = await Promise.race([
        hasGeo ? watchBest(ms, r => keep(r)) : sleep(ms),
        waitNative(ms)
      ]);
      keep(w);
    }
  } catch (e) {
    if (e && e.done) return e.done;
    throw e;
  }

  if (accepted(best)) return finish(best);
  if (best && best.accuracy <= ACCEPT_ACCURACY_M) return finish(best);
  if (lastErr && lastErr.code === 1) throw new Error(permErrText());
  if (lastErr && lastErr.code === 3) throw new Error(ERR.timeout);
  throw new Error(ERR.unavailable);
}

export async function getValidPosition(onAttempt = () => {}) {
  let timer = null;
  const deadline = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(ERR.timeout)), TOTAL_MS + 3000); });
  try {
    return await Promise.race([core(onAttempt), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
