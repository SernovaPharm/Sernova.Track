// Service Worker: يخزن الواجهة ليعمل التطبيق دون إنترنت. بيانات Firestore ليست جزءًا من كاش التطبيق.
const VERSION = "pt-sernova-v2.70";
// الحزمة الواحدة فيها التطبيقين: تطبيق المندوب + لوحة التحكم، بنفس الملفات المشتركة وبنفس رقم النسخة
const SHELL = [
  "./index.html", "./dashboard.html", "./rep.html", "./rep.webmanifest",
  "./shared-sections.js", "./shared-doctor-picker.js", "./shared-manager-roster.js", "./shared-visit-tracking.js", "./shared-map-style.js", "./shared-point-picker.js", "./shared-map-config.js", "./shared-theme.css", "./shared-theme.js", "./shared-firebase-config.js", "./shared-fb.js",
  "./shared-constants.js", "./shared-utils.js", "./shared-branding.js", "./shared-risk.js",
  "./shared-reportkit.js", "./shared-updater.js", "./shared-toast.js", "./shared-libs.js", "./shared-title.js", "./shared-i18n.js", "./shared-i18n-data.js", "./shared-build.js", "./version.json",
  "./shared-ff.js", "./shared-bulk.js", "./shared-perms.js", "./shared-push.js",
  "./rep.css", "./rep-app.js", "./rep-data.js", "./rep-gps.js", "./rep-ui.js", "./rep-views.js", "./rep-work-requests.js", "./shared-work-requests.js", "./rep-install.js",
  "./dash-page-bplans.js", "./dash-page-requests.js", "./dash-page-ops.js", "./dash-map-visit-details.js", "./dash.css", "./dash-app.js", "./dash-data.js", "./dash-ui.js", "./dash-common.js",
  "./icon-192-v2.png", "./icon-512-v2.png"
];
const CDN_HOSTS = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com", "www.gstatic.com", "cdn.sheetjs.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^pt-sernova-v/.test(k) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// رسالة من الصفحة عند التحديث: نفعّل النسخة الجديدة فورًا
self.addEventListener("message", e => { if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  if (!sameOrigin && !CDN_HOSTS.includes(url.hostname)) return; // Firestore/Auth لا تمر عبر الكاش
  if (sameOrigin) {
    // رقم النسخة يُقرأ دائمًا من الشبكة (حتى لا يعلق كاش قديم)
    if (url.pathname.endsWith("/version.json")) return;
    // ملفات المكتبات (vendor/) ثابتة: تتقرأ من الكاش أول مرة وبعد كده فورًا
    if (url.pathname.indexOf("/vendor/") >= 0) {
      e.respondWith(caches.match(req).then(m => m || fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(ch => ch.put(req, c)); return r; })));
      return;
    }
    // الشبكة أولًا بدون كاش المتصفح، ثم الكاش عند انقطاع الإنترنت
    e.respondWith(fetch(req, { cache: "no-store" }).then(r => { const c = r.clone(); caches.open(VERSION).then(ch => ch.put(req, c)); return r; })
      .catch(() => caches.match(req).then(m => m || caches.match("./rep.html") || caches.match("./index.html"))));
  } else {
    e.respondWith(caches.match(req).then(m => m || fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(ch => ch.put(req, c)); return r; })));
  }
});
