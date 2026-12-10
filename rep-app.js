import { watchAuth, login, authErrorText, state, subscribe, markNotifsRead, overdueItems, initBranding, setKickHandler, saveDeviceToken, syncDeviceToken, can, peekNotice, clearKick } from "./rep-data.js";
import { viewToday, viewPlan, viewDoctors, viewHistory, openMenu, avatarHtml } from "./rep-views.js";
import { applyDir, translateTree, dateLoc, t, registerNames } from "./shared-i18n.js";
applyDir();
import { $, $$, toast, openSheet, noteBox } from "./rep-ui.js";
import "./rep-install.js";
import { setPref, effective } from "./shared-theme.js";
import { esc } from "./shared-utils.js";
import { brandMark } from "./shared-branding.js";
import { PIN_LENGTH } from "./shared-constants.js";
import { pushSupported, pushConfigured, pushPermission, enablePush, existingToken } from "./shared-push.js";
import { initUpdate } from "./shared-updater.js";
import { effSig } from "./shared-perms.js";

const TABS = [["today", "اليوم", "bi-house-door", viewToday], ["plan", "الخطة", "bi-calendar-week", viewPlan], ["doctors", "الأطباء", "bi-people", viewDoctors], ["history", "السجل", "bi-clock-history", viewHistory]];
// التابات المسموحة لهذا المندوب من شاشة الصلاحيات (تاب محجوب لا يظهر ولا يُفتح حتى بالرابط)
const tabsNow = () => TABS.filter(t => can("tabs", t[0]));
const firstTab = () => (tabsNow()[0] || TABS[0])[0];
function fixTab() {
  const want = (location.hash || "#" + firstTab()).slice(1);
  if (can("tabs", want)) return want;
  const f = firstTab();
  if (location.hash !== "#" + f) location.hash = "#" + f;
  return f;
}
let tab = "today", signedIn = false;

// تحديث فوري: نسجّل الـ Service Worker (للتشغيل بدون إنترنت)، وupdater.js يفحص النسخة المنشورة
// عند الفتح وعند الرجوع للتطبيق وكل 5 دقائق وقبل أي عملية مهمة، ويعرض «تم تحديث التطبيق» ثم يحدّث.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
initUpdate();
window.addEventListener("pt-error", e => toast(e.detail, "err", 6000));
// تغيّرت صلاحياتي من لوحة المدير: نعيد بناء التابات فورًا بدون إعادة تسجيل دخول
let lastPermsJ = "";
setInterval(() => { try { window.dispatchEvent(new CustomEvent("pt-perms")); } catch (e) {} }, 60000); // مدى التواريخ
window.addEventListener("pt-perms", () => {
  const j = effSig(state.perms);
  if (j === lastPermsJ) return;
  lastPermsJ = j;
  if (!signedIn) return;
  renderShell();
  toast("تم تحديث صلاحياتك", "inf", 3000);
});

function renderLogin(err = "", notice = "") {
  if (!notice) notice = peekNotice();
  const mark = brandMark(state.branding, "logo brand-img") || `<div class="logo">PT</div>`;
  $("#app").innerHTML = `<div class="login"><button class="iconbtn themebtn login-theme" data-themebtn title="المظهر"><i class="bi bi-circle-half"></i></button><span id="brand-mark">${mark}</span><h1 id="brand-name">${esc(state.branding.name)}</h1><p>تطبيق المندوب</p>
    <form class="box" id="lf" autocomplete="off">
      <label class="form-label fw-bold">كود المندوب</label><input id="l-code" class="form-control mb-3" autocapitalize="off" autocomplete="username" placeholder="مثال: R001">
      <label class="form-label fw-bold">الرقم السري</label><input id="l-pin" type="password" inputmode="numeric" maxlength="12" class="form-control pin mb-3" autocomplete="current-password" placeholder="••••••">
      <div id="l-err">${err ? `<div class="alert alert-danger py-2">${esc(err)}</div>` : ""}${notice ? `<div class="alert alert-danger py-2 fw-bold" id="l-note">${esc(notice)}</div>` : ""}</div>
      <button class="btn btn-gold w-100 py-2" id="l-btn">دخول</button></form></div>`;
  $("#lf").onsubmit = async e => {
    e.preventDefault(); const b = $("#l-btn"); b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
    try { await login($("#l-code").value, $("#l-pin").value); }
    catch (x) { $("#l-err").innerHTML = `<div class="alert alert-danger py-2">${esc(authErrorText(x))}</div>`; b.disabled = false; b.textContent = "دخول"; }
  };
  initBranding().then(() => { const m = $("#brand-mark"), n = $("#brand-name"); if (!signedIn && m && n) { m.outerHTML = brandMark(state.branding, "logo brand-img") || `<div class="logo" id="brand-mark">PT</div>`; n.textContent = state.branding.name; } });
}

