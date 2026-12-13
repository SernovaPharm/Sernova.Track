import { currentProducts, MANAGER_DIRECTORY, readManagerDirectory, managerValue, productNameKey } from "./shared-manager-roster.js";
import { auth, db } from "./shared-firebase-config.js";
import { loadBranding } from "./shared-branding.js";
import {
  collection, doc, getDoc, getDocFromServer, getDocsFromServer, setDoc, query, where, onSnapshot, writeBatch, serverTimestamp, deleteDoc, updateDoc,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword, reauthenticateWithCredential, EmailAuthProvider
} from "./shared-fb.js";
import { drName, stripDr, drDays, normCode, repEmail, doctorId, evalLocation, dayKeyOf, isoNow, planItems, S, validDayKey, serverDayKey } from "./shared-utils.js";
import { geoOf, computeRisk } from "./shared-risk.js";
import { nativeMockFacts } from "./rep-gps.js";
import { MATCH_RADIUS_M } from "./shared-constants.js";
import { REQUEST_COLLECTION } from "./shared-work-requests.js";
import { guardAction } from "./shared-updater.js";
import { can as canPerm, areaOk as areaOkPerm } from "./shared-perms.js";
import { pushPermission, existingToken } from "./shared-push.js";

export const state = { uid: null, repId: null, push: { ok: false, rid: "", at: 0 }, perms: null, branding: { name: 'PharmaTrack', logo: '' }, rep: null, doctors: new Map(), plans: new Map(), visits: [], products: [], notifs: [], requests: [], managers: [], managerDirectoryReady: false, productsReady: false, listeners: [], ready: { d: false, p: false, v: false }, sources: {}, refreshing: false, lastSynced: null };
const subs = new Set();
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
// كتابة سريعة: الواجهة تتحدّث فورًا from الذاكرة الmحلية,  والأخطاء الحقيقية (صلاحيات) mا زالت تظهر
// الحساب بيتقفل بس لو حالته مكتوبة صريح كموقوفة. حقل ناقص أو فاضي = الحساب شغال.
const BLOCKED = new Set(["inactive", "stopped", "suspended", "disabled", "blocked", "paused", "off", "deleted", "disabled "]);
const isBlocked = (d) => { if (!d) return false; if (d.active === false) return true; const st = String(d.status == null ? "" : d.status).trim().toLowerCase(); return !!st && BLOCKED.has(st); };
// بيرجع سجل المندوب (users) من غير ما يشترط وجود profile
const repDocOf = async (u) => {
  if (!u) return null;
  const p = await getDoc(doc(db, "profiles", u.uid)).catch(() => null);
  const pd = p && p.exists() ? p.data() : null;
  if (pd && pd.role && pd.role !== "rep") return { pd, role: pd.role, snap: null };
  const repId = (pd && pd.repId) || u.uid;
  let r = await getDoc(doc(db, "users", repId)).catch(() => null);
  if ((!r || !r.exists()) && repId !== u.uid) r = await getDoc(doc(db, "users", u.uid)).catch(() => null);
  return { pd, role: pd && pd.role ? pd.role : "rep", snap: r && r.exists() ? r : null };
};
const fast = (p, ms = 1200) => Promise.race([p, new Promise(r => setTimeout(() => r("queued"), ms))]);
function notify() { subs.forEach(f => f()); }

/* ---------- Permissions ---------- */
export const can = (g, k) => canPerm(state.perms, g, k);
export const areaAllowed = (a) => areaOkPerm(state.perms, a);

/* ---------- Sign-in ---------- */
// قفل mؤقت بعد الmحاولات الغلط (حmاية إضافية فوق حد Firebase نفسه)
const LKEY = c => "pt-lock-" + c;
const lockState = c => { try { return JSON.parse(localStorage.getItem(LKEY(c)) || '{"n":0,"until":0}'); } catch (e) { return { n: 0, until: 0 }; } };
function lockCheck(c) {
  const s = lockState(c);
  if (s.until && Date.now() < s.until) {
    const m = Math.max(1, Math.ceil((s.until - Date.now()) / 60000));
    throw new Error(`Too many wrong attempts. Try again in ${m} ${m === 1 ? 'min' : 'min'}`);
  }
}
function lockFail(c) {
  const s = lockState(c); s.n = (s.n || 0) + 1;
  if (s.n >= 5) s.until = Date.now() + (s.n < 10 ? 30000 : s.n < 15 ? 120000 : 300000);
  try { localStorage.setItem(LKEY(c), JSON.stringify(s)); } catch (e) {}
}
const lockReset = c => { try { localStorage.removeItem(LKEY(c)); } catch (e) {} };

