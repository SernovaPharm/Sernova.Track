import { sectionEnabled, watchSections } from "./shared-sections.js";
import { watchAuth, login, authErrorText, state, subscribe, refreshRepData, markNotifsRead, overdueItems, initBranding, setKickHandler, saveDeviceToken, syncDeviceToken, can, peekNotice, clearKick, changePin, needsPinChange, clearPinChange, startAfterPinChange, logout, DEFAULT_PIN } from "./rep-data.js";
import { viewToday, viewPlan, viewDoctors, viewHistory, viewMore, moreAvailable, openMenu, avatarHtml } from "./rep-views.js";
import { applyDir, forceLang, translateTree, dateLoc, t, registerNames } from "./shared-i18n.js";
import { initTitleAnim } from "./shared-title.js";
// الواجهة إنجليزي فقط في Rep app (بدون تغيير أي وظيفة or تصmيm)
applyDir();
initTitleAnim();
import { $, $$, toast, openSheet, noteBox } from "./rep-ui.js";
import { inApp } from "./rep-install.js";
import { setPref, effective } from "./shared-theme.js";
import { esc } from "./shared-utils.js";
import { brandMark } from "./shared-branding.js";
import { PIN_LENGTH } from "./shared-constants.js";
import { pushSupported, pushConfigured, pushPermission, enablePush, existingToken } from "./shared-push.js";
import { initUpdate } from "./shared-updater.js";
import { effSig } from "./shared-perms.js";

const TABS = [["today", "Today", "bi-house-door", viewToday], ["plan", "Plan", "bi-calendar-week", viewPlan], ["doctors", "Doctors", "bi-people", viewDoctors], ["history", "History", "bi-clock-history", viewHistory], ["more", "More", "bi-three-dots", viewMore]];
// التابات الmسmوحة لهذا Rep from شاشة الصلاحيات (تاب mحجوب لا يظهر ولا يُفتح حتى بالرابط)
const REP_TAB_SECTIONS = { today: "b-visits", history: "b-visits", plan: "b-plans", doctors: "doctors" };
const tabsNow = () => TABS.filter(([key]) => can("tabs", key) && (key === "more" ? moreAvailable() : sectionEnabled(REP_TAB_SECTIONS[key])));
const firstTab = () => tabsNow()[0]?.[0];
function fixTab() {
  const want = (location.hash || "#" + firstTab()).slice(1);
  if (tabsNow().some(entry => entry[0] === want)) return want;
  const f = firstTab();
  if (f && location.hash !== "#" + f) history.replaceState(null, "", "#" + f);
  return f;
}
let tab = "today", signedIn = false, paintedTab = null;

// Refresh فوري: نسجّل الـ Service Worker (للتشغيل بدون إنترنت),  وupdater.js يفحص النسخة الfromشورة
// عند الفتح وعند الرجوع للتطبيق وكل 5 دقائق وقبل أي عmلية mهmة,  ويعرض «done Refresh التطبيق» then يحدّث.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
initUpdate();
window.addEventListener("pt-error", e => toast(e.detail, "err", 6000));
// تغيّرت صلاحياتي from لوحة الmدير: نعيد بناء التابات فورًا بدون إعادة تسجيل Sign in
let lastPermsJ = "";
setInterval(() => { try { window.dispatchEvent(new CustomEvent("pt-perms")); } catch (e) {} }, 60000); // mدى التواريخ
window.addEventListener("pt-perms", () => {
  const j = effSig(state.perms);
  if (j === lastPermsJ) return;
  lastPermsJ = j;
  if (!signedIn) return;
  renderShell();
  toast("Your permissions were updated", "inf", 3000);
});

watchSections(() => { if (signedIn) renderShell(); });

