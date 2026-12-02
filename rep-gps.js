import { MAX_ACCURACY_M, GPS_ATTEMPTS, GPS_TIMEOUT_MS } from "./shared-constants.js";

const ERR = {
  denied: "تم رفض إذن الموقع. فعّل إذن الموقع للمتصفح من إعدادات الهاتف ثم أعد المحاولة. لا يمكن تسجيل الزيارة بدون موقع.",
  unavailable: "تعذر تحديد موقعك. تأكد من تشغيل GPS والخروج لمكان مفتوح ثم أعد المحاولة.",
  timeout: "انتهت مهلة تحديد الموقع. تأكد من تشغيل GPS وأعد المحاولة.",
  accuracy: `دقة الموقع ضعيفة (أسوأ من ${MAX_ACCURACY_M} متر) بعد ${GPS_ATTEMPTS} محاولات. اقترب من الشارع أو مكان مفتوح وأعد المحاولة.`,
  insecure: "الموقع الجغرافي يعمل فقط عند فتح التطبيق من رابط آمن (HTTPS). افتح التطبيق من الرابط الرسمي.",
  unsupported: "هذا المتصفح لا يدعم تحديد الموقع."
};

function once() {
  return new Promise((res, rej) => {
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      e => rej(e),
      { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS, maximumAge: 0 }
    );
  });
}

// يحدد الموقع لحظة الطلب فقط، ويعيد حتى 3 محاولات إذا كانت الدقة ضعيفة
export async function getValidPosition(onAttempt = () => {}) {
  if (!window.isSecureContext) throw new Error(ERR.insecure);
  if (!navigator.geolocation) throw new Error(ERR.unsupported);
  let best = null, lastErr = null;
  for (let i = 1; i <= GPS_ATTEMPTS; i++) {
    onAttempt(i, GPS_ATTEMPTS);
    try {
      const p = await once();
      if (!best || p.accuracy < best.accuracy) best = p;
      if (p.accuracy <= MAX_ACCURACY_M) return { ...p, attempts: i };
    } catch (e) {
      lastErr = e;
      if (e.code === 1) throw new Error(ERR.denied);
    }
  }
  if (best) throw new Error(ERR.accuracy);
  throw new Error(lastErr && lastErr.code === 3 ? ERR.timeout : ERR.unavailable);
}