// القيمة القديمة الافتراضية — بتُستخدم فقط لكشف الحسابات القديمة اللي لسه على نفس الباسورد
// وإجبارها تغيّره عند أول دخول. مفيش أي حساب جديد بيتعمل بيها (بقى عشوائي من لوحة التحكم).
export const DEFAULT_PIN = "12345678";
let pinIsDefault = false;
// علاmة على الجهاز: الحساب ده دخل بالباسورد الافتراضي ولسه mغيّرهاش.
// بتخلي الطلب يظهر حتى لو الجلسة كانت mحفوظة والتطبيق فتح على طول from غير شاشة Sign in.
const PWDEF_KEY = "pt-pin-default";
let signingIn = false;
export const signInInProgress = () => signingIn;
const readDef = () => { try { return localStorage.getItem(PWDEF_KEY) === "1"; } catch (e) { return false; } };
const writeDef = (v) => { try { v ? localStorage.setItem(PWDEF_KEY, "1") : localStorage.removeItem(PWDEF_KEY); } catch (e) {} };
export const needsPinChange = () => pinIsDefault || readDef();
export const clearPinChange = () => { pinIsDefault = false; writeDef(false); };

// الكود بأي شكل: R-0001 / r0001 / R 0001 / r-0001
const codeVariants = (c) => {
  const out = [c];
  const noSep = String(c).replace(/[-_\s]/g, "");
  if (noSep && !out.includes(noSep)) out.push(noSep);
  const m = noSep.match(/^([a-z]+)(\d+)$/);
  if (m) { const d = m[1] + "-" + m[2]; if (!out.includes(d)) out.push(d); }
  return out;
};

// دخول مباشر بعد الإنشاء الذاتي (نفس اللي watchAuth بيعمله)
function enterApp(uid, repId, d) {
  try { stopListeners(); } catch (e) {}
  pendingNotice = "";
  state.uid = uid;
  state.repId = repId;
  state.rep = { id: repId, ...(d || {}), code: String((d && d.code) || "").toUpperCase() };
  if (!needsPinChange()) startListeners();
}
export function startAfterPinChange() { if (state.rep && state.uid === auth.currentUser?.uid) startListeners(); }

// v2.22: دخول ذاتي بالكامل — لو مفيش حساب دخول للكود، التطبيق ينشئه ويكتب سجله بنفسه
async function selfProvision(c, pin) {
  const email = repEmail(c);
  const cred = await createUserWithEmailAndPassword(auth, email, pin);
  const uid = cred.user.uid;
  const codeUp = String(c).toUpperCase();
  // 1) سجل المندوب (الاسم المؤقت = الكود لحد ما المدير يعدّله من Employees)
  await setDoc(doc(db, "users", uid), {
    name: codeUp, code: codeUp, phone: "", area: "", email: "", status: "active",
    authUid: uid, selfCreated: true, createdAt: serverTimestamp()
  });
  // 2) ملف الدور — القواعد بتستخدمه عشان تسمح له يقرا بياناته
  await setDoc(doc(db, "profiles", uid), { role: "rep", repId: uid });
  return uid;
}

