import { initUpdate } from "./shared-updater.js";
import { themeSegHtml, bindThemeSeg } from "./shared-theme.js";
import { applyDir, translateTree, langSegHtml, bindLangSeg, dateLoc } from "./shared-i18n.js";
applyDir();
import { watchAuth, login, logout, errText, state, subscribe, initBranding, can } from "./dash-data.js";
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
import managers from "./dash-page-managers.js";
import permsPage from "./dash-page-perms.js";
import { effSig } from "./shared-perms.js";
import { openPushPanel, initPush } from "./dash-pushui.js";

const PAGES = {
  overview: [overview, "bi-speedometer2"], reps: [reps, "bi-people"], managers: [managers, "bi-diagram-3"], doctors: [doctors, "bi-person-vcard"], plans: [plans, "bi-calendar-week"],
  visits: [visits, "bi-clipboard2-check"], map: [map, "bi-map"], reports: [reports, "bi-file-earmark-bar-graph"], settings: [settings, "bi-gear"],
  perms: [permsPage, "bi-shield-lock"]
};
// المشرف (مدير الفريق) لا يرى إدارة المناديب والمشرفين والإعدادات
const ADMIN_ONLY = new Set(["reps", "managers", "settings", "rep", "rep-new", "perms"]);
const isSup = () => state.me?.role === "supervisor";
const HIDDEN = { rep: [repPage, "reps"], "rep-new": [repNew, "reps"] };
let lastRaw = "", current = "overview", signedIn = false, timer = null, active = null, watch = null, lastPerms = "";
// زر التثبيت: نحتفظ بحدث المتصفح لو وصل قبل ما الشاشة تترسم
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); deferredInstall = e;
  const b = document.querySelector("#pt-install"); if (b) b.hidden = false;
});
window.addEventListener("appinstalled", () => { deferredInstall = null; const b = document.querySelector("#pt-install"); if (b) b.hidden = true; });
// هل تظهر هذه الصفحة لهذا المستخدم؟ (المشرف لا يرى صفحات الإدارة العامة، والصلاحيات تحجب الباقي)
const canPage = (k) => (!isSup() || !ADMIN_ONLY.has(k)) && can("pages", k);
const firstAllowed = () => Object.keys(PAGES).find((k) => canPage(k)) || "overview";

