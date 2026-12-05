// تحديث فوري للتطبيق: يقرأ رقم النسخة المنشورة من version.json ويقارنه برقم النسخة داخل الكود.
// يفحص: عند فتح التطبيق، عند الرجوع إليه، كل 5 دقائق، وعند عودة الإنترنت، وقبل أي عملية مهمة.
// لو النسخة المنشورة أحدث: يعرض «تم تحديث التطبيق — جاري التحديث…» ثم يمسح الكاش القديم
// ويحدّث الـ Service Worker ويعيد تحميل الصفحة برابط جديد (بدون كاش).
// لا يلمس سيرفس وركر الإشعارات (push-scope) ولا يحذف اشتراك الإشعارات.

export const APP_BUILD = "1.46";

const VURL = "version.json";
const EVERY = 5 * 60 * 1000;   // فحص دوري
const GAP = 10 * 1000;         // أقل مدة بين فحصين تلقائيين
const KEY = "pt-upd";          // حماية من حلقة إعادة تحميل

let last = 0, busy = false, started = false;

const $ = (s) => document.querySelector(s);

export function updateBusy() { return busy; }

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
  if (manual) $("#pt-upd-btn").onclick = () => hardReload();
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
    await Promise.all(ks.map((k) => caches.delete(k)));
  } catch (e) {}
  const u = new URL(location.href);
  u.searchParams.set("_u", Date.now().toString(36));
  location.replace(u.href);
}

function begin(build) {
  busy = true;
  let rec = {};
  try { rec = JSON.parse(sessionStorage.getItem(KEY) || "{}") || {}; } catch (e) { rec = {}; }
  if (rec.b !== build) rec = { b: build, n: 0 };
  rec.n = (rec.n || 0) + 1;
  try { sessionStorage.setItem(KEY, JSON.stringify(rec)); } catch (e) {}
  const manual = rec.n > 2; // لو التحديث التلقائي ما نجحش مرتين: نعرض زر بدل حلقة إعادة تحميل
  overlay(manual);
  if (!manual) setTimeout(hardReload, 1500);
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
  if (!b || b === APP_BUILD) return false;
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
  window.__ptUpdater = { checkNow, APP_BUILD };
}