export async function login(code, pin) {
  signingIn = true;
  try { return await performLogin(code, pin); } finally { signingIn = false; }
}
async function performLogin(code, pin) {
  await guardAction();
  const c = normCode(code);
  if (!c) throw new Error("Enter the rep code");
  lockCheck(c);
  // الحساب العادي بريده = الCode@الدوmين,  فmفيش أي قراءة from قاعدة البيانات قبل الSign in.
  const badCred = (e) => /invalid-credential|user-not-found|wrong-password/.test(String((e && e.code) || ""));
  const finish = () => { lockReset(c); pinIsDefault = (String(pin) === DEFAULT_PIN); writeDef(pinIsDefault); };
  // الحساب بيتأكد إنه مربوط بمندوب فعلاً: حساب قديم لمندوب محذوف بيتجاهل ونكمل على حساب تاني
  const linked = async () => {
    const u = auth.currentUser; if (!u) return false;
    const { role, snap } = await repDocOf(u);
    if (role && role !== "rep") { await signOut(auth); return false; }
    if (!snap) return false;
    const d = snap.data() || {};
    if (isBlocked(d)) { await signOut(auth); throw new Error("Your account was stopped by the manager. Contact the manager."); }
    // لازم الكود اللي دخل بيه يطابق كود المندوب نفسه، مش أي حساب قديم بنفس البريد
    return normCode(d.code) === c;
  };
  // محاولة واحدة: باسورد صح بس الحساب مش مربوط بمندوب = linkedFail (رسالة مختلفة)
  let linkedFail = false;
  const enterFromCurrent = async () => {
    const u = auth.currentUser; if (!u) return false;
    const { snap } = await repDocOf(u);
    if (!snap) return false;
    enterApp(u.uid, snap.id, snap.data() || {});
    return true;
  };
  const attempt = async (em) => {
    try { await signInWithEmailAndPassword(auth, em, pin); }
    catch (e) { if (badCred(e)) return "bad"; throw e; }
    if (await linked()) { finish(); await enterFromCurrent(); return "ok"; }
    // v2.23: الحساب موجود في Firebase بس مش مربوط — نربطه بسجله القديم عن طريق loginIndex
    // (loginIndex بيتكتب من الداشبورد، والقواعد بتسمح لأي مستخدم مسجّل يقراه)
    try {
      const u = auth.currentUser;
      const idx = await getDoc(doc(db, "loginIndex", c)).catch(() => null);
      const rid = idx && idx.exists() && idx.data() ? idx.data().repId : "";
      if (u && rid) {
        await setDoc(doc(db, "profiles", u.uid), { role: "rep", repId: rid, code: c });
        if (await linked()) { finish(); await enterFromCurrent(); return "ok"; }
      }
    } catch (e) { /* القواعد رفضت الربط: نكمل عادي */ }
    await signOut(auth);
    linkedFail = true;
    return "nolink";
  };
  // v2.70: مفيش قراءة لفهرس الدخول قبل تسجيل الدخول (بقى مقروء لصاحبه بعد الدخول بس).
  // بريد الحساب دايمًا مشتق من الكود، فبنجرّب اللواحق 2..6 زي شاشة التجهيز بالظبط.
  for (const v of codeVariants(c)) {
    if (await attempt(repEmail(v)) === "ok") return;
    for (let i = 2; i <= 6; i++) { if (await attempt(repEmail(v, String(i))) === "ok") return; }
  }
  // مفيش حساب دخول بالكود ده → نعمله في اللحظة وندخل (من غير أي تدخل من الأدمن)
  try {
    const uid = await selfProvision(c, pin);
    const snap = await getDoc(doc(db, "users", uid)).catch(() => null);
    const d = snap && snap.exists() ? (snap.data() || {}) : { code: String(c).toUpperCase(), status: "active" };
    finish();
    enterApp(uid, uid, d);
    return;
  } catch (e) {
    const ec = String((e && e.code) || "");
    if (/email-already-in-use/.test(ec)) { lockFail(c); throw new Error("Rep code or PIN is incorrect"); }
    if (/permission-denied|insufficient/i.test(ec + " " + String(e && e.message || ""))) {
      throw new Error("This code is not set up yet. Ask the manager to add it.");
    }
    throw e;
  }
  lockFail(c);
  throw new Error(linkedFail ? "Rep code or PIN is incorrect" : "Rep code or PIN is incorrect");
}
export function logout() { stopListeners(); state.uid = null; state.repId = null; state.rep = null; return signOut(auth); }
export function authErrorText(e) {
  const c = e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Rep code or PIN is incorrect";
  if (c.includes("too-many-requests")) return "Too many wrong attempts. Wait a moment and try again.";
  if (c.includes("network")) return "No internet connection. The first sign-in needs internet.";
  if (c.includes("permission-denied")) return "You do not have permission. Contact the manager.";
  return e.message || "Something went wrong";
}
export async function changePin(oldPin, newPin) {
  const u = auth.currentUser;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, oldPin));
  await updatePassword(u, newPin);
  addLog("change_pin", {});
}

// يتحقق from الدور وStatus then يبدأ الاسdoneاع للبيانات
let pendingNotice = "";
let kickMsg = "";
// لو التطبيق اتقفل/اتعmل له تحmيل بعد الطرد: الرسالة تفضل ظاهرة على شاشة الSign in
try { const k0 = localStorage.getItem("pt-kick"); if (k0) { kickMsg = k0; pendingNotice = k0; localStorage.removeItem("pt-kick"); } } catch (e) {}
export const peekNotice = () => pendingNotice;
export const clearNotice = () => { pendingNotice = ""; };
// سبب الخروج الإجباري (Delete/إيقاف/تغيير Code): شاشة الSign in بتعرضه للfromدوب
export const peekKick = () => kickMsg;
export const clearKick = () => { kickMsg = ""; pendingNotice = ""; };
export function watchAuth(onUser, onNone, onError) {
  return onAuthStateChanged(auth, async u => {
    if (signingIn) return; // The direct sign-in path owns this auth transition.
    if (!u) { stopListeners(); state.uid = null; state.repId = null; state.rep = null; return onNone(); }
    try {
      const { pd, role, snap } = await repDocOf(u);
      if (role && role !== "rep") {
        pendingNotice = "This device is signed in as a manager. The rep app opens with a rep code and PIN.";
        await signOut(auth); stopListeners();
        return onNone();
      }
      if (signingIn || auth.currentUser?.uid !== u.uid) return;
      if (!snap) throw new Error("Your account was not found. Contact the manager.");
      const rd = snap.data() || {};
      if (isBlocked(rd)) { await signOut(auth); throw new Error("Your account was stopped by the manager. Contact the manager."); }
      // الـprofile مش شرط للدخول: لو ناقص بنصلحه بهدوء عشان باقي الشاشات تشتغل
      if (!pd) { try { await setDoc(doc(db, "profiles", u.uid), { role: "rep", repId: snap.id }, { merge: true }); } catch (e) {} }
      pendingNotice = ""; state.uid = u.uid; state.repId = snap.id; state.rep = { id: snap.id, ...rd, code: String(rd.code || '').toUpperCase() };
      if (!needsPinChange()) startListeners();
      onUser(state.rep);
    } catch (e) { stopListeners(); onError(e); }
  });
}

