// إعدادات Firebase + تهيئة الخدمات (مشروع sernovamandop)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyC-yteBa9HM-W8_nExCNQgnGi4530QXo5Q",
  authDomain: "sernovamandop.firebaseapp.com",
  projectId: "sernovamandop",
  storageBucket: "sernovamandop.firebasestorage.app",
  messagingSenderId: "319320270890",
  appId: "1:319320270890:web:0a7c4e5e7b34f55d287b53"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// تخزين محلي دائم: يسمح بتسجيل الزيارات دون إنترنت ومزامنتها لاحقًا
const isDashboard = /dashboard/i.test(location.pathname);
export const db = initializeFirestore(app, {
  localCache: isDashboard
    ? memoryLocalCache()   // لوحة المدير تعمل بالإنترنت فقط
    : persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});
