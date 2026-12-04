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
  if (!pushConfigured()) throw new Error("الإشعارات غير مفعّلة في هذا الإصدار بعد (مفتاح الإشعارات لم يُضف)");
  if (!pushSupported()) throw new Error("هذا المتصفح لا يدعم إشعارات الهاتف. افتح الموقع في Chrome، لا داخل تطبيق WebView");
  const perm = pushPermission() === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") throw new Error("لم يُسمح بالإشعارات. افتح إعدادات الموقع في المتصفح واسمح بالإشعارات ثم أعد المحاولة");
  const reg = await registration();
  const mod = await import(MSG);
  const messaging = mod.getMessaging(app);
  const token = await mod.getToken(messaging, { vapidKey: PUSH_VAPID, serviceWorkerRegistration: reg });
  if (!token) throw new Error("تعذر الحصول على رمز الجهاز من جوجل");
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