function renderLogin(err = "") {
  const mark = brandMark(state.branding, "login-logo login-logo-img mx-auto mb-3") || `<div class="login-logo mx-auto mb-3">PT</div>`;
  const lamp = `<svg viewBox="0 0 240 420" class="lp-svg" aria-hidden="true"><defs><linearGradient id="lpS" x1="0" x2="1"><stop offset="0" stop-color="#6b4a2a"/><stop offset=".5" stop-color="#f2c98a"/><stop offset="1" stop-color="#6b4a2a"/></linearGradient></defs>
    <g stroke="#b98d55" stroke-width="3" stroke-linecap="round" fill="none"><path d="M120 150 L52 400"/><path d="M120 150 L188 400"/><path d="M120 150 L120 405"/></g>
    <ellipse cx="120" cy="408" rx="86" ry="7" fill="#000" opacity=".5"/>
    <path d="M70 40 L170 40 L196 140 L44 140 Z" fill="url(#lpS)" class="lp-shade"/>
    <g class="lp-ribs" stroke="rgba(60,30,0,.35)" stroke-width="2"><path d="M95 40 L82 140"/><path d="M120 40 L120 140"/><path d="M145 40 L158 140"/></g>
    <rect x="116" y="140" width="8" height="14" fill="#b98d55"/><circle cx="170" cy="150" r="5" fill="#d9a85f" class="lp-pull"/></svg>`;
  $("#app").innerHTML = `<div class="login-wrap lp-wrap" id="lpw"><div class="lp-bokeh"></div><div class="lp-cone"></div>
    <button type="button" class="lp-lamp" id="lp-lamp" title="💡">${lamp}</button>
    <form class="login-card lp-card" id="lf"><span id="brand-mark">${mark}</span>
    <h4 class="fw-bold lp-h" id="brand-name">${esc(state.branding.name)}</h4><p class="lp-sub mb-4">لوحة تحكم المدير</p>
    <label class="form-label fw-bold">البريد الإلكتروني</label><input id="l-e" type="email" class="form-control mb-3" autocomplete="username" required>
    <label class="form-label fw-bold">كلمة المرور</label><input id="l-p" type="password" class="form-control mb-3" autocomplete="current-password" required>
    <div id="l-err">${err ? `<div class="alert alert-danger py-2">${esc(err)}</div>` : ""}</div>
    <button class="btn btn-gold w-100 py-2 lp-btn" id="l-b">دخول</button><div class="mt-3 d-flex justify-content-center">${langSegHtml()}</div></form></div>`;
  $("#lp-lamp").onclick = () => $("#lpw").classList.toggle("lp-on");
  bindLangSeg($("#lf"), () => translateTree($("#app")));
  translateTree($("#app"));
  $("#lf").onsubmit = async e => {
    e.preventDefault(); const b = $("#l-b"); b.disabled = true;
    try { await login($("#l-e").value, $("#l-p").value); } catch (x) { $("#l-err").innerHTML = `<div class="alert alert-danger py-2">${esc(errText(x))}</div>`; b.disabled = false; }
  };
  initBranding().then(() => { const m = $("#brand-mark"), n = $("#brand-name"); if (!signedIn && m && n) { m.outerHTML = brandMark(state.branding, "login-logo login-logo-img mx-auto mb-3") || `<div class="login-logo mx-auto mb-3" id="brand-mark">PT</div>`; n.textContent = state.branding.name; } });
}
function renderShell() {
  const smark = brandMark(state.branding, "logo brand-img") || `<div class="logo">PT</div>`;
  // مجموعات القائمة الجانبية (زي الريل): بند رئيسي، ثم المتابعة، ثم الإدارة
  const NAV_GROUPS = [
    { label: "", keys: ["overview"] },
    { label: "المتابعة", keys: ["reps", "managers", "doctors", "plans", "visits", "map"] },
    { label: "الإدارة", keys: ["reports", "settings", "perms"] }
  ];
  const allowed = Object.keys(PAGES).filter(canPage);
  const used = new Set();
  const groups = NAV_GROUPS.map(g => { const keys = g.keys.filter(k => allowed.includes(k)); keys.forEach(k => used.add(k)); return { label: g.label, keys }; });
  const rest = allowed.filter(k => !used.has(k));
  if (rest.length) groups[groups.length - 1].keys.push(...rest);
  let idx = 0;
  const navHtml = groups.filter(g => g.keys.length).map(g =>
    (g.label ? `<div class="nav-sec"><span>${esc(g.label)}</span></div>` : "") +
    g.keys.map(k => `<a class="nl" href="#/${k}" data-k="${k}" style="--i:${(idx += 1)}" title="${esc(PAGES[k][0].title)}"><i class="bi ${PAGES[k][1]}"></i><span class="nl-t">${esc(PAGES[k][0].title)}</span></a>`).join("")
  ).join("");
  const min = (() => { try { return localStorage.getItem("pt-side-min") === "1"; } catch (e) { return false; } })();
  document.body.classList.toggle("side-min", min);
  $("#app").innerHTML = `<aside class="side" id="side"><button type="button" class="side-tgl" id="side-tgl" aria-label="تصغير القائمة" title="تصغير القائمة"><i class="bi bi-chevron-double-left"></i></button>
    <div class="brand" id="side-brand">${smark}<span class="brand-t">${esc(state.branding.name)}</span></div>
    <nav>${navHtml}</nav>
    <div class="foot"><div class="foot-segs">${themeSegHtml()}${langSegHtml()}</div><div class="small mb-2 text-truncate foot-mail">${esc(state.me.email)}</div><button class="btn btn-soft w-100 btn-sm" id="out"><i class="bi bi-box-arrow-left ms-1"></i><span class="nl-t">تسجيل الخروج</span></button></div></aside>
    <div class="backdrop" id="bd"></div>
    <div class="main"><div class="tb"><button class="btn btn-soft d-lg-none" id="burger"><i class="bi bi-list"></i></button><h4 id="ttl"></h4><div class="tb-sp"></div><button class="btn btn-soft me-2" id="pt-install" hidden title="تثبيت التطبيق على الشاشة الرئيسية"><i class="bi bi-phone ms-1"></i><span class="pi-t">تثبيت</span></button><button class="btn btn-soft me-2" id="bell" title="إشعارات الهاتف"><i class="bi bi-bell"></i></button><span class="tb-date"><i class="bi bi-calendar3 ms-1"></i>${esc(new Date().toLocaleDateString(dateLoc(), { weekday: "long", day: "numeric", month: "long" }))}</span></div><div class="page" id="page"></div></div>`;
  $("#out").onclick = logout;
  bindThemeSeg($(".side .foot"));
  bindLangSeg($(".side .foot"));
  translateTree($("#app"));
  // زر طي/فتح الشريط الجانبي (يتحفظ الاختيار)
  const tgl = $("#side-tgl");
  const paintTgl = () => {
    const on = document.body.classList.contains("side-min");
    tgl.setAttribute("aria-label", on ? "توسيع القائمة" : "تصغير القائمة");
    tgl.setAttribute("title", on ? "توسيع القائمة" : "تصغير القائمة");
    tgl.setAttribute("aria-expanded", String(!on));
  };
  paintTgl();
  tgl.onclick = () => {
    document.body.classList.toggle("side-min");
    try { localStorage.setItem("pt-side-min", document.body.classList.contains("side-min") ? "1" : "0"); } catch (e) {}
    paintTgl();
  };
  // اختصار Ctrl+B / Cmd+B لطي القائمة (زي محررات الكود)
  if (!window.__ptSideKey) {
    window.__ptSideKey = true;
    document.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || String(e.key).toLowerCase() !== "b") return;
      if (!document.querySelector("#side-tgl")) return;
      e.preventDefault();
      document.querySelector("#side-tgl").click();
    });
  }
  // تثبيت تطبيق المدير على الشاشة الرئيسية (مستقل عن تطبيق المندوب)
  const inst = $("#pt-install");
  if (inst) {
    const alone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    const mobileUA = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    inst.hidden = alone() || !mobileUA;
    inst.onclick = async () => {
      if (deferredInstall) {
        try {
          deferredInstall.prompt();
          const r = await deferredInstall.userChoice;
          if (r && r.outcome === "accepted") inst.hidden = true;
        } catch (e) {}
        deferredInstall = null;
        return;
      }
      const el = document.createElement("div");
      el.className = "toast-i inf";
      el.style.maxWidth = "340px";
      el.textContent = /iPhone|iPad|iPod/i.test(navigator.userAgent || "")
        ? "على الآيفون: اضغط زرار المشاركة (المربع بالسهم) ثم «إضافة إلى الشاشة الرئيسية»."
        : "من قائمة المتصفح اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».";
      document.getElementById("toasts").appendChild(el);
      setTimeout(() => el.remove(), 8000);
    };
  }
  $("#bell").onclick = openPushPanel;
  initPush();
  lastPerms = effSig(state.perms);
  $("#burger").onclick = () => { $("#side").classList.add("open"); $("#bd").classList.add("show"); };
  $("#bd").onclick = closeSide;
  $$(".nl").forEach(a => a.onclick = closeSide);
  go();
}
function closeSide() { $("#side")?.classList.remove("open"); $("#bd")?.classList.remove("show"); }
function go() {
  if (!signedIn) return;
  let raw = location.hash.replace("#/", "") || firstAllowed();
  // صفحة ممنوعة (بصلاحية أو بدور): نرجع لأول صفحة مسموحة — لا تُفتح حتى بالرابط
  if (!canPage(raw.split("/")[0]) && !HIDDEN[raw.split("/")[0]]) { raw = firstAllowed(); location.hash = "#/" + raw; }
  const [k0, arg] = raw.split("/");
  const entry = PAGES[k0] || HIDDEN[k0]; const k = entry ? k0 : "overview"; current = PAGES[k] ? k : (HIDDEN[k] ? HIDDEN[k][1] : "overview");
  const [page] = entry || PAGES.overview;
  if (active && active !== page && active.destroy) active.destroy();
  if (active !== page || lastRaw !== raw) { const h = $("#page"); if (h) { delete h.dataset.built; h.innerHTML = ""; } }
  lastRaw = raw; active = page;
  $$(".nl").forEach(a => a.classList.toggle("active", a.dataset.k === current));
  $("#ttl").textContent = page.title;
  try { page.render($("#page"), arg ? decodeURIComponent(arg) : undefined); translateTree($("#page")); translateTree($(".tb")); } catch (e) {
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
// تغيّر الصلاحيات لحظيًا: نعيد بناء القائمة والصفحة بدون إعادة تسجيل دخول
window.addEventListener("pt-perms", () => {
  const j = effSig(state.perms);
  if (j === lastPerms || !signedIn) return;
  lastPerms = j;
  renderShell();
  toast("تم تحديث صلاحياتك", "inf", 3000);
});
// مدى التواريخ: نفحص كل دقيقة لو صلاحية بدأت أو انتهت (تتشال لوحدها)
setInterval(() => { try { window.dispatchEvent(new CustomEvent("pt-perms")); } catch (e) {} }, 60000);
window.addEventListener("pt-theme", () => { try { if (typeof go === "function" && document.querySelector("#page")) go(); } catch (e) {} });
window.addEventListener("hashchange", () => {
  // انتقال ناعم بين التبويبات: الصفحة القديمة تخرج، والجديدة تدخل
  const pg = $("#page");
  if (pg && pg.firstElementChild) {
    pg.classList.remove("pg-in"); pg.classList.add("pg-out");
    setTimeout(() => {
      pg.classList.remove("pg-out");
      go();
      pg.classList.add("pg-in");
      setTimeout(() => pg.classList.remove("pg-in"), 460);
    }, 110);
  } else { go(); }
  window.scrollTo(0, 0);
});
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

// تحديث فوري للوحة المدير: نفس آلية التطبيق — تقرأ version.json وتعرض «تم تحديث التطبيق» ثم تحدّث
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
initUpdate();