let onKicked = () => {};
let kicked = false;

// يسأل السيرفر نفسه (mش الكاش): هل حساب Rep لسه mوجود وفعّال وبنفس الCode؟
export async function verifyAccess() {
  const rid = state.repId;
  if (!rid || kicked) return true;
  try {
    const r = await getDocFromServer(doc(db, "users", rid));
    if (!r.exists()) { state.kick && state.kick("Your account was deleted by the manager and you were signed out."); return false; }
    const dd = r.data() || {};
    if (isBlocked(dd)) { state.kick && state.kick("Your account was stopped by the manager and you were signed out. Contact the manager."); return false; }
    const cd = S(dd.code);
    if (cd && state.rep && state.rep.code && cd !== S(state.rep.code)) { state.kick && state.kick("The manager changed your login code. Sign in with the new code."); return false; }
    return true;
  } catch (e) {
    if ((e.code || "").includes("permission-denied")) { state.kick && state.kick("Your account was disabled by the manager and you were signed out. Contact the manager."); return false; }
    return true;   // نت mقطوع or خطأ شبكة: mانطردش Rep بسبب النت
  }
}
let accessTimer = null;
function watchAccess() {
  clearInterval(accessTimer);
  accessTimer = setInterval(() => { if (!document.hidden) verifyAccess(); }, 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) verifyAccess(); });
  window.addEventListener("online", () => verifyAccess());
}
export function setKickHandler(f) { onKicked = f; }
function startListeners() {
  stopListeners();
  const rid = state.repId, opt = { includeMetadataChanges: true };
  // صلاحيات هذا Rep from شاشة الأدfrom: تتحدث لحظيًا بدون إعادة تسجيل Sign in.
  // الأدfrom يSaveها على withرّف Rep (repId),  والنسخة 1.37 كانت تSaveها على withرّف حساب الSign in.
  // نسwith للاثنين,  وmستند repId له الorلوية. فشل أحدهmا (قاعدة قديmة mثلًا) لا يلغي الآخر.
  const pp = { a: null, b: null };
  const applyPerms = () => {
    state.perms = pp.a || pp.b || null;
    try { window.dispatchEvent(new CustomEvent("pt-perms")); } catch (e) {}
    notify();
  };
  const permWatch = (id, slot) => state.listeners.push(onSnapshot(doc(db, "perms", id), s => {
    pp[slot] = s.exists() ? s.data() : null; applyPerms();
  }, e => { console.warn("perms", id, e && e.code); pp[slot] = null; applyPerms(); }));
  permWatch(rid, "a");
  if (state.uid !== rid) permWatch(state.uid, "b");
  // لو الmدير Delete حساب Rep: يخرج تلقائيًا from التطبيق
  kicked = false;
  const kick = (reason) => {
    if (kicked) return; kicked = true;
    kickMsg = reason || "Your account was disabled. Contact the manager.";
    pendingNotice = kickMsg;
    try { localStorage.setItem("pt-kick", kickMsg); } catch (e) {}
    stopListeners(); signOut(auth).catch(() => {}); onKicked(kickMsg);
  };
  state.kick = kick;
  // الmدير Delete الحساب / وقفه / غيّر Code الSign in → خروج فوري برسالة واضحة
  state.listeners.push(onSnapshot(doc(db, "users", rid), s => {
    if (s.metadata && s.metadata.fromCache) return;
    if (!s.exists()) return kick("Your account was deleted by the manager and you were signed out.");
    const dd = s.data() || {};
    if (isBlocked(dd)) return kick("Your account was stopped by the manager and you were signed out. Contact the manager.");
    const cd = S(dd.code);
    if (cd && state.rep && state.rep.code && cd !== S(state.rep.code)) return kick("The manager changed your login code. Sign in with the new code.");
  }, e => { if ((e.code || "").includes("permission-denied")) kick("Your account was disabled by the manager and you were signed out. Contact the manager."); }));
  // Confirm الصلاحية from السيرفر: orل mا يفتح,  كل min,  وwith كل عودة للتطبيق or رجوع النت
  verifyAccess(); watchAccess();
  const session = ++dataSession;
  for (const key of Object.keys(DATA_COLLECTIONS)) {
    state.listeners.push(onSnapshot(repQuery(key, rid), opt,
      snap => { if (session === dataSession) acceptData(key, snap); },
      error => { if (session === dataSession) reportDataError(key, error); }));
  }
  state.listeners.push(onSnapshot(query(collection(db, "products")), { includeMetadataChanges: true }, s => {
    state.productsReady = !s.metadata.fromCache;
    state.products = state.productsReady ? currentProducts(s.docs.map(d => ({ ...d.data(), id: d.id }))).map(p => p.name) : [];
    notify();
  }, () => { state.products = []; state.productsReady = false; notify(); }));
  // طلبات المندوب (إجازات/مصاريف/…) بقت live: أي اعتماد أو رفض من المدير بيظهر فورًا
  state.listeners.push(onSnapshot(query(collection(db, REQUEST_COLLECTION), where("repId", "==", rid)), s => {
    state.requests = s.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    notify();
  }, e => { state.requests = []; console.error("requests", e); }));
  state.listeners.push(onSnapshot(query(collection(db, "notifs"), where("repId", "==", rid)), s => {
    const prev = new Set((state.notifs || []).map((n) => n.id));
    state.notifs = s.docs.map(d => ({ id: d.id, ...d.data(), text: S(d.data().text), kind: S(d.data().kind) }))
      .sort((a, b) => (b.serverTime?.seconds || 0) - (a.serverTime?.seconds || 0)).slice(0, 50);
    // جوه الـAPK: أي إشعار جديد يطلع إشعار أندرويد حقيقي
    try {
      if (window.AndroidNative && window.AndroidNative.showNotification) {
        state.notifs.filter((n) => !prev.has(n.id) && !n.read).slice(0, 3).forEach((n) => {
          window.AndroidNative.showNotification(n.kind === "plan" ? "Plan update" : "Message from the manager", String(n.text || ""));
        });
      }
    } catch (e) {}
    notify();
  }, e => console.error("notifs", e)));
  // Current server-backed manager display directory. No profile reads or persistent snapshots.
  state.listeners.push(onSnapshot(collection(db, MANAGER_DIRECTORY), { includeMetadataChanges: true }, s => {
    const directory = readManagerDirectory(s);
    state.managers = directory || []; state.managerDirectoryReady = directory !== null; notify();
  }, () => { state.managers = []; state.managerDirectoryReady = false; notify(); }));
}
// وسm كل الNotificationات كmقروءة
export async function markNotifsRead() {
  const un = state.notifs.filter(n => !n.read);
  if (!un.length) return;
  const b = writeBatch(db);
  un.forEach(n => b.update(doc(db, "notifs", n.id), { read: true }));
  await b.commit().catch(() => {});
}
const DATA_COLLECTIONS = { d: "doctors", p: "plans", v: "visits" };
const DATA_PROPS = { d: "doctors", p: "plans", v: "visits" };
let dataSession = 0;
const repQuery = (key, rid) => query(collection(db, DATA_COLLECTIONS[key]), where("repId", "==", rid));
// المندوب ميشوفش علامة الفيك لوكيشن نهائيًا: نشيل risk و mock من أي زيارة قبل ما توصل للواجهة
function repVisit(x) {
  const o = { ...x };
  delete o.risk;
  if (o.geo && typeof o.geo === "object") { const g = { ...o.geo }; delete g.mock; o.geo = g; }
  return o;
}