function renderShell() {
  $("#app").innerHTML = `<div class="topbar"><div class="d-flex justify-content-between align-items-center">
      <div class="brand">${brandMark(state.branding, "brand-logo-tb") || '<i class="bi bi-capsule-pill fs-4"></i>'}<div>${esc(state.branding.name)}<div class="sub d-flex align-items-center gap-1">${avatarHtml(state.rep, 22)} ${esc(state.rep.name)}</div></div></div>
      <div class="d-flex align-items-center gap-2"><span id="net" class="net">متصل</span>
      <button class="iconbtn themebtn" data-themebtn title="المظهر"><i class="bi bi-circle-half"></i></button>
      <button class="iconbtn bell" id="bell"><i class="bi bi-bell"></i><span class="nbadge" id="nbadge" hidden>0</span></button>
      <button class="iconbtn" id="menu"><i class="bi bi-list"></i></button></div></div></div>
    <div class="content" id="view"></div>
    <nav class="bnav">${tabsNow().map(t => `<button data-t="${t[0]}"><i class="bi ${t[2]}"></i>${t[1]}</button>`).join("")}</nav>`;
  $("#menu").onclick = openMenu;
  $("#bell").onclick = openNotifs; updateBell();
  $$(".bnav button").forEach(b => b.onclick = () => { location.hash = b.dataset.t; });
  updateNet(); renderView();
  translateTree($("#app"));
}
function renderView() {
  if (!signedIn) return;
  tab = fixTab();
  const t = TABS.find(x => x[0] === tab) || TABS[0];
  $$(".bnav button").forEach(b => b.classList.toggle("active", b.dataset.t === t[0]));
  const v = $("#view"); if (!v) return;
  try { const L = [state.rep && state.rep.name]; (state.doctors ? [...state.doctors.values()] : []).forEach((x) => L.push(x.name)); (state.visits || []).forEach((x) => L.push(x.doctorName, x.repName)); registerNames(L.filter(Boolean)); } catch (e) {}
  const y = window.scrollY; t[3](v); translateTree(v); window.scrollTo(0, y);
}
// تحديث حي بدون رعشة: نؤجل إعادة الرسم قليلًا، ونتخطاها أثناء فتح نافذة أو الكتابة أو إخفاء الشاشة
let rTimer = null, rDirty = false;
function scheduleRender() {
  clearTimeout(rTimer);
  rTimer = setTimeout(() => {
    if (!signedIn) return;
    if ($("#sheet-root")?.children.length) return; // نافذة مفتوحة
    const ae = document.activeElement;
    if (ae && ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName) && $("#view")?.contains(ae)) return;
    if (document.hidden) { rDirty = true; return; }
    renderView();
  }, 400);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && rDirty) { rDirty = false; scheduleRender(); } });
