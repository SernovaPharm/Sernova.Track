// تحديث التطبيق: يقرأ رقم النسخة المنشورة من version.json ويقارنه برقم النسخة اللي شغالة في الكود.
// قواعد النسخة 1.71:
//  • 1.71: الوضع الإنجليزي: شريط التحديد ومودال الحذف وعنوان سجل الزيارات وأسباب الشك بقت إنجليزي سليم
//    بدل النقل الصوتي. أسماء الأطباء والمناديب عربي زي ما هي.
//  • قواعد النسخة 1.70:
//  • 1.70: حروف الأسماء الأولى (الأفاتار) تفضل عربي، وقاموس إنجليزي أوضح لعناوين وقيم الموقع
//    (Risk / Review / Outside zone / Needs review ...) بدل النقل الصوتي.
//  • قواعد النسخة 1.69:
//  • 1.69: في الوضع الإنجليزي أسماء الأطباء والمناديب تفضل عربي زي ما هي (مفيش ترجمة ولا نقل صوتي),
//    في الجداول والتفاصيل والخريطة والتقارير والطباعة. باقي الواجهة تتترجم عادي.
//  • قواعد النسخة 1.68:
//  • 1.68: (١) تحديث فوري: فحص version.json كل 45 ثانية + عند العودة للتطبيق، وتحديث السيرفس وركر.
//    (٢) المندوب المحذوف أو الموقوف أو اللي اتغيّر كوده بيتطرد فورًا برسالة عربي واضحة،
//    والتأكد من السيرفر مع كل فتح وكل مزامنة وكل دقيقة.
//  • قواعد النسخة 1.67:
//  • 1.67: شيلنا الشيب الأخضر «جوّه الحدود» من كل الواجهات (مدير + مندوب). باقي الحالات زي ما هي،
//    والحساب نفسه ما اتغيّرش. Fake GPS visit زي ما هو.
//  • قواعد النسخة 1.66:
//  • 1.66: مودال التأكيد مكوّن مستقل: أوفرلاي غامق + كارت في النص + زرارين كبار، ثابت في الداكن والفاتح.
//  • قواعد النسخة 1.65:
//  • 1.65: وضع «تحديد» في الجداول: تعليم أكثر من صف، «تحديد الكل»، «حذف (العدد)» بمودال تأكيد عربي
//    ورسالة نجاح. شغال في الأطباء وسجل الزيارات. الحذف الفردي القديم زي ما هو.
//  • قواعد النسخة 1.64:
//  • 1.64: تحديد الموقع ما يعلّقش أبدًا: مهلة كلية 40 ثانية، رسالة عربي واضحة + زرار «حدد موقعي تاني»،
//    محاولة شبكة كبديل لو GPS مش لاقط، وقراءة من نظام أندرويد طول الوقت لو التطبيق شغال.
//  • قواعد النسخة 1.63:
//  • 1.63: نص البادج الأحمر بقى «Fake GPS visit» زي النظام القديم (سجل الزيارات + بوب-أب الخريطة)،
//    وعنوان بانر تفاصيل الزيارة فيه الكلمتين جنب العربي.
//  • قواعد النسخة 1.62:
//  • 1.62: خريطة المتابعة: نافذة تفاصيل المكان بقت بتوري الشك في الموقع والمسافة عن العيادة
//    ومصدر التسجيل (تطبيق أندرويد / متصفح)، وتفاصيل الزيارة بقت بتوري مصدر التسجيل وتطبيقات تغيير الموقع.
//  • قواعد النسخة 1.61:
//  • 1.61: دعم تطبيق أندرويد: لو التطبيق مفتوح جوه الـAPK بياخد قراءة الموقع من النظام
//    ومعاها علم الموك (Location.isMock) وقائمة تطبيقات تغيير الموقع والروت، وتتخزن في geo.mock.
//  • قواعد النسخة 1.60:
//  • 1.60: كاشف الفيك لوكيشن: درجة خطورة وسبب واضح للمدير، المسافة من العيادة، حالات الموقع الأربعة،
//    وأزرار «تأكيد الموقع» و«اعتماد الزيارة» في تفاصيل الزيارة. المندوب مايشوفش دقة ولا مسافة.
//  • قواعد النسخة 1.59:
//  • مقارنة أرقام (1.52 > 1.51) مش مقارنة نص: لو version.json أقدم من الكود أو زيـه، مفيش تنبيه خالص.
//  • التنبيه بيفضل يرجع في كل مرة يفتح فيها المندوب التطبيق طول ما هو على نسخة قديمة،
//    لحد ما يحدّث فعلاً. علامة «اتنبه» بتتسجل في sessionStorage (بتتصفّر مع كل فتح) مش في localStorage،
//    عشان اللي يقفل التطبيق من غير ما يحدّث ما يفضلش على النسخة القديمة من غير ما حد يذكّره.
//  • محاولة إعادة تحميل تلقائية واحدة بس لكل فتحة (sessionStorage)، والباقي بالزر.
//    كده مفيش حلقة إعادة تحميل: بعد إعادة التحميل الكود الجديد شغال ورقم النسخة بقى زي المنشور.
//  • إعادة التحميل بتحدّث السيرفس وركر وتمسح الكاش وتجيب shared-updater.js من الشبكة مباشرة،
//    عشان كاش المتصفح (10 دقايق على GitHub Pages) ما يرجّعش نفس الملف القديم ويعيد التنبيه.
//  • لا يلمس سيرفس وركر الإشعارات (push-scope) ولا كاشه ولا اشتراك الإشعارات.