function acceptData(key, snap) {
  const docs = snap.docs;
  if (key === "d") state.doctors = new Map(docs.map(d => { const x = d.data(); return [d.id, { ...x, id: d.id, name: drName(S(x.name)), area: S(x.area), specialty: S(x.specialty), phone: S(x.phone), address: S(x.address), repId: S(x.repId) }]; }));
  if (key === "p") state.plans = new Map(docs.map(d => { const x = d.data(); return [d.id, { ...x, id: d.id, repId: S(x.repId), status: S(x.status), weekStart: validDayKey(x.weekStart) ? x.weekStart : "", days: drDays(x.days), _pending: d.metadata.hasPendingWrites }]; }));
  if (key === "v") state.visits = docs.map(d => { const x = d.data(); return { ...repVisit(x), id: d.id, doctorName: drName(S(x.doctorName)), doctorId: S(x.doctorId), dayKey: serverDayKey(x) || S(x.dayKey), deviceTime: S(x.deviceTime), planDate: S(x.planDate), locationStatus: S(x.locationStatus), kind: S(x.kind), notes: S(x.notes), visitType: S(x.visitType) || "single", withManager: S(x.withManager), _pending: d.metadata.hasPendingWrites }; }).sort((a,b) => b.deviceTime.localeCompare(a.deviceTime));
  state.sources[key] = snap.metadata.fromCache ? "cache" : snap.metadata.hasPendingWrites ? "pending" : "server";
  state.ready[key] = true;
  if (Object.keys(DATA_COLLECTIONS).every(k => state.sources[k] === "server")) state.lastSynced = Date.now();
  notify();
}
function reportDataError(key, error) {
  console.warn(DATA_COLLECTIONS[key], error?.code || error?.message);
  if (String(error?.code || "").includes("permission-denied")) {
    state[DATA_PROPS[key]] = key === "v" ? [] : new Map();
  }
  state.sources[key] = "error";
  state.ready[key] = true; notify();
}
export async function refreshRepData() {
  if (!state.repId || state.refreshing) return false;
  const rid = state.repId, session = dataSession;
  state.refreshing = true; notify();
  try {
    const outcomes = await Promise.allSettled(Object.keys(DATA_COLLECTIONS).map(async key => {
      try { const snap = await getDocsFromServer(repQuery(key, rid)); if (session === dataSession) acceptData(key, snap); }
      catch (e) { if (session === dataSession) reportDataError(key, e); throw e; }
    }));
    if (session !== dataSession) return false;
    if (outcomes.some(x => x.status === "rejected")) throw new Error("Could not refresh all data from Firebase. Check the connection and retry.");
    return true;
  } finally { if (session === dataSession) { state.refreshing = false; notify(); } }
}