setKickHandler((msg) => toast(msg || "تم إيقاف حسابك وتم تسجيل خروجك", "err", 9000));
let lastNotifKey = null;
function updateBell() {
  const b = $("#nbadge"); if (!b) return;
  const un = state.notifs.filter(n => !n.read).length;
  b.hidden = !un; b.textContent = un > 9 ? "9+" : un;
  const newest = state.notifs[0];
  const key = newest ? newest.id : "none";
  if (lastNotifKey === null) { lastNotifKey = key; return; }
  if (key !== lastNotifKey && newest && !newest.read) noteBox(newest.text || "", newest.kind === "plan" ? "إشعار من المدير" : "رسالة من المدير");
  lastNotifKey = key;
}
function openNotifs() {
  const L = state.notifs;
  openSheet(`<h5 class="mb-3"><i class="bi bi-bell-fill ms-2" style="color:var(--gold)"></i>إشعارات المدير</h5>
    ${L.length ? L.map(n => `<div class="nitem ${n.read ? "" : "unread"}">
      <i class="bi ${n.kind === "plan" ? "bi-calendar-check" : "bi-chat-left-text"}"></i>
      <div><div class="nt">${esc(n.text)}</div><small>${n.serverTime?.seconds ? new Date(n.serverTime.seconds * 1000).toLocaleString(dateLoc()) : ""}</small></div></div>`).join("")
    : `<div class="empty"><i class="bi bi-bell-slash"></i>لا توجد إشعارات بعد</div>`}
    <div class="mt-3 pt-3" style="border-top:1px solid var(--line)">
      ${pushBlockHtml()}
    </div>
    <button class="btn btn-soft w-100 mt-3" data-close>إغلاق</button>`);
  markNotifsRead();
}
function pushBlockHtml() {
  if (!pushConfigured()) return `<small class="text-secondary d-block">${esc(t("الإشعارات غير مفعّلة في هذا الإصدار بعد (مفتاح الإشعارات لم يُضف)"))}</small>`;
  if (!pushSupported()) return `<small class="text-secondary d-block">${esc(t("هذا المتصفح لا يدعم إشعارات الهاتف. افتح الموقع في Chrome، لا داخل تطبيق WebView"))}</small>`;
  if (pushPermission() === "granted") {
    if (state.push && state.push.ok) return `<small class="text-success d-block fw-bold"><i class="bi bi-check-circle-fill ms-1"></i>الإشعارات مربوطة بالسيرفر</small>
      <small class="text-secondary d-block mt-1">${esc(t("الإشعارات تعمل على هذا الجهاز"))}</small>`;
    return `<small class="text-warning d-block fw-bold"><i class="bi bi-exclamation-circle-fill ms-1"></i>الإشعارات مفعّلة على الجهاز بس مش مربوطة بالسيرفر</small>
      <button class="btn btn-soft w-100 mt-2" data-pushsync><i class="bi bi-arrow-repeat ms-1"></i> إعادة الربط</button>`;
  }
  return `<button class="btn btn-gold w-100" data-push><i class="bi bi-bell ms-1"></i> ${esc(t("تشغيل إشعارات الهاتف"))}</button>
    <small class="text-secondary d-block mt-2">${esc(t("اسمح بالإشعارات ليصلك تنبيه عند وصول رسالة أو اعتماد خطة"))}</small>`;
}
function updateNet() { const n = $("#net"); if (n) { n.textContent = navigator.onLine ? "متصل" : "غير متصل"; n.classList.toggle("off", !navigator.onLine); } }
window.addEventListener("online", () => { updateNet(); toast("عاد الاتصال. جاري مزامنة الزيارات", "ok"); });
window.addEventListener("offline", () => { updateNet(); toast("لا يوجد إنترنت. يمكنك تسجيل الزيارات وستتم مزامنتها لاحقًا", "inf", 5000); });
window.addEventListener("hashchange", () => { tab = fixTab(); renderView(); window.scrollTo(0, 0); });
let lastSync = 0;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !signedIn) return;
  if (Date.now() - lastSync < 60000) return;
  lastSync = Date.now();
  syncDeviceToken().then(() => { try { scheduleRender(); } catch (e) {} }).catch(() => {});
});
subscribe(scheduleRender);
subscribe(updateBell);

tab = fixTab();
watchAuth(
  async () => {
    clearKick();
    await initBranding(); signedIn = true; renderShell();
    // تسجيل رمز الجهاز تلقائيًا: العامل يقرأ devices حيث repId == معرّف المندوب
    syncDeviceToken().then(() => { try { scheduleRender(); } catch (e) {} }).catch(() => {});
    setTimeout(() => { try { const n = overdueItems().length; if (n) toast("تنبيه: يوجد زيارة فائتة", "err", 7000); } catch (e) {} }, 2500);
  },
  () => { signedIn = false; renderLogin(); },
  e => { signedIn = false; renderLogin(authErrorText(e)); }
);

// زر تبديل المظهر (داكن/فاتح) في الشريط العلوي وشاشة الدخول
document.addEventListener("click", e => {
  const ps = e.target.closest("[data-pushsync]");
  if (ps) {
    ps.disabled = true;
    syncDeviceToken().then(rid => {
      if (rid) { toast("تم ربط الإشعارات بالسيرفر", "ok"); openNotifs(); }
      else { toast("لسه مش مربوطة. اتأكد إن الإشعارات مسموحة في المتصفح وحاول تاني", "err", 5000); ps.disabled = false; }
    }).catch(() => { toast("تعذر الربط", "err"); ps.disabled = false; });
    return;
  }
  const pb = e.target.closest("[data-push]");
  if (pb) {
    pb.disabled = true;
    enablePush().then(tk => saveDeviceToken(tk).catch(() => {}).then(() => tk)).then(() => { toast(t("الإشعارات تعمل على هذا الجهاز"), "ok"); openNotifs(); })
      .catch(err => { toast(err.message || String(err), "err", 5000); pb.disabled = false; });
    return;
  }
  const b = e.target.closest("[data-themebtn]"); if (!b) return;
  setPref(effective() === "dark" ? "light" : "dark");
});
