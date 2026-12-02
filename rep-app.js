import { watchAuth, login, authErrorText, state, subscribe } from "./rep-data.js";
import { viewToday, viewPlan, viewDoctors, viewHistory, openMenu } from "./rep-views.js";
import { $, $$, toast } from "./rep-ui.js";
import { esc } from "./shared-utils.js";
import { PIN_LENGTH } from "./shared-constants.js";

const TABS = [["today", "اليوم", "bi-house-door", viewToday], ["plan", "الخطة", "bi-calendar-week", viewPlan], ["doctors", "الأطباء", "bi-people", viewDoctors], ["history", "السجل", "bi-clock-history", viewHistory]];
let tab = "today", signedIn = false;

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
window.addEventListener("pt-error", e => toast(e.detail, "err", 6000));

function renderLogin(err = "") {
  $("#app").innerHTML = `<div class="login"><div class="logo">PT</div><h1>PharmaTrack</h1><p>تطبيق المندوب</p>
    <form class="box" id="lf" autocomplete="off">
      <label class="form-label fw-bold">كود المندوب</label><input id="l-code" class="form-control mb-3" autocapitalize="off" autocomplete="username" placeholder="مثال: R001">
      <label class="form-label fw-bold">الرقم السري</label><input id="l-pin" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" class="form-control pin mb-3" autocomplete="current-password" placeholder="••••••">
      <div id="l-err">${err ? `<div class="alert alert-danger py-2">${esc(err)}</div>` : ""}</div>
      <button class="btn btn-gold w-100 py-2" id="l-btn">دخول</button></form></div>`;
  $("#lf").onsubmit = async e => {
    e.preventDefault(); const b = $("#l-btn"); b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
    try { await login($("#l-code").value, $("#l-pin").value); }
    catch (x) { $("#l-err").innerHTML = `<div class="alert alert-danger py-2">${esc(authErrorText(x))}</div>`; b.disabled = false; b.textContent = "دخول"; }
  };
}

function renderShell() {
  $("#app").innerHTML = `<div class="topbar"><div class="d-flex justify-content-between align-items-center">
      <div class="brand"><i class="bi bi-capsule-pill fs-4"></i><div>PharmaTrack<div class="sub">${esc(state.rep.name)}</div></div></div>
      <div class="d-flex align-items-center gap-2"><span id="net" class="net">متصل</span><button class="iconbtn" id="menu"><i class="bi bi-list"></i></button></div></div></div>
    <div class="content" id="view"></div>
    <nav class="bnav">${TABS.map(t => `<button data-t="${t[0]}"><i class="bi ${t[2]}"></i>${t[1]}</button>`).join("")}</nav>`;
  $("#menu").onclick = openMenu;
  $$(".bnav button").forEach(b => b.onclick = () => { location.hash = b.dataset.t; });
  updateNet(); renderView();
}
function renderView() {
  if (!signedIn) return;
  const t = TABS.find(x => x[0] === tab) || TABS[0];
  $$(".bnav button").forEach(b => b.classList.toggle("active", b.dataset.t === t[0]));
  const v = $("#view"); if (!v) return;
  // لا نعيد رسم صفحة الخطة أثناء الكتابة داخل نافذة مفتوحة
  if ($("#sheet-root").children.length && t[0] === "plan") return;
  const y = window.scrollY; t[3](v); window.scrollTo(0, y);
}
function updateNet() { const n = $("#net"); if (n) { n.textContent = navigator.onLine ? "متصل" : "غير متصل"; n.classList.toggle("off", !navigator.onLine); } }
window.addEventListener("online", () => { updateNet(); toast("عاد الاتصال. جاري مزامنة الزيارات", "ok"); });
window.addEventListener("offline", () => { updateNet(); toast("لا يوجد إنترنت. يمكنك تسجيل الزيارات وستتم مزامنتها لاحقًا", "inf", 5000); });
window.addEventListener("hashchange", () => { tab = (location.hash || "#today").slice(1); renderView(); window.scrollTo(0, 0); });
subscribe(renderView);

tab = (location.hash || "#today").slice(1);
watchAuth(
  () => { signedIn = true; renderShell(); },
  () => { signedIn = false; renderLogin(); },
  e => { signedIn = false; renderLogin(authErrorText(e)); }
);
