// Service Worker للإشعارات: يستقبل رسائل FCM والتطبيق مغلق ويظهرها من أعلى الهاتف.
// نسخة كلاسيكية (importScripts) لأن Firebase compat متوافقة مع Service Worker.
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyC-yteBa9HM-W8_nExCNQgnGi4530QXo5Q",
  authDomain: "sernovamandop.firebaseapp.com",
  projectId: "sernovamandop",
  storageBucket: "sernovamandop.firebasestorage.app",
  messagingSenderId: "319320270890",
  appId: "1:319320270890:web:0a7c4e5e7b34f55d287b53"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(function (payload) {
  const n = payload.notification || {};
  const d = payload.data || {};
  const title = n.title || d.title || "سيرنوفا";
  const body = n.body || d.body || "";
  return self.registration.showNotification(title, {
    body: body,
    icon: "./icon-192-v2.png",
    badge: "./icon-192-v2.png",
    dir: "rtl",
    lang: "ar",
    tag: d.tag || "sernova",
    data: { link: d.link || "./", kind: d.kind || "" }
  });
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || "./";
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (let i = 0; i < list.length; i++) { const c = list[i]; if (c.url.indexOf(link) >= 0 && "focus" in c) return c.focus(); }
    return clients.openWindow(link);
  }));
});