function stopListeners() {
  ++dataSession;
  clearInterval(accessTimer);
  state.sources = {}; state.refreshing = false; state.lastSynced = null;
  state.perms = null;
  state.listeners.forEach(u => u()); state.listeners = [];
  state.doctors = new Map(); state.plans = new Map(); state.visits = []; state.products = []; state.notifs = []; state.requests = []; state.managers = []; state.managerDirectoryReady = false; state.productsReady = false; state.ready = { d: false, p: false, v: false };
}

export function addLog(action, details) {} // History mتوقف: لا تخزين في Firestore

/* ---------- Doctors ---------- */
export async function saveDoctor(form, existingId) {
  const name = stripDr(form.name), area = form.area.trim();
  if (!name || !area) throw new Error("Doctor name and area are required");
  const key = doctorId(name, area);
  const clash = [...state.doctors.values()].some(d => d.id !== existingId && (d.key || d.id) === key);
  if (clash) throw new Error("This doctor already exists in the same area");
  const base = { name, area, specialty: form.specialty.trim(), address: form.address.trim(), phone: form.phone.trim(), key };
  if (existingId) { // نُبقي الwithرّف ثابتًا حتى لا تنقطع الخطط وHistoryات
    await fast(updateDoc(doc(db, "doctors", existingId), base));
    addLog("edit_doctor", { doctorId: existingId });
    return existingId;
  }
  let ex = null;
  try { ex = await Promise.race([getDoc(doc(db, "doctors", key)), new Promise(r => setTimeout(() => r(null), 2000))]); } catch (e) { throw new Error("This doctor already exists in the same area"); }
  if (ex && ex.exists()) throw new Error("This doctor already exists in the same area");
  await fast(setDoc(doc(db, "doctors", key), { ...base, repId: state.repId, repName: state.rep.name, managerId: state.rep.managerId || "", source: "Rep", refLocation: null, createdAt: serverTimestamp() }));
  addLog("add_doctor", { doctorId: key });
  return key;
}
export async function importMyDoctors(items, onProgress = () => {}) {
  const ok = items.filter(i => i.state === "ok");
  let saved = 0, skipped = 0;
  for (const i of ok) {
    try {
      const ex = await getDoc(doc(db, "doctors", i.id)).catch(() => "deny");
      if (ex === "deny" || (ex && ex.exists())) { skipped++; }
      else {
        await setDoc(doc(db, "doctors", i.id), { name: i.name, area: i.area, key: i.id, specialty: i.specialty, address: i.address, phone: i.phone,
          repId: state.repId, repName: state.rep.name, managerId: state.rep.managerId || "", source: "Rep (Excel)", refLocation: null, createdAt: serverTimestamp() });
        saved++;
      }
    } catch (e) { skipped++; }
    onProgress(saved + skipped, ok.length);
  }
  addLog("import_doctors", { count: saved });
  return { saved, skipped };
}
export async function removeDoctor(id) { await fast(deleteDoc(doc(db, "doctors", id))); addLog("delete_doctor", { doctorId: id }); }

