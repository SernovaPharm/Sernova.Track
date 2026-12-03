import { themeSegHtml, bindThemeSeg } from "./shared-theme.js";
import { watchAuth, login, logout, errText, state, subscribe, initBranding } from "./dash-data.js";
import { $, $$, toast } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { brandMark } from "./shared-branding.js";
import overview from "./dash-page-overview.js";
import reps from "./dash-page-reps.js";
import doctors from "./dash-page-doctors.js";
import plans from "./dash-page-plans.js";
import visits from "./dash-page-visits.js";
import map from "./dash-page-map.js";
import reports from "./dash-page-reports.js";
import settings from "./dash-page-settings.js";
import repPage from "./dash-page-rep.js";
import repNew from "./dash-page-repnew.js";

const PAGES = {
  overview: [overview, "bi-speedometer2"], reps: [reps, "bi-people"], doctors: [doctors, "bi-person-vcard"], plans: [plans, "bi-calendar-week"],
  visits: [visits, "bi-clipboard2-check"], map: [map, "bi-map"], reports: [reports, "bi-file-earmark-bar-graph"], settings: [settings, "bi-gear"]
};
const HIDDEN = { rep: [repPage, "reps"], "rep-new": [repNew, "reps"] };
let lastRaw = "", current = "overview", signedIn = false, timer = null, active = null, watch = null;