export const APP_BUILD = "1.71";

const VURL = "version.json";
const EVERY = 45 * 1000;       // فحص دوري سريع: أي رفع جديد يوصل في أقل من دقيقة
const SW_EVERY = 3 * 60 * 1000;  // كل 3 دقايق نطلب من السيرفس وركر يشوف نفسه
const GAP = 10 * 1000;         // أقل مدة بين فحصين تلقائيين
const DONE = "pt-upd-done";    // آخر نسخة اتنبه عليها في الفتحة الحالية (sessionStorage)
const TRY = "pt-upd-try";      // محاولات إعادة التحميل التلقائي لنفس النسخة (sessionStorage)

let last = 0, busy = false, started = false, lastSw = 0;

const $ = (s) => document.querySelector(s);
const readLS = (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const readSS = (k) => { try { return sessionStorage.getItem(k) || ""; } catch (e) { return ""; } };
const writeSS = (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} };

export function updateBusy() { return busy; }

/* ---------- مقارنة النسخ ---------- */
const nums = (s) => String(s || "").split(/[^0-9]+/).filter(Boolean).map((x) => parseInt(x, 10) || 0);
export function isNewer(a, b) {
  const x = nums(a), y = nums(b), n = Math.max(x.length, y.length);
  if (!n) return false;
  for (let i = 0; i < n; i++) { const p = x[i] || 0, q = y[i] || 0; if (p !== q) return p > q; }
  return false;
}

/* ---------- الرسالة ---------- */
function overlay(manual) {
  if ($("#pt-upd")) return;
  const d = document.createElement("div");
  d.id = "pt-upd";
  d.setAttribute("dir", "rtl");
  d.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(6,14,28,.72);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:24px;font-family:inherit";
  d.innerHTML = `<div style="width:100%;max-width:340px;background:#0B1F3A;color:#fff;border:1px solid rgba(201,162,75,.55);border-radius:20px;padding:26px 20px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.45)">
    <div style="width:62px;height:62px;margin:0 auto 14px;border-radius:50%;background:linear-gradient(135deg,#C9A24B,#E8D5A3);display:flex;align-items:center;justify-content:center;color:#0B1F3A;font-size:30px;font-weight:800">↻</div>
    <div style="font-weight:800;font-size:1.12rem;margin-bottom:6px">تم تحديث التطبيق</div>
    <div style="color:#E8D5A3;font-size:.95rem" id="pt-upd-sub">${manual ? "اضغط الزر لتحميل النسخة الجديدة" : "جاري التحديث…"}</div>
    ${manual ? "" : `<div style="margin-top:16px;height:4px;border-radius:4px;background:rgba(255,255,255,.15);overflow:hidden"><div style="height:100%;width:38%;background:#C9A24B;border-radius:4px;animation:ptupd 1.1s ease-in-out infinite"></div></div>`}
    ${manual ? `<button id="pt-upd-btn" style="margin-top:18px;width:100%;border:0;border-radius:12px;padding:12px;font-weight:800;background:#C9A24B;color:#0B1F3A;font-family:inherit;font-size:1rem">تحديث الآن</button>` : ""}
  </div>
  <style>@keyframes ptupd{0%{transform:translateX(160%)}100%{transform:translateX(-160%)}}</style>`;
  document.body.appendChild(d);
  if (manual) $("#pt-upd-btn").onclick = () => { const b = $("#pt-upd-btn"); if (b) { b.disabled = true; b.textContent = "جاري التحديث…"; } hardReload(); };
}