function renderLogin(err = "", notice = "") {
  if (!notice) notice = peekNotice();
  const mark = brandMark(state.branding, "logo brand-img") || `<div class="logo">PT</div>`;
  $("#app").innerHTML = `<div class="login"><button class="iconbtn themebtn login-theme" data-themebtn title="Theme"><i class="bi bi-circle-half"></i></button><span id="brand-mark">${mark}</span><h1 id="brand-name">${esc(state.branding.name)}</h1><p>Rep app</p>
    <form class="box" id="lf" autocomplete="off">
      <label class="form-label fw-bold">Rep code</label><input id="l-code" class="form-control mb-3" autocapitalize="off" autocomplete="username" placeholder="e.g. R001">
      <label class="form-label fw-bold">PIN</label><input id="l-pin" type="text" inputmode="numeric" maxlength="12" class="form-control pin mb-3" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="12345678">
      <div id="l-err"></div>
      <button class="btn btn-gold w-100 py-2" id="l-btn">Sign in</button></form></div>`;
  $("#lf").onsubmit = async e => {
    e.preventDefault(); const b = $("#l-btn"); b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
    try { await login($("#l-code").value, $("#l-pin").value); if (state.rep) await openSignedIn(); }
    // v2.19: سطر واحد قصير في شريط الإشعارات الصغير تحت — مفيش بلوك أحمر ومفيش كلام كتير
    catch (x) { b.disabled = false; b.textContent = "Sign in"; try { toast(authErrorText(x), "err"); } catch (e) {} }
  };
  initBranding().then(() => { const m = $("#brand-mark"), n = $("#brand-name"); if (!signedIn && m && n) { m.outerHTML = brandMark(state.branding, "logo brand-img") || `<div class="logo" id="brand-mark">PT</div>`; n.textContent = state.branding.name; } });
}

function renderShell() {
  if (needsPinChange()) { signedIn = false; forcePinChange(); return; }
  paintedTab = null;
  const tabs = tabsNow();
  $("#app").innerHTML = `<div class="topbar"><div class="d-flex justify-content-between align-items-center">
      <div class="brand">${brandMark(state.branding, "brand-logo-tb") || '<i class="bi bi-capsule-pill fs-4"></i>'}<div><span class="app-name">Sernova Track Dashboard</span><div class="sub d-flex align-items-center gap-1">${avatarHtml(state.rep, 22)} ${esc(state.rep.name)}</div></div></div>
      <div class="d-flex align-items-center gap-2"><span id="net" class="net">Online</span>
      <button class="iconbtn themebtn" data-themebtn title="Theme"><i class="bi bi-circle-half"></i></button>
      <button class="iconbtn bell" id="bell"><i class="bi bi-bell"></i><span class="nbadge" id="nbadge" hidden>0</span></button>
      <button class="iconbtn" id="menu"><i class="bi bi-list"></i></button></div></div></div>
    <div class="content"><div class="rep-sync no-print"><button type="button" class="btn btn-soft btn-sm" id="rep-refresh"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Refresh</button></div><div id="view"></div></div>
    ${tabs.length ? `<nav class="bnav" aria-label="Rep navigation"><div class="bnav-track" style="--tab-count:${tabs.length}"><span class="bnav-indicator" aria-hidden="true"></span>${tabs.map(t => `<button type="button" data-t="${t[0]}" aria-controls="view"><i aria-hidden="true" class="bi ${t[2]}"></i><span>${t[1]}</span></button>`).join("")}</div></nav>` : ""}`;
  $("#menu").onclick = openMenu;
  $("#rep-refresh").onclick = async () => {
    if (!navigator.onLine) return toast("Offline. Connect to the internet to refresh.", "err");
    try { if (await refreshRepData()) { renderView(); toast("Refreshed from Firebase", "ok"); } }
    catch (e) { renderView(); toast(authErrorText(e), "err"); }
  };
  paintSyncStatus();
  $("#bell").onclick = openNotifs; updateBell();
  $$(".bnav button").forEach(b => b.onclick = () => { location.hash = b.dataset.t; });
  updateNet(); renderView();
  translateTree($("#app"));
}
function renderView({ navigate = false } = {}) {
  if (!signedIn) return;
  tab = fixTab();
  const entries = tabsNow();
  const nextIndex = entries.findIndex(entry => entry[0] === tab);
  const current = entries[nextIndex];
  const v = $("#view"); if (!v) return;
  if (!current) { v.innerHTML = '<div class="pcard">No screens are available for this account.</div>'; return; }
  const oldIndex = entries.findIndex(entry => entry[0] === paintedTab);
  const transition = navigate && oldIndex >= 0 && oldIndex !== nextIndex;
  const track = $(".bnav-track");
  track?.style.setProperty("--tab-index", nextIndex);
  $$(".bnav button").forEach(b => {
    const active = b.dataset.t === tab;
    b.classList.toggle("active", active);
    b.classList.toggle("bnav-pulse", transition && active);
    if (active) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  try { const L = [state.rep && state.rep.name]; (state.doctors ? [...state.doctors.values()] : []).forEach((x) => L.push(x.name)); (state.visits || []).forEach((x) => L.push(x.doctorName, x.repName)); registerNames(L.filter(Boolean)); } catch (e) {}
  const y = transition ? 0 : window.scrollY;
  if (transition) { v.classList.remove("rep-tab-enter"); void v.offsetWidth; v.style.setProperty("--rep-enter-x", nextIndex > oldIndex ? "10px" : "-10px"); }
  current[3](v); translateTree(v); window.scrollTo(0, y);
  if (transition) v.classList.add("rep-tab-enter");
  paintedTab = tab;
}
// Refresh حي بدون رعشة: نؤجل إعادة الرسm قليلًا,  ونتخطاها أثناء فتح نافذة or الكتابة or إخفاء الشاشة
let rTimer = null, rDirty = false;
function scheduleRender() {
  clearTimeout(rTimer);
  rTimer = setTimeout(() => {
    if (!signedIn) return;
    if ($("#sheet-root")?.children.length) return; // نافذة mفتوحة
    const ae = document.activeElement;
    if (ae && ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName) && $("#view")?.contains(ae)) return;
    if (document.hidden) { rDirty = true; return; }
    renderView();
  }, 400);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && rDirty) { rDirty = false; scheduleRender(); } });
