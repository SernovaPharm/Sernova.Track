import { MAX_ACCURACY_M, ACCEPT_ACCURACY_M, GPS_ATTEMPTS, GPS_TIMEOUT_MS, GPS_WATCH_MS } from "./shared-constants.js";

const ERR = {
  denied: "تم رفض إذن الموقع. فعّل إذن الموقع للمتصفح من إعدادات الهاتف ثم أعد المحاولة. لا يمكن تسجيل الزيارة بدون موقع.",
  unavailable: "تعذر تحديد موقعك. تأكد من تشغيل GPS والخروج لمكان مفتوح ثم أعد المحاولة.",
  timeout: "انتهت مهلة تحديد الموقع. تأكد من تشغيل GPS وأعد المحاولة.",
  accuracy: `تعذر تحديد موقع مقبول (أسوأ من ${ACCEPT_ACCURACY_M} متر) بعد ${GPS_ATTEMPTS} محاولات وانتظار. اقترب من نافذة أو الشارع ثم أعد المحاولة.`,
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

// مراقبة سريعة لعدة ثوانٍ: تلتقط أفضل قراءة متاحة بدل الاستسلام
function watchBest(ms, onProgress) {
  return new Promise(res => {
    let best = null, done = false, id = null;
    const finish = () => { if (done) return; done = true; if (id != null) { try { navigator.geolocation.clearWatch(id); } catch (e) {} } res(best); };
    const timer = setTimeout(finish, ms);
    try {
      id = navigator.geolocation.watchPosition(p => {
        const r = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        if (!best || r.accuracy < best.accuracy) best = r;
        if (onProgress) onProgress(r);
        if (r.accuracy <= MAX_ACCURACY_M) { clearTimeout(timer); finish(); }
      }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: ms });
    } catch (e) { clearTimeout(timer); finish(); }
  });
}

// يحدد الموقع لحظة الطلب فقط. يحاول حتى 3 مرات، ثم ينتظر عدة ثوانٍ لأفضل قراءة،
// ويقبل دقة أضعف من الحد مع علامة lowAccuracy تُسجَّل وتظهر للمدير بدل منع الزيارة.
export async function getValidPosition(onAttempt = () => {}) {
  if (!window.isSecureContext) throw new Error(ERR.insecure);
  if (!navigator.geolocation) throw new Error(ERR.unsupported);
  let best = null, lastErr = null;
  for (let i = 1; i <= GPS_ATTEMPTS; i++) {
    onAttempt(i, GPS_ATTEMPTS);
    try {
      const p = await once();
      if (!best || p.accuracy < best.accuracy) best = p;
      if (p.accuracy <= MAX_ACCURACY_M) return { ...p, attempts: i, lowAccuracy: false };
    } catch (e) {
      lastErr = e;
      if (e.code === 1) throw new Error(ERR.denied);
    }
  }
  // انتظار أخير: نراقب الموقع عدة ثوانٍ ونأخذ أفضل قراءة
  onAttempt(GPS_ATTEMPTS, GPS_ATTEMPTS, true);
  const w = await watchBest(GPS_WATCH_MS, r => { if (!best || r.accuracy < best.accuracy) best = r; });
  if (w && (!best || w.accuracy < best.accuracy)) best = w;
  if (best && best.accuracy <= MAX_ACCURACY_M) return { ...best, attempts: GPS_ATTEMPTS + 1, lowAccuracy: false };
  if (best && best.accuracy <= ACCEPT_ACCURACY_M) return { ...best, attempts: GPS_ATTEMPTS + 1, lowAccuracy: true };
  if (best) throw new Error(ERR.accuracy);
  throw new Error(lastErr && lastErr.code === 3 ? ERR.timeout : ERR.unavailable);
}