function renderLogin(err = "") {
  const mark = brandMark(state.branding, "login-logo login-logo-img mx-auto mb-3") || `<div class="login-logo mx-auto mb-3">PT</div>`;
  $("#app").innerHTML = `<div class="login-wrap"><form class="login-card" id="lf"><span id="brand-mark">${mark}</span>
    <h4 class="text-center fw-bold" style="color:var(--title)" id="brand-name">${esc(state.branding.name)}</h4><p class="text-center text-secondary mb-4">لوحة تحكم المدير</p>
    <label class="form-label fw-bold">البريد الإلكتروني</label><input id="l-e" type="email" class="form-control mb-3" autocomplete="username" required>
    <label class="form-label fw-bold">كلمة المرور</label><input id="l-p" type="password" class="form-control mb-3" autocomplete="current-password" required>
    <div id="l-err">${err ? `<div class="alert alert-danger py-2">${esc(err)}</div>` : ""}</div>
    <button class="btn btn-gold w-100 py-2" id="l-b">دخول</button></form></div>`;
  $("#lf").onsubmit = async e => {
    e.preventDefault(); const b = $("#l-b"); b.disabled = true;
    try { await login($("#l-e").value, $("#l-p").value); } catch (x) { $("#l-err").innerHTML = `<div class="alert alert-danger py-2">${esc(errText(x))}</div>`; b.disabled = false; }
  };
  initBranding().then(() => { const m = $("#brand-mark"), n = $("#brand-name"); if (!signedIn && m && n) { m.outerHTML = brandMark(state.branding, "login-logo login-logo-img mx-auto mb-3") || `<div class="login-logo mx-auto mb-3" id="brand-mark">PT</div>`; n.textContent = state.branding.name; } });
}
function renderShell() {
  const smark = brandMark(state.branding, "logo brand-img") || `<div class="logo">PT</div>`;
  $("#app").innerHTML = `<aside class="side" id="side"><div class="brand" id="side-brand">${smark}${esc(state.branding.name)}</div>
    <nav>${Object.entries(PAGES).map(([k, [p, ic]]) => `<a class="nl" href="#/${k}" data-k="${k}"><i class="bi ${ic}"></i>${p.title}</a>`).join("")}</nav>
    <div class="foot">${themeSegHtml()}<div class="small mb-2 text-truncate">${esc(state.me.email)}</div><button class="btn btn-soft w-100 btn-sm" id="out"><i class="bi bi-box-arrow-left ms-1"></i> تسجيل الخروج</button></div></aside>
    <div class="backdrop" id="bd"></div>
    <div class="main"><div class="tb"><button class="btn btn-soft d-lg-none" id="burger"><i class="bi bi-list"></i></button><h4 id="ttl"></h4><div class="tb-sp"></div><span class="tb-date"><i class="bi bi-calendar3 ms-1"></i>${esc(new Date().toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" }))}</span></div><div class="page" id="page"></div></div>`;
  $("#out").onclick = logout;
  bindThemeSeg($(".side .foot"));
  $("#burger").onclick = () => { $("#side").classList.add("open"); $("#bd").classList.add("show"); };
  $("#bd").onclick = closeSide;
  $$(".nl").forEach(a => a.onclick = closeSide);
  go();
}
function closeSide() { $("#side")?.classList.remove("open"); $("#bd")?.classList.remove("show"); }
function go() {
  if (!signedIn) return;
  const raw = location.hash.replace("#/", "") || "overview", [k0, arg] = raw.split("/");
  const entry = PAGES[k0] || HIDDEN[k0]; const k = entry ? k0 : "overview"; current = PAGES[k] ? k : (HIDDEN[k] ? HIDDEN[k][1] : "overview");
  const [page] = entry || PAGES.overview;
  if (active && active !== page && active.destroy) active.destroy();
  if (active !== page || lastRaw !== raw) { const h = $("#page"); if (h) { delete h.dataset.built; h.innerHTML = ""; } }
  lastRaw = raw; active = page;
  $$(".nl").forEach(a => a.classList.toggle("active", a.dataset.k === current));
  $("#ttl").textContent = page.title;
  try { page.render($("#page"), arg ? decodeURIComponent(arg) : undefined); } catch (e) {
    console.error(e);
    const pg = $("#page");
    if (pg) pg.innerHTML = `<div class="alert alert-danger"><b>حدث خطأ أثناء عرض هذه الصفحة.</b><br><small>${esc(e && e.message || String(e))}</small></div>`;
  }
  showHealth();
  clearTimeout(watch);
  watch = setTimeout(() => { const pg = $("#page"); if (pg && pg.querySelector(".skel")) pg.insertAdjacentHTML("afterbegin", `<div class="alert alert-warning">البيانات لم تصل بعد. تأكد من الإنترنت ومن نشر قواعد Firestore. إن استمرت المشكلة أرسل لقطة شاشة لهذه الصفحة.</div>`); }, 9000);
}
function showHealth() {
  const pg = $("#page"); if (!pg) return;
  const errs = Object.entries(state.errors || {});
  pg.querySelector("#health")?.remove();
  if (!errs.length) return;
  const hint = errs.some(([, c]) => String(c).includes("permission")) ? "السبب غالبًا قواعد Firestore أو مستند المدير: تأكد أنك نشرت ملف firestore.rules كاملًا، وأن مستند profiles الخاص بالمدير موجود وقيمة الحقل role فيه هي manager بالضبط (حروف إنجليزية صغيرة، بدون مسافات)." : "تأكد من الإنترنت ثم أعد تحميل الصفحة.";
  pg.insertAdjacentHTML("afterbegin", `<div class="alert alert-danger" id="health"><b>تعذر تحميل بعض البيانات:</b> ${errs.map(([k, c]) => `${esc(k)} (${esc(String(c))})`).join("، ")}<br><small>${hint}</small></div>`);
}
window.addEventListener("pt-theme", () => { try { if (typeof go === "function" && document.querySelector("#page")) go(); } catch (e) {} });
window.addEventListener("hashchange", () => { go(); window.scrollTo(0, 0); });
// تحديث حي للصفحة عند وصول بيانات جديدة (بدون إزعاج أثناء الكتابة)
subscribe(() => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!signedIn) return;
    const ae = document.activeElement;
    if (ae && ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName) && $("#page")?.contains(ae)) return;
    if (document.querySelector(".modal.show")) return;
    if (active && active.noLive && $("#rf-ok")) return;
    go();
  }, 500);
});
watchAuth(async () => { await initBranding(); signedIn = true; renderShell(); }, () => { signedIn = false; active = null; renderLogin(); }, e => { signedIn = false; active = null; renderLogin(errText(e)); });
window.addEventListener("pt-brand", () => { const b = $("#side-brand"); if (b) b.innerHTML = (brandMark(state.branding, "logo brand-img") || `<div class="logo">PT</div>`) + esc(state.branding.name); });