setKickHandler((msg) => toast(msg || "Your account was disabled and you were signed out.", "err", 9000));
let lastNotifKey = null;
function updateBell() {
  const b = $("#nbadge"); if (!b) return;
  const un = liveNotifs().filter(n => !n.read).length;
  b.hidden = !un; b.textContent = un > 9 ? "9+" : un;
  const newest = liveNotifs()[0];
  const key = newest ? newest.id : "none";
  if (lastNotifKey === null) { lastNotifKey = key; return; }
  if (key !== lastNotifKey && newest && !newest.read) noteBox(newest.text || "", newest.kind === "plan" ? "Notification from the manager" : "Message from the manager");
  lastNotifKey = key;
}
// إشعار لسه بيشاور على حاجة موجودة؟ (خطة/يوم/زيارة) — اللي اتحذف بيتشال من القايمة
function notifTargetGone(n) {
  const t = n.target || {};
  if (t.planId) {
    const p = state.plans.get(String(t.planId));
    if (!p) return true;
    const keys = (t.visits || []).map(String);
    if (keys.length) {
      const have = new Set();
      Object.entries(p.days || {}).forEach(([dk, arr]) => (arr || []).forEach(x => have.add(`${dk}|${x.doctorId}`)));
      if (keys.every(k => !have.has(k))) return true;
    }
    const days = (t.days || []).map(String);
    if (days.length && !days.some(dk => (p.days?.[dk] || []).length)) return true;
    return false;
  }
  if (t.visitId) return !(state.visits || []).some(v => v.id === String(t.visitId));
  if (t.requestId) return !(state.requests || []).some(r => r.id === String(t.requestId));
  const m = String(n.text || "").match(/week (\d{4}-\d{2}-\d{2})/);
  if (m && n.kind === "plan") return !state.plans.get(`${state.repId}_${m[1]}`);
  return false;
}
const liveNotifs = () => (state.notifs || []).filter(n => !notifTargetGone(n));
function openNotifs() {
  const L = liveNotifs();
  openSheet(`<h5 class="mb-3"><i class="bi bi-bell-fill ms-2" style="color:var(--gold)"></i>Manager notifications</h5>
    ${L.length ? L.map(n => `<div class="nitem ${n.read ? "" : "unread"}">
      <i class="bi ${n.kind === "plan" ? "bi-calendar-check" : "bi-chat-left-text"}"></i>
      <div><div class="nt">${esc(n.text)}</div><small>${n.serverTime?.seconds ? new Date(n.serverTime.seconds * 1000).toLocaleString(dateLoc()) : ""}</small></div></div>`).join("")
    : `<div class="empty"><i class="bi bi-bell-slash"></i>No notifications yet</div>`}
    <div class="mt-3 pt-3" style="border-top:1px solid var(--line)">
      ${pushBlockHtml()}
    </div>
    <button class="btn btn-soft w-100 mt-3" data-close>Close</button>`);
  markNotifsRead();
}
function pushBlockHtml() {
  if (inApp()) return `<small class="text-success d-block fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Android notifications are on for this app</small>
    <small class="text-secondary d-block mt-1">They arrive as phone notifications while the app is open or in the background.</small>`;
  if (!pushConfigured()) return `<small class="text-secondary d-block">${esc(t("Notifications are not enabled in this version yet (no push key)."))}</small>`;
  if (!pushSupported()) return `<small class="text-secondary d-block">${esc(t("This browser does not support phone notifications. Open the site in Chrome, not inside a WebView app."))}</small>`;
  if (pushPermission() === "granted") {
    if (state.push && state.push.ok) return `<small class="text-success d-block fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Notifications are connected to the server</small>
      <small class="text-secondary d-block mt-1">${esc(t("Notifications work on this device"))}</small>`;
    return `<small class="text-warning d-block fw-bold"><i class="bi bi-exclamation-circle-fill me-1"></i>Notifications are enabled on this device but not connected to the server.</small>
      <button class="btn btn-soft w-100 mt-2" data-pushsync><i class="bi bi-arrow-repeat ms-1"></i> Reconnect</button>`;
  }
  return `<button class="btn btn-gold w-100" data-push><i class="bi bi-bell ms-1"></i> ${esc(t("Enable phone notifications"))}</button>
    <small class="text-secondary d-block mt-2">${esc(t("Allow notifications to be alerted when a message arrives or a plan is approved."))}</small>`;
}
function paintSyncStatus() {
  // سطر "Synced with Firebase · last server sync" اتشال خلاص — بنحدّث حالة زرار Refresh بس
  const btn = $("#rep-refresh"); if (!btn) return;
  btn.disabled = !!state.refreshing;
}
function updateNet() { const n = $("#net"); if (n) { n.textContent = navigator.onLine ? "Online" : "Offline"; n.classList.toggle("off", !navigator.onLine); } }
window.addEventListener("online", () => { updateNet(); paintSyncStatus(); if (signedIn) refreshRepData().catch(() => {});  });
window.addEventListener("offline", () => { updateNet(); paintSyncStatus();  });
window.addEventListener("hashchange", () => renderView({ navigate: true }));
let lastSync = 0;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !signedIn) return;
  if (Date.now() - lastSync < 60000) return;
  lastSync = Date.now();
  syncDeviceToken().then(() => { try { scheduleRender(); } catch (e) {} }).catch(() => {});
});
subscribe(scheduleRender);
subscribe(paintSyncStatus);
subscribe(updateBell);