/* ---------- إعادة التحميل بقوة ---------- */
async function hardReload() {
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const r of regs) {
      if (String(r.scope || "").indexOf("push-scope") >= 0) continue; // سيرفس وركر الإشعارات: لا نلمسه
      try { await r.update(); } catch (e) {}
      if (r.waiting) { try { r.waiting.postMessage({ type: "SKIP_WAITING" }); } catch (e) {} }
    }
  } catch (e) {}
  try {
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => !/push/i.test(k)).map((k) => caches.delete(k)));
  } catch (e) {}
  // الأهم: نجيب ملف النسخة من الشبكة قبل إعادة التحميل، فكاش المتصفح ما يرجّعش النسخة القديمة
  try { await fetch("./shared-updater.js", { cache: "reload" }); } catch (e) {}
  const u = new URL(location.href);
  u.searchParams.set("_v", APP_BUILD);
  location.replace(u.href);
}

// نطلب من السيرفس وركر يشيّك على نسخته (sw.js) عشان مايفضلش على كاش قديم
async function pokeSw(force) {
  if (!("serviceWorker" in navigator)) return;
  const t = Date.now();
  if (!force && t - lastSw < SW_EVERY) return;
  lastSw = t;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const r of regs) {
      if (String(r.scope || "").indexOf("push-scope") >= 0) continue;  // سيرفس وركر الإشعارات: لا نلمسه
      try { await r.update(); } catch (e) {}
    }
  } catch (e) {}
}

const triesFor = (b) => { const v = readSS(TRY); const p = v.split("|"); return p[0] === b ? (+p[1] || 0) : 0; };

function begin(build) {
  busy = true;
  writeSS(DONE, build);                                   // اتنبهنا في الفتحة دي (بتتصفّر مع كل فتح)
  const n = triesFor(build) + 1;
  writeSS(TRY, build + "|" + n);
  const ae = document.activeElement;
  const idle = !document.querySelector(".modal.show") && !(ae && ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName));
  const auto = idle && n <= 1;                            // محاولة تلقائية واحدة بس
  overlay(!auto);
  if (auto) setTimeout(hardReload, 1400);
}

/* ---------- الفحص ---------- */
export async function checkNow(force) {
  if (busy) return true;
  const t = Date.now();
  if (!force && t - last < GAP) return false;
  last = t;
  let b = "";
  try {
    const r = await fetch(VURL + "?t=" + t, { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    b = String((j && (j.build || j.v)) || "");
  } catch (e) { return false; }
  if (!b) return false;
  pokeSw(force);
  if (!isNewer(b, APP_BUILD)) {                            // نفس النسخة أو أقدم: مفيش تحديث
    if (readSS(DONE) === b) writeSS(DONE, "");
    return false;
  }
  if (readSS(DONE) === b) return false;                    // اتنبهنا على النسخة دي في الفتحة الحالية
  begin(b);
  return true;
}

// قبل أي عملية مهمة: لو فيه نسخة جديدة، يوقف العملية ويبدأ التحديث
export async function guardAction() {
  if (busy) throw new Error("جاري تحديث التطبيق… لحظة");
  const has = await checkNow(true);
  if (has || busy) throw new Error("جاري تحديث التطبيق… لحظة");
}

export function initUpdate() {
  if (started) return;
  started = true;
  setTimeout(() => checkNow(true), 2500);
  setInterval(() => checkNow(), EVERY);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkNow(); });
  window.addEventListener("focus", () => checkNow());
  window.addEventListener("online", () => checkNow(true));
  window.__ptUpdater = { checkNow, APP_BUILD, isNewer };
}