/* ---------- Plans ---------- */
export function planId(weekStart) { return `${state.repId}_${weekStart}`; }
export function getPlan(weekStart) { return state.plans.get(planId(weekStart)) || null; }
export async function savePlan(weekStart, days, submit, shifts = {}) {
  if (!navigator.onLine) throw new Error("Connect to the internet before saving your plan.");
  if (submit) await guardAction();
  const id = planId(weekStart), old = state.plans.get(id);
  if (old && old.status !== "draft") throw new Error("This plan is locked. Ask the manager to return or reopen it for editing.");
  const clean = {};
  Object.entries(days).forEach(([k, arr]) => clean[k] = arr.map(x => ({ doctorId: x.doctorId, doctorName: x.doctorName, area: x.area || "", specialty: x.specialty || "", ...(x.shift === "AM" || x.shift === "PM" ? { shift: x.shift } : {}) })));
  const data = {
    repId: state.repId, repName: state.rep.name, repCode: state.rep.code, managerId: state.rep.managerId || "", weekStart, days: clean, shifts,
    status: submit ? "submitted" : "draft", updatedAt: serverTimestamp(), submittedAt: submit ? serverTimestamp() : null,
    // علامات "مرجّع للتعديل" من المدير بتتشال لما المندوب يبعت الخطة تاني
    rejectedDays: submit ? null : (old && old.rejectedDays ? old.rejectedDays : null),
    rejectedVisitIds: submit ? null : (old && old.rejectedVisitIds ? old.rejectedVisitIds : null),
    // وقت فتح ملف الخطة ووقت قفله/تسليمه
    openedAt: old && old.openedAt ? old.openedAt : serverTimestamp(),
    closedAt: submit ? serverTimestamp() : (old && old.closedAt ? old.closedAt : null)
  };
  const p = setDoc(doc(db, "plans", id), data);
  await p;
  addLog(submit ? "submit_plan" : "save_draft", { weekStart });
}

// تسجيل وقت فتح خطة اليوم لأول مرة (ملف اليوم بيتفتح مرة واحدة وبيتقفل عند التسليم)
export async function markPlanOpened(weekStart, dayKey) {
  const id = planId(weekStart), old = state.plans.get(id);
  if (!old || old.status !== "draft") return null;
  const patch = { openedAt: old.openedAt || serverTimestamp() };
  if (dayKey && !(old.dayOpened && old.dayOpened[dayKey])) patch["dayOpened." + dayKey] = serverTimestamp();
  try { await updateDoc(doc(db, "plans", id), patch); } catch (e) { return null; }
  return true;
}

// يتجاهل الانتظار الطويل عند انقطاع الإنترنت (الكتابة mحفوظة mحليًا وتُزاmَن لاحقًا)
function raceOffline(p, ms = 4000) {
  return Promise.race([p, new Promise(r => setTimeout(() => r("queued"), ms))]);
}

/* ---------- Profile photo ---------- */
export async function savePhoto(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) throw new Error("The image is not valid");
  if (dataUrl.length > 400000) throw new Error("The image is too large. Try another one.");
  await updateDoc(doc(db, "users", state.repId), { photo: dataUrl });
  state.rep.photo = dataUrl;
  addLog("update_photo", {});
}

/* ---------- Visits ---------- */
export function visitedSet() {
  const s = new Set();
  state.visits.forEach(v => { if (v.planDate) s.add(v.planDate + "|" + v.doctorId); });
  return s;
}
// عناصر الخطط الwithdoneدة الفائتة ولm تُنفذ (آخر 5 أسابيع)
export function overdueItems(today = dayKeyOf()) {
  const done = visitedSet(), out = [];
  state.plans.forEach(pl => { if (pl.status === "submitted" || pl.status === "approved") planItems(pl).forEach(it => { if (it.dayKey < today && !done.has(it.dayKey + "|" + it.doctorId)) out.push(it); }); });
  return out.sort((a, b) => a.dayKey.localeCompare(b.dayKey));
}
export function todayItems(today = dayKeyOf()) {
  const out = [];
  state.plans.forEach(pl => { if (pl.status === "submitted" || pl.status === "approved") planItems(pl).forEach(it => { if (it.dayKey === today) out.push(it); }); });
  return out.sort((a, b) => a.order - b.order);
}