tab = fixTab();

// orل Sign in بPIN الافتراضي: لازm Rep يغيّره قبل mا يكmّل
function forcePinChange() {
  if (document.getElementById("pt-pin-force")) return;
  const d = document.createElement("main");
  d.id = "pt-pin-force";
  d.className = "pin-gate";
  d.innerHTML = `<div class="pcard pin-gate-card">
    <div class="pin-gate-icon" aria-hidden="true"><i class="bi bi-shield-lock"></i></div>
    <h1>Change your PIN</h1><p>You signed in with the default PIN. Set a new PIN before opening the rep app.</p>
    <label class="form-label" for="pt-pin-new">New PIN (${PIN_LENGTH} digits)</label><input id="pt-pin-new" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" autocomplete="new-password" class="form-control mb-2">
    <label class="form-label" for="pt-pin-2">Confirm new PIN</label><input id="pt-pin-2" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" autocomplete="new-password" class="form-control mb-2">
    <div id="pt-pin-msg" class="small text-danger mb-2" role="alert"></div>
    <button type="button" id="pt-pin-ok" class="btn btn-gold w-100">Save and continue</button>
    <button type="button" id="pt-pin-out" class="btn btn-soft w-100 mt-2">Sign out</button></div>`;
  $("#app").replaceChildren(d);
  $("#sheet-root").replaceChildren();
  document.body.style.overflow = "";
  d.querySelector("#pt-pin-out").onclick = async () => { try { await logout(); } catch (e) { msg(authErrorText(e)); } };
  const msg = (t) => { const m = d.querySelector("#pt-pin-msg"); if (m) m.textContent = t || ""; };
  d.querySelector("#pt-pin-ok").onclick = async () => {
    const b = d.querySelector("#pt-pin-ok");
    const n = (d.querySelector("#pt-pin-new").value || "").trim();
    const n2 = (d.querySelector("#pt-pin-2").value || "").trim();
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(n)) return msg(`The new PIN must be ${PIN_LENGTH} digits`);
    if (n !== n2) return msg("The two PINs do not match");
    if (n === DEFAULT_PIN) return msg("Choose a PIN different from the default");
    b.disabled = true; msg("");
    try {
      await changePin(DEFAULT_PIN, n);
      clearPinChange();
      d.remove();
      startAfterPinChange();
      await openSignedIn();
      toast("PIN changed", "ok");
    } catch (e) {
      const code = String((e && e.code) || "");
      if (/invalid-credential|wrong-password|user-not-found/.test(code)) {
        // الباسورد mش الافتراضي خلاص: العلاmة قديmة,  نقفلها ونكmّل عادي
        b.disabled = false; msg("Could not verify the existing PIN. Sign out and sign in with your current PIN."); return;
      }
      b.disabled = false;
      msg(authErrorText(e) || "Could not change the PIN");
    }
  };
}

