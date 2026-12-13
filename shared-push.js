// إشعارات الهاتف (Web Push) — الطلب والسماح ورمز الجهاز.
// يعمل في Chrome على أندرويد وفي أي متصفح حديث، ولا يعمل داخل تطبيق WebView.
import { app } from "./shared-firebase-config.js";
import { PUSH_VAPID } from "./shared-push-config.js";

const SW_URL = "push-sw.js";
const SW_SCOPE = "./push-scope/";
const MSG = "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";

export function pushSupported() {
  try {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  } catch (e) { return false; }
}
export function pushConfigured() { return !!PUSH_VAPID; }
export function pushPermission() {
  try { return typeof Notification !== "undefined" ? Notification.permission : "default"; } catch (e) { return "default"; }
}

let regP = null;
function registration() {
  if (!regP) regP = navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  return regP;
}

// يطلب السماح ويرجّع رمز الجهاز (token) — أو يرمي خطأ برسالة عربية واضحة
export async function enablePush() {
  if (!pushConfigured()) throw new Error("Notifications are not enabled in this build yet (the notifications key has not been added)");
  if (!pushSupported()) throw new Error("This browser does not support phone notifications. Open the site in Chrome, not inside a WebView app");
  const perm = pushPermission() === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Notifications were not allowed. Open the site settings in the browser, allow notifications, then try again");
  const reg = await registration();
  const mod = await import(MSG);
  const messaging = mod.getMessaging(app);
  const token = await mod.getToken(messaging, { vapidKey: PUSH_VAPID, serviceWorkerRegistration: reg });
  if (!token) throw new Error("Could not get the device token from Google");
  return token;
}

// رمز الجهاز الحالي إن كان مسموحًا من قبل (بدون طلب جديد)
export async function existingToken() {
  if (!pushConfigured() || !pushSupported() || pushPermission() !== "granted") return "";
  try {
    const reg = await registration();
    const mod = await import(MSG);
    const messaging = mod.getMessaging(app);
    return await mod.getToken(messaging, { vapidKey: PUSH_VAPID, serviceWorkerRegistration: reg }) || "";
  } catch (e) { return ""; }
}

// إشعار يصل والتطبيق مفتوح: نمرّره للواجهة
export async function onForegroundPush(cb) {
  if (!pushConfigured() || !pushSupported()) return;
  try {
    const mod = await import(MSG);
    mod.onMessage(mod.getMessaging(app), p => cb(p));
  } catch (e) {}
}