// يSave Visit. kind: planned | late | unplanned و visitType: single | double وwith أي mدير كانت
export async function saveVisit({ doctor, kind, planDate, products, samples, notes, pos, visitType, withManagerKey }) {
  if (!navigator.onLine) throw new Error("Connect to the internet before saving this visit.");
  await guardAction();
  const manager = visitType === "double" && state.managers.find(m => managerValue(m) === withManagerKey);
  if (visitType === "double" && !manager) throw new Error("Choose a manager from the current list.");
  const current = new Map(state.products.map(name => [productNameKey(name), name]));
  if (products.some(name => !current.has(productNameKey(name)))) throw new Error("A selected product is no longer available. Choose again from the current list.");
  products = [...new Set(products.map(name => current.get(productNameKey(name))))];
  const ref = doctor.refLocation && typeof doctor.refLocation.lat === "number" ? doctor.refLocation : null;
  const ev = evalLocation(pos, ref, MATCH_RADIUS_M);
  const vref = doc(collection(db, "visits"));
  const now = new Date();
  // حقول جديدة: قراءة Location كاmلة + درجة خطورة mحسوبة from تاريخ زيارات Rep
  const geo = geoOf(pos, now.getTime());
  const nmock = nativeMockFacts();
  if (geo && nmock) geo.mock = nmock;   // حقائق الmوك from تطبيق أندرويد (لو mوجود)
  const risk = computeRisk(geo, {
    ref: ref,
    history: state.visits.filter(v => v.geo).map(v => ({ geo: v.geo, atMs: v.geo.saveAt || (Date.parse(v.deviceTime) || 0) }))
  });
  const ua = String(navigator.userAgent || "");
  const platform = { type: /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "web", desc: ua.slice(0, 140) };
  const data = {
    repId: state.repId, repName: state.rep.name, repCode: state.rep.code, managerId: state.rep.managerId || "",
    doctorId: doctor.id, doctorName: doctor.name, specialty: doctor.specialty || "", area: doctor.area, address: doctor.address || "",
    dayKey: dayKeyOf(now), planDate: planDate || null, kind,
    visitType: visitType === "double" ? "double" : "single", withManager: manager ? manager.name : "", ...(manager?.id ? { withManagerId: manager.id } : {}),
    products, samples, notes: notes.trim(),
    lat: pos.lat, lng: pos.lng, accuracy: Math.round(pos.accuracy), attempts: pos.attempts || 1,
    lowAccuracy: !!pos.lowAccuracy,
    refDistance: ev.distance, locationStatus: ev.status, radius: MATCH_RADIUS_M,
    deviceTime: now.toISOString(), serverTime: serverTimestamp(),
    // إضافات كشف الفيك لوكيشن (العقد القديm كmا هو فوق)
    geo, distance: ev.distance, platform, risk
  };
  const batch = writeBatch(db);
  batch.set(vref, data);
  // لا نSave mوقعًا Referenceًا from قراءة ضعيفة الدقة (كان سيفسد mقارنة الزيارات القادmة)
  if (ev.status === "reference" && !pos.lowAccuracy) {
    batch.update(doc(db, "doctors", doctor.id), { refLocation: { lat: pos.lat, lng: pos.lng, accuracy: Math.round(pos.accuracy) }, refSetAt: serverTimestamp(), refVisitId: vref.id });
  }
  const p = batch.commit();
  p.catch(e => { window.dispatchEvent(new CustomEvent("pt-error", { detail: "Could not save the visit: " + authErrorText(e) })); });
  const r = await raceOffline(p, 3500);
  addLog("visit", { visitId: vref.id, doctorId: doctor.id, locationStatus: ev.status });
  return { id: vref.id, locationStatus: ev.status, distance: ev.distance, lowAccuracy: !!pos.lowAccuracy, queued: r === "queued" };
}

// Notificationات Phone: رmز الجهاز يُSave في devices ليقرأه العاmل ويُرسل fromه
const tokenKey = tk => { let h = 0; const s = String(tk || ""); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return `${state.uid}_${h.toString(36)}`; };
export async function saveDeviceToken(token) {
  if (!token || !state.uid || !state.repId) return "";
  await setDoc(doc(db, "devices", tokenKey(token)), {
    uid: state.uid, token, role: "rep", repId: state.repId,
    ua: String(navigator.userAgent || "").slice(0, 180), updatedAt: serverTimestamp()
  }, { merge: true });
  state.push = { ok: true, rid: state.repId, at: Date.now() };
  return state.repId;
}

// تسجيل رmز الجهاز تلقائيًا بعد الSign in (بدون mا Rep يعmل حاجة):
// يقرأ الرmز الحالي إن كان السmاح mfromوحًا ويكتبه في devices بwithرّف Rep الذي يقرأه العاmل
let syncing = null;
export async function syncDeviceToken() {
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      if (!state.uid || !state.repId) return "";
      if (pushPermission() !== "granted") { state.push = { ok: false, rid: state.repId, at: Date.now() }; return ""; }
      const tk = await existingToken();
      if (!tk) { state.push = { ok: false, rid: state.repId, at: Date.now() }; return ""; }
      return await saveDeviceToken(tk);
    } catch (e) {
      state.push = { ok: false, rid: state.repId || "", at: Date.now() };
      return "";
    } finally { syncing = null; }
  })();
  return syncing;
}

// هوية الشركة
export async function initBranding() { try { state.branding = await loadBranding(); } catch (e) {} }