async function openSignedIn() {
  clearKick();
  if (needsPinChange()) { signedIn = false; forcePinChange(); return; }
  const uid = state.uid;
  await initBranding();
  if (!uid || uid !== state.uid) return;
  if (needsPinChange()) { signedIn = false; forcePinChange(); return; }
  signedIn = true; renderShell();
  syncDeviceToken().then(() => scheduleRender()).catch(() => {});
  setTimeout(() => { if (signedIn && state.sources.p === "server" && state.sources.v === "server") { const n = overdueItems().length; if (n) toast("Alert: you have a missed visit", "err", 7000); } }, 2500);
}
watchAuth(
  openSignedIn,
  () => { signedIn = false; renderLogin(); },
  e => { signedIn = false; renderLogin(authErrorText(e)); }
);

// زر تبديل Theme (داكن/فاتح) في الشريط العلوي وشاشة الSign in
document.addEventListener("click", e => {
  const ps = e.target.closest("[data-pushsync]");
  if (ps) {
    ps.disabled = true;
    syncDeviceToken().then(rid => {
      if (rid) { toast("Notifications connected to the server", "ok"); openNotifs(); }
      else { toast("Not connected yet. Make sure notifications are allowed in the browser and try again.", "err", 5000); ps.disabled = false; }
    }).catch(() => { toast("Could not connect", "err"); ps.disabled = false; });
    return;
  }
  const pb = e.target.closest("[data-push]");
  if (pb) {
    pb.disabled = true;
    enablePush().then(tk => saveDeviceToken(tk).then(() => tk)).then(() => { toast(t("Notifications work on this device"), "ok"); openNotifs(); })
      .catch(err => { toast(err.message || String(err), "err", 5000); pb.disabled = false; });
    return;
  }
  const b = e.target.closest("[data-themebtn]"); if (!b) return;
  setPref(effective() === "dark" ? "light" : "dark");
});
