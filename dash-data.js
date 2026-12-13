import { app, auth, db, firebaseConfig } from "./shared-firebase-config.js";
import { MANAGER_DIRECTORY, currentManagerProfiles, directoryRecord, readManagerDirectory } from "./shared-manager-roster.js";
import { loadBranding, writeBranding } from "./shared-branding.js";
import {
  collection, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, setDoc, updateDoc, deleteDoc, query, where, onSnapshot, writeBatch, runTransaction, serverTimestamp,
  signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, getAuth, initializeApp, deleteApp
} from "./shared-fb.js";
import { drName, stripDr, drDays, normCode, repEmail, doctorId, dayKeyOf, addDays, chunk, planItems, S, validDayKey, serverDayKey } from "./shared-utils.js";
import { PIN_LENGTH } from "./shared-constants.js";
import { guardAction } from "./shared-updater.js";
import { can as canPerm, areaOk as areaOkPerm, areaList as areaListPerm } from "./shared-perms.js";

export const state = { uid: null, me: null, perms: null, branding: { name: 'PharmaTrack', logo: '' }, reps: new Map(), doctors: new Map(), plans: new Map(), visits: [], products: new Map(), managers: [], managerDirectoryReady: false, ready: {}, cacheFrom: null, unsubs: [], errors: {} };

// توحيد الوثائق القديمة/الناقصة حتى لا يكسر حقل مفقود العرض
const normRep = (id, x) => ({ id, ...x, name: S(x.name), code: S(x.code).toUpperCase(), area: S(x.area), phone: S(x.phone), email: S(x.email), status: S(x.status) });
const normDoc = (id, x) => ({ id, ...x, name: drName(S(x.name)), area: S(x.area), specialty: S(x.specialty), phone: S(x.phone), address: S(x.address), repId: S(x.repId) });
const normPlan = (id, x) => ({ id, ...x, repId: S(x.repId), repName: S(x.repName), weekStart: validDayKey(x.weekStart) ? x.weekStart : "", status: S(x.status), days: drDays(x.days) });
const normVisit = (id, x) => ({ id, ...x, repId: S(x.repId), repName: S(x.repName), doctorName: drName(S(x.doctorName)), doctorId: S(x.doctorId), area: S(x.area), dayKey: serverDayKey(x) || S(x.dayKey), deviceTime: S(x.deviceTime), planDate: S(x.planDate), locationStatus: S(x.locationStatus), kind: S(x.kind), notes: S(x.notes), visitType: S(x.visitType) || "single", withManager: S(x.withManager) });
const subs = new Set();
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
// كتابة سريعة: الواجهة تتحدّث فورًا من الذاكرة المحلية، والأخطاء الحقيقية (صلاحيات) ما زالت تظهر
// كل كتابة بتستنى السيرفر فعليًا: مفيش "queued" ولا نجاح وهمي — أي فشل بيطلع للمستخدم
const fast = (p) => p;
const notify = () => subs.forEach(f => f());

export function errText(e) {
  const c = e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-email")) return "Incorrect email or password";
  if (c.includes("too-many-requests")) return "Too many attempts. Wait a bit";
  if (c.includes("email-already-in-use")) return "This code is already used by a sign-in account";
  if (c.includes("permission-denied")) return "No permission (check Firestore rules are published and the manager profile in profiles)";
  if (c.includes("network")) return "No internet connection";
  return e.message || "Unexpected error";
}

/* ---------- الصلاحيات ---------- */
export const can = (g, k) => canPerm(state.perms, g, k);
export const areaAllowed = (a) => areaOkPerm(state.perms, a);
export const areasAllowed = () => areaListPerm(state.perms);

/* ---------- الدخول ---------- */
// الدخول: الأدمن بالبريد، وأي حد تاني بكوده (المدير بكود المدير، والمندوب من تطبيق المندوب)
export const login = (idOrEmail, pass) => {
  const v = String(idOrEmail || "").trim();
  const email = v.includes("@") ? v : repEmail(v);
  return signInWithEmailAndPassword(auth, email, pass);
};
export function logout() { stop(); return signOut(auth); }
// رسالة توضيحية تظهر مرة واحدة على شاشة الدخول (جلسة قديمة/دور غير مناسب) بدل خطأ أحمر
let pendingNotice = "";
export const peekNotice = () => pendingNotice;
export const clearNotice = () => { pendingNotice = ""; };
export function watchAuth(onUser, onNone, onError) {
  return onAuthStateChanged(auth, async u => {
    if (!u) { stop(); return onNone(); }
    try {
      const p = await getDoc(doc(db, "profiles", u.uid));
      const role = p.exists() ? String(p.data().role ?? "").trim().toLowerCase() : "";
      if (!p.exists() || (role !== "manager" && role !== "supervisor")) {
        // جلسة قديمة على نفس الجهاز (غالبًا من تطبيق المندوب): نخرج منها بهدوء ونرجّع شاشة الدخول
        // برسالة توضيحية، مش خطأ أحمر قبل ما المستخدم يكتب أي حاجة.
        const email = u.email || "";
        const isRep = p.exists() && role === "rep";
        pendingNotice = isRep
          ? `Account ${email} is signed in on this device as a rep account, and the dashboard opens with a manager account. Sign in with the manager email and password.`
          : p.exists()
            ? `Account ${email} has role "${p.data().role ?? "empty"}" — dashboard sign-in needs a manager account.`
            : `Account ${email} is not linked to a manager account. Sign in with the manager account.`;
        await signOut(auth); stop();
        return onNone();
      }
      pendingNotice = ""; state.uid = u.uid; state.me = { email: u.email, name: p.data().name || (role === "supervisor" ? "Supervisor" : "Manager"), role };
      start(); onUser(state.me);

    } catch (e) { stop(); onError(e); }
  });
}

/* ---------- الاستماع للبيانات ---------- */
function start() {
  stop();
  const today = dayKeyOf(); state.cacheFrom = addDays(today, -62);
  const mark = k => { state.ready[k] = true; delete state.errors[k]; notify(); };
  const err = k => e => { console.error(k, e); state.errors[k] = e.code || e.message || "error"; state.ready[k] = true; notify(); };
  const opt = { includeMetadataChanges: false };
  const sup = state.me?.role === "supervisor", myUid = state.uid;
  state.unsubs.push(onSnapshot(sup ? query(collection(db, "users"), where("managerId", "==", myUid)) : collection(db, "users"), s => { state.reps = new Map(s.docs.map(d => [d.id, normRep(d.id, d.data())])); mark("reps"); }, err("users")));
  state.unsubs.push(onSnapshot(sup ? query(collection(db, "doctors"), where("managerId", "==", myUid)) : collection(db, "doctors"), s => { state.doctors = new Map(s.docs.map(d => [d.id, normDoc(d.id, d.data())])); mark("doctors"); }, err("doctors")));
  state.unsubs.push(onSnapshot(sup ? query(collection(db, "plans"), where("managerId", "==", myUid)) : query(collection(db, "plans"), where("weekStart", ">=", addDays(today, -70))), s => { state.plans = new Map(s.docs.map(d => [d.id, normPlan(d.id, d.data())])); mark("plans"); }, err("plans")));
  state.unsubs.push(onSnapshot(collection(db, "products"), s => { state.products = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data() }])); notify(); }, err("products")));
  state.unsubs.push(onSnapshot(collection(db, MANAGER_DIRECTORY), { includeMetadataChanges: true }, s => {
    const directory = readManagerDirectory(s);
    state.managers = directory || []; state.managerDirectoryReady = directory !== null; notify();
  }, () => { state.managers = []; state.managerDirectoryReady = false; notify(); }));
  let managerFingerprint;
  if (!sup) state.unsubs.push(onSnapshot(collection(db, "profiles"), { includeMetadataChanges: true }, s => {
    if (s.metadata.fromCache || s.metadata.hasPendingWrites || state.uid !== myUid) return;
    const fingerprint = JSON.stringify(s.docs.filter(d => ["manager", "supervisor"].includes(roleKey(d.data()))).map(d => [d.id, d.data()]));
    if (fingerprint === managerFingerprint) return;
    managerFingerprint = fingerprint;
    reconcileManagerDirectory().catch(e => { managerFingerprint = undefined; console.warn("manager directory", e); });
  }, e => console.warn("manager profile sync", e)));
  // صلاحيات المستخدم الحالي: تتحدث لحظيًا من غير إعادة تسجيل دخول
  state.unsubs.push(onSnapshot(doc(db, "perms", myUid), s => {
    state.perms = s.exists() ? s.data() : null;
    try { window.dispatchEvent(new CustomEvent("pt-perms")); } catch (e) {}
    notify();
  }, e => { console.warn("perms", e); state.perms = null; }));
  state.unsubs.push(onSnapshot(sup ? query(collection(db, "visits"), where("managerId", "==", myUid)) : query(collection(db, "visits"), where("dayKey", ">=", state.cacheFrom)), s => {
    state.visits = s.docs.map(d => normVisit(d.id, d.data())).sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || "")); mark("visits");
  }, err("visits")));
}
function stop() { state.unsubs.forEach(u => u()); state.unsubs = []; state.perms = null; state.ready = {}; state.errors = {}; state.reps = new Map(); state.doctors = new Map(); state.plans = new Map(); state.visits = []; state.products = new Map(); state.managers = []; state.managerDirectoryReady = false; }

// زيارات فترة أقدم من الكاش
export async function visitsRange(from, to) {
  if (state.me?.role === "supervisor") return state.visits.filter(v => v.dayKey >= from && v.dayKey <= to);
  if (from >= state.cacheFrom) return state.visits.filter(v => v.dayKey >= from && v.dayKey <= to);
  const s = await getDocs(query(collection(db, "visits"), where("dayKey", ">=", from), where("dayKey", "<=", to)));
  return s.docs.map(d => normVisit(d.id, d.data())).sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
}
export async function plansRange(from, to) {
  if (state.me?.role === "supervisor") { const lo = addDays(from, -6); return new Map([...state.plans.entries()].filter(([, p]) => p.weekStart >= lo && p.weekStart <= to)); }
  const s = await getDocs(query(collection(db, "plans"), where("weekStart", ">=", addDays(from, -6)), where("weekStart", "<=", to)));
  return new Map(s.docs.map(d => [d.id, normPlan(d.id, d.data())]));
}

// سجل العمليات متوقف: لا يُخزَّن شيء في Firestore حتى لا يستهلك مساحة
export function log(action, details = {}) {}

/* ---------- حسابات المناديب (بدون تسجيل خروج المدير) ---------- */
// رسائل أخطاء Firebase Auth اللي بتظهر للمدير بدل الكود الإنجليزي الغامض
export function authErrText(e) {
  const c = String((e && (e.code || e.message)) || "");
  if (c.includes("email-already-in-use")) return "This code already has a login account.";
  if (c.includes("unauthorized-domain")) return "This site address is not allowed to create logins in Firebase (Authorized domains).";
  if (c.includes("operation-not-allowed")) return "Email/Password sign-in is turned off in Firebase Authentication.";
  if (c.includes("invalid-api-key") || c.includes("api-key-not-valid")) return "The Firebase API key in the app config is wrong.";
  if (c.includes("weak-password")) return "The password is too weak for Firebase.";
  if (c.includes("invalid-email")) return "The generated login email is not valid.";
  if (c.includes("too-many-requests") || c.includes("TOO_MANY_ATTEMPTS")) return "Too many attempts. Wait a minute and try again.";
  if (c.includes("network")) return "No connection to Firebase. Check the internet and try again.";
  return (e && (e.code || e.message)) || "Unknown error";
}
// إنشاء حساب الدخول من Firebase REST مباشرة:
//  • نفس مشروع التطبيق ونفس مفتاح الـAPI
//  • من غير أي SDK على الجهاز، فجلسة المدير اللي فاتح بيها الداشبورد ما تتغيّرش ولا تتحوّل لحساب المندوب
async function restAuth(path, body) {
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:" + path + "?key=" + encodeURIComponent(firebaseConfig.apiKey), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({ returnSecureToken: true }, body))
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = (j && j.error && j.error.message) || ("HTTP " + r.status);
    const e = new Error(m);
    // توحيد أسماء الأخطاء مع أسماء الـSDK عشان بقية الكود يفهمها
    e.code = m === "EMAIL_EXISTS" ? "auth/email-already-in-use"
      : m === "WEAK_PASSWORD : Password should be at least 6 characters" ? "auth/weak-password"
      : m === "INVALID_EMAIL" ? "auth/invalid-email"
      : m === "OPERATION_NOT_ALLOWED" ? "auth/operation-not-allowed"
      : m === "TOO_MANY_ATTEMPTS_TRY_LATER" ? "auth/too-many-requests"
      : "auth/" + String(m).toLowerCase().replace(/[^a-z0-9]+/g, "-");
    throw e;
  }
  return j;
}
async function createAuthUser(email, pin) {
  const j = await restAuth("signUp", { email, password: pin });
  // نتأكد إن الحساب بيدخل فعلاً بنفس البيانات قبل ما نقول إنه جاهز (نفس الطريقة، برضه من غير جلسة)
  try { await restAuth("signInWithPassword", { email, password: pin }); }
  catch (v) { throw new Error("Login was created but cannot sign in: " + authErrText(v)); }
  return j.localId;
}
const pinOk = p => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(p);

export async function createRep(f) {
  const code = normCode(f.code), name = f.name.trim();
  if (!name || !code) throw new Error("Name and code are required");
  if (!pinOk(f.pin)) throw new Error(`The initial PIN must be ${PIN_LENGTH} digits`);
  // الكود مستخدم فقط لو فيه مندوب حالي بنفس الكود (فهرس قديم متبقي من مندوب محذوف لا يمنع)
  if ([...state.reps.values()].some(r => normCode(r.code) === code)) throw new Error("Rep code is already used");
  let email = repEmail(code), uid, legacy = false;
  try { uid = await createAuthUser(email, f.pin); }
  catch (e) {
    if (!String(e.code || "").includes("email-already-in-use")) throw e;
    // حساب دخول قديم لنفس الكود (مندوب محذوف أو PIN اتعمله reset): نجرّب لاحقة رقمية صغيرة
    let done = false;
    for (let i = 2; i <= 6 && !done; i++) {
      const em = repEmail(code, String(i));
      try { uid = await createAuthUser(em, f.pin); email = em; legacy = true; done = true; }
      catch (e2) { if (!String(e2.code || "").includes("email-already-in-use")) throw e2; }
    }
    if (!done) throw new Error("Could not create a login for this code. Delete the old account in Firebase or use a different code.");
  }
  const b = writeBatch(db);
  b.set(doc(db, "users", uid), { name, code, phone: f.phone.trim(), area: f.area.trim(), email: (f.email || "").trim(), title: (f.title || "").trim(), status: "active", authUid: uid, createdAt: serverTimestamp() });
  b.set(doc(db, "profiles", uid), { role: "rep", repId: uid });
  // البريد العادي مشتق من الكود، فمفيش مستند فهرسة. الفهرسة بتبقى للحسابات اللي بريدها مختلف بس.
  if (legacy) b.set(doc(db, "loginIndex", code), { email, repId: uid, uid, legacy: true });
  await b.commit(); log("create_rep", { repId: uid, code });
  return uid;
}
export async function updateRep(id, f) {
  await updateDoc(doc(db, "users", id), { name: f.name.trim(), phone: f.phone.trim(), area: f.area.trim(), email: (f.email || "").trim(), title: (f.title || "").trim() });
  log("update_rep", { repId: id });
}
export async function setRepStatus(id, status) { await updateDoc(doc(db, "users", id), { status }); log("rep_status", { repId: id, status }); }
// إعادة تعيين PIN: حساب دخول جديد لنفس المندوب، ويُلغى الحساب القديم
export async function resetPin(rep, pin) {
  if (!pinOk(pin)) throw new Error(`The PIN must be ${PIN_LENGTH} digits`);
  let email = "", uid = "";
  for (let i = 2; i <= 6; i++) {
    const em = repEmail(rep.code, String(i));
    try { uid = await createAuthUser(em, pin); email = em; break; }
    catch (e) { if (!String(e.code || "").includes("email-already-in-use")) throw e; }
  }
  if (!uid) throw new Error("Could not create a new login for this code. Delete the old account in Firebase or use a different code.");
  const b = writeBatch(db);
  b.set(doc(db, "profiles", uid), { role: "rep", repId: rep.id });
  if (rep.authUid && rep.authUid !== uid) b.delete(doc(db, "profiles", rep.authUid));
  b.set(doc(db, "loginIndex", rep.code), { email, repId: rep.id, uid, legacy: true });
  b.update(doc(db, "users", rep.id), { authUid: uid, pinResetAt: serverTimestamp() });
  await b.commit(); log("reset_pin", { repId: rep.id });
}

/* ---------- v2.26: تجهيز حسابات الدخول من سجلات الموظفين (employees) ---------- */
// نفس الأسلوب اللي بيستخدمه resetPin/createRep: حساب الدخول بيتعمل من Firebase REST
// فجلسة المدير اللي فاتح الداشبورد ما تتغيّرش، وبعدها بنكتب profiles + users + loginIndex.
// v2.70 (أمني): مفيش PIN افتراضي في الكود. كل حساب جديد بياخد PIN عشوائي يظهر للمدير مرة واحدة.
export const randomPin = () => String(Math.floor(10000000 + Math.random() * 90000000));
export const randomPassword = (n = 10) => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const a = new Uint32Array(n);
  try { (globalThis.crypto || {}).getRandomValues ? globalThis.crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.floor(Math.random() * 1e9); }); }
  catch (e) { a.forEach((_, i) => { a[i] = Math.floor(Math.random() * 1e9); }); }
  let out = ""; for (let i = 0; i < n; i++) out += chars[a[i] % chars.length];
  return out;
};
const normName = (v) => String(v == null ? "" : v).trim().toLowerCase();
const readAll = async (c) => (await getDocs(collection(db, c))).docs.map((d) => ({ id: d.id, ...d.data() }));

// هل الكود ده له حساب شغّال؟ (users doc + profile بيرجّع لنفس السجل)
export function loginStateOf(code, users, profiles) {
  const c = normCode(code);
  const u = (users || []).find((x) => normCode(x.code) === c) || null;
  if (!u) return { user: null, working: false, why: "no user record" };
  const uid = String(u.authUid || "");
  const prof = uid ? (profiles || []).find((p) => p.id === uid) : null;
  const role = prof ? String(prof.role || "").trim().toLowerCase() : "";
  const rid = prof ? String(prof.repId || "") : "";
  const working = !!(uid && role === "rep" && (rid === u.id || rid === uid));
  return { user: u, working, why: working ? "ok" : uid ? "no role profile" : "no auth account" };
}

// تجهيز حساب كود واحد. لو فيه users doc قديم بنستخدمه (مش بنعمل سجل تاني) وبنسجّل عليه الحساب الجديد.
export async function prepareRepLogin(o) {
  const code = normCode(o && o.code);
  if (!code) throw new Error("This employee record has no rep code.");
  const pin = String((o && o.pin) || randomPin());
  if (!pinOk(pin)) throw new Error(`The PIN must be exactly ${PIN_LENGTH} digits.`);
  const users = (o && o.users) || (await readAll("users"));
  const profiles = (o && o.profiles) || (await readAll("profiles"));
  const st = loginStateOf(code, users, profiles);
  if (st.working) return { status: "skipped", code, repId: st.user.id, uid: String(st.user.authUid || ""), email: "" };

  let email = "", uid = "";
  for (const em of [repEmail(code), ...[2, 3, 4, 5, 6].map((i) => repEmail(code, String(i)))]) {
    try { uid = await createAuthUser(em, pin); email = em; break; }
    catch (e) { if (!String(e.code || "").includes("email-already-in-use")) throw e; }
  }
  if (!uid) throw new Error("Every login address for this code is already taken. Use another code or delete the old account in Firebase.");

  const old = st.user;
  const repId = old ? old.id : uid;
  const empName = String((o && o.name) || "").trim();
  const empArea = String((o && o.area) || "").trim();
  const b = writeBatch(db);
  b.set(doc(db, "profiles", uid), { role: "rep", repId });
  if (old && old.authUid && old.authUid !== uid) b.delete(doc(db, "profiles", old.authUid));
  const base = {
    code: code.toUpperCase(), status: "active", authUid: uid,
    ...(o && o.employeeId ? { employeeId: String(o.employeeId) } : {}),
    ...(o && o.managerId ? { managerId: String(o.managerId) } : {}),
    updatedAt: serverTimestamp()
  };
  if (old) {
    // سجل موجود: بنحافظ على الاسم والمنطقة اللي فيه، وبنكمّل الناقص من سجل الموظف
    if (!String(old.name || "").trim() && empName) base.name = empName;
    if (!String(old.area || "").trim() && empArea) base.area = empArea;
    b.set(doc(db, "users", old.id), base, { merge: true });
  } else {
    b.set(doc(db, "users", uid), { ...base, name: empName || code.toUpperCase(), area: empArea, createdAt: serverTimestamp() });
  }
  b.set(doc(db, "loginIndex", code), { email, repId, uid });
  await b.commit();
  log("prepare_login", { repId, code });
  return { status: "prepared", code, uid, email, repId, pin };
}

// تجهيز كل الحسابات مرة واحدة: كل موظف عنده كود ومفيش له حساب شغّال.
// فشل واحد ما بيوقفش الباقي، وفي الآخر ملخّص: اتعمل / اتخطّى / فشل (بالكود والسبب).
export async function prepareAllLogins(o = {}) {
  const fixedPin = o.pin ? String(o.pin) : "";
  if (fixedPin && !pinOk(fixedPin)) throw new Error(`The PIN must be exactly ${PIN_LENGTH} digits.`);
  const [users, profiles, emps] = await Promise.all([readAll("users"), readAll("profiles"), readAll("employees")]);
  // اسم المدير في سجل الموظف → uid المدير (من profiles + users) عشان managerId يتحفظ صح
  const mgrByName = new Map();
  profiles.forEach((p) => {
    const role = String(p.role || "").trim().toLowerCase();
    if (role !== "manager" && role !== "supervisor") return;
    const rid = String(p.repId || p.id);
    const u = users.find((x) => x.id === rid) || users.find((x) => x.id === p.id);
    const nm = normName((u && u.name) || p.name);
    if (nm && !mgrByName.has(nm)) mgrByName.set(nm, p.id);
  });
  const out = { prepared: [], skipped: [], failed: [], total: 0 };
  const list = emps.filter((e) => normCode(e.code));
  out.total = list.length;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const code = normCode(e.code);
    if (o.onProgress) { try { o.onProgress({ ...out, index: i + 1, code }); } catch (err) {} }
    if (loginStateOf(code, users, profiles).working) { out.skipped.push({ code, name: e.name }); continue; }
    try {
      const pin = fixedPin || randomPin();
      const r = await prepareRepLogin({ code, name: e.name, area: e.area, employeeId: e.id, managerId: mgrByName.get(normName(e.manager)) || "", pin, users, profiles });
      out.prepared.push({ code, name: e.name, email: r.email, uid: r.uid, repId: r.repId, pin: r.pin || pin });
      // بنحدّث الذاكرة المحلية عشان نفس الكود ما يتكررش في نفس التشغيل
      const ex = users.find((x) => x.id === r.repId);
      if (ex) { ex.authUid = r.uid; ex.code = code.toUpperCase(); ex.status = "active"; }
      else users.push({ id: r.repId, code: code.toUpperCase(), name: e.name, area: e.area || "", authUid: r.uid, status: "active", employeeId: e.id });
      profiles.push({ id: r.uid, role: "rep", repId: r.repId });
    } catch (err) {
      out.failed.push({ code, name: e.name, reason: String((err && (err.message || err.code)) || err) });
    }
  }
  if (o.onProgress) { try { o.onProgress({ ...out, index: list.length, code: "" }); } catch (err) {} }
  log("prepare_all_logins", { prepared: out.prepared.length, skipped: out.skipped.length, failed: out.failed.length });
  return out;
}

// ترحيل فهرس الدخول: الحساب اللي بريده = الكود@الدومين مش محتاج مستند فهرسة (التطبيق بيحسبه بنفسه)،
// فبنمسحه. أي مستند لبريده مختلف (حساب أُعيد تعيين رقمه السري) بنعلّمه legacy فيفضل شغال.
export async function migrateLoginIndex(onStep = () => {}) {
  const out = { removed: 0, kept: 0, skipped: 0, errors: 0 };
  const reps = [...state.reps.values()].filter(r => r.code);
  for (let i = 0; i < reps.length; i++) {
    const r = reps[i];
    onStep(`(${i + 1}/${reps.length}) ${r.code}`);
    try {
      const ref = doc(db, "loginIndex", r.code);
      const s = await getDoc(ref);
      if (!s.exists()) { out.skipped++; continue; }
      const email = S(s.data().email);
      if (email === repEmail(r.code)) { await deleteDoc(ref); out.removed++; }
      else { await setDoc(ref, { legacy: true }, { merge: true }); out.kept++; }
    } catch (e) { out.errors++; }
  }
  return out;
}

// v2.70 (أمني): ربط فهرس الدخول بحساب Firebase نفسه (uid).
// لازم يتشغّل قبل نشر القواعد الجديدة: بعد النشر، المندوب يقدر يقرأ سطر الفهرس بتاعه فقط،
// والقواعد بتسمح له يربط نفسه بالمندوب اللي الـuid بتاعه مكتوب في السطر.
export async function linkLoginIndexUids(onStep = () => {}) {
  const out = { linked: 0, created: 0, skipped: 0, errors: 0 };
  const [users, profiles, idx] = await Promise.all([readAll("users"), readAll("profiles"), readAll("loginIndex")]);
  const byCode = new Map(idx.map((d) => [normCode(d.id), d]));
  const reps = users.filter((u) => normCode(u.code));
  for (let i = 0; i < reps.length; i++) {
    const u = reps[i], code = normCode(u.code), uid = String(u.authUid || u.id || "");
    onStep(`(${i + 1}/${reps.length}) ${code}`);
    if (!uid) { out.skipped++; continue; }
    try {
      const ref = doc(db, "loginIndex", code), had = byCode.get(code);
      if (had) { await setDoc(ref, { uid, repId: u.id, email: S(had.email) || repEmail(code) }, { merge: true }); out.linked++; }
      else if (!profiles.some((p) => p.id === uid && String(p.role || "").trim().toLowerCase() === "rep")) {
        // حساب قديم محتاج فهرس عشان يقدر يربط نفسه: ننشئه ومكتوب فيه الـuid
        await setDoc(ref, { uid, repId: u.id, email: repEmail(code), legacy: true }, { merge: true }); out.created++;
      } else out.skipped++;
    } catch (e) { out.errors++; }
  }
  log("link_login_index", { linked: out.linked, created: out.created, skipped: out.skipped, errors: out.errors });
  return out;
}

/* ---------- المشرفون (حسابات مديري الفرق) ---------- */
// كل مشرف حساب دخول مستقل دوره supervisor، ويرى فقط مناديبه وسجلاتهم (managerId)
async function fetchManagerProfiles() {
  const s = await getDocsFromServer(collection(db, "profiles"));
  return s.docs.map(d => ({ ...d.data(), uid: d.id }));
}
export async function listSupervisors() {
  return currentManagerProfiles(await fetchManagerProfiles()).filter(p => String(p.role).trim().toLowerCase() === "supervisor");
}
const directoryRevision = () => doc(db, "settings", "managerDirectoryRevision");
let pendingDirectorySync = null, directoryRescan = false;
const roleKey = p => String(p?.role || "").trim().toLowerCase();
async function directoryView(rev) {
  const before = (await getDocFromServer(rev)).data()?.revision || "";
  const [profiles, present] = await Promise.all([fetchManagerProfiles(), getDocsFromServer(collection(db, MANAGER_DIRECTORY))]);
  return { before, profiles, present };
}
async function directoryDiff(profiles, present) {
  const wanted = (await Promise.all(currentManagerProfiles(profiles).map(directoryRecord))).filter(Boolean);
  const byId = new Map(present.docs.map(d => [d.id, d.data()]));
  const expected = new Set(wanted.map(r => r.id));
  const changes = wanted.filter(r => { const old = byId.get(r.id); return !old || Object.keys(old).length !== 5 || Object.keys(r).some(k => r[k] !== old[k]); }).map(r => ({ id:r.id, record:r }));
  for (const id of byId.keys()) if (!expected.has(id)) changes.push({ id });
  if (changes.length > 450) throw new Error("Too many directory changes for one transaction.");
  return changes;
}
function applyDirectoryDiff(tx, changes) {
  for (const change of changes) {
    const ref = doc(db, MANAGER_DIRECTORY, change.id);
    if (change.record) tx.set(ref, change.record); else tx.delete(ref);
  }
}
function reconcileManagerDirectory() {
  if (pendingDirectorySync) { directoryRescan = true; return pendingDirectorySync; }
  const session = state.uid;
  const stillManager = () => session && state.uid === session && state.me?.role === "manager";
  pendingDirectorySync = (async () => {
    do {
      directoryRescan = false;
      if (!stillManager()) { if (state.uid && state.uid !== session && state.me?.role === "manager") setTimeout(() => reconcileManagerDirectory().catch(e => console.warn("manager directory", e)), 0); return; }
      const rev = directoryRevision(), { before, profiles, present } = await directoryView(rev);
      const changes = await directoryDiff(profiles, present);
      if (!changes.length || !stillManager()) continue;
      const committed = await runTransaction(db, async tx => {
        const current = (await tx.get(rev)).data()?.revision || "";
        if (current !== before || !stillManager()) return false;
        applyDirectoryDiff(tx, changes); tx.set(rev, { revision: crypto.randomUUID() });
        return true;
      });
      if (!committed && stillManager()) directoryRescan = true;
    } while (directoryRescan);
  })().finally(() => { pendingDirectorySync = null; });
  return pendingDirectorySync;
}
async function writeSupervisor(uid, mode, values = {}) {
  const session = state.uid;
  const stillManager = () => session && state.uid === session && state.me?.role === "manager";
  const source = doc(db, "profiles", uid), rev = directoryRevision();
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!stillManager()) throw new Error("Only the general manager can manage supervisor accounts.");
    const { before, profiles, present } = await directoryView(rev);
    const old = profiles.find(p => p.uid === uid);
    if (mode === "create" ? old : roleKey(old) !== "supervisor") throw new Error("This supervisor account is no longer available or already exists.");
    const others = profiles.filter(p => p.uid !== uid);
    if (mode !== "delete") others.push({ ...old, ...values, uid, updatedAt: Date.now() });
    const changes = await directoryDiff(others, present);
    const done = await runTransaction(db, async tx => {
      const [p, r] = await Promise.all([tx.get(source), tx.get(rev)]);
      if ((r.data()?.revision || "") !== before || !stillManager()) return false;
      if (mode === "create" ? p.exists() : !p.exists() || roleKey(p.data()) !== "supervisor") return false;
      if (mode === "delete") tx.delete(source);
      else if (mode === "create") tx.set(source, { ...values, createdAt: serverTimestamp() });
      else tx.update(source, { ...values, updatedAt: serverTimestamp() });
      applyDirectoryDiff(tx, changes); tx.set(rev, { revision: crypto.randomUUID() });
      return true;
    });
    if (done) return;
  }
  throw new Error("Another manager changed the directory. Try again.");
}
export async function createSupervisor({ name, email, password }) {
  const nm = (name || "").trim(), em = (email || "").trim();
  if (!nm || nm.length > 120) throw new Error("Manager name required");
  if (!em) throw new Error("Email required");
  if (!password || password.length < 6) throw new Error("Password, at least 6 characters");
  const uid = await createAuthUser(em, password);
  await writeSupervisor(uid, "create", { role: "supervisor", name: nm, email: em, status: "active" });
  log("create_supervisor", { uid });
  return uid;
}
export async function renameSupervisor(uid, name) {
  const nm = (name || "").trim();
  if (!nm || nm.length > 120) throw new Error("Manager name required");
  await writeSupervisor(uid, "rename", { name: nm });
  log("rename_supervisor", { uid });
}
export async function deleteSupervisor(uid) {
  if ([...state.reps.values()].some(r => r.managerId === uid)) throw new Error("This manager still has reps. Move them to another manager first from the Team button.");
  await writeSupervisor(uid, "delete");
  log("delete_supervisor", { uid });
}
// تعيين فريق المشرف: يحدّث managerId على المندوب وكل سجلاته (أطباء/خطط/زيارات/إشعارات)
export async function assignTeam(uid, repIds) {
  const next = new Set(repIds);
  const cur = new Set([...state.reps.values()].filter(r => r.managerId === uid).map(r => r.id));
  for (const id of [...next].filter(id => !cur.has(id))) await setRepManager(id, uid);
  for (const id of [...cur].filter(id => !next.has(id))) await setRepManager(id, "");
  log("assign_team", { uid, count: next.size });
}
async function setRepManager(repId, mid) {
  await updateDoc(doc(db, "users", repId), { managerId: mid });
  for (const col of ["doctors", "plans", "visits", "notifs"]) {
    const sn = await getDocs(query(collection(db, col), where("repId", "==", repId)));
    for (const part of chunk(sn.docs, 400)) { const b = writeBatch(db); part.forEach(d => b.update(doc(db, col, d.id), { managerId: mid })); await b.commit(); }
  }
}

/* ---------- الأطباء ---------- */
export async function saveDoctor(f, existingId) {
  const name = stripDr(f.name), area = f.area.trim();
  if (!name || !area) throw new Error("Doctor name and area are required");
  const key = doctorId(name, area);
  if ([...state.doctors.values()].some(d => d.id !== existingId && (d.key || d.id) === key)) throw new Error("Doctor already exists in this area");
  const rep = f.repId ? state.reps.get(f.repId) : null;
  const base = { name, area, key, specialty: f.specialty.trim(), address: f.address.trim(), phone: f.phone.trim(), repId: f.repId || null, repName: rep?.name || "", managerId: rep?.managerId || (state.me?.role === "supervisor" ? state.uid : "") };
  if (existingId) { await fast(updateDoc(doc(db, "doctors", existingId), base)); log("edit_doctor", { doctorId: existingId }); return existingId; }
  await fast(setDoc(doc(db, "doctors", key), { ...base, source: "Manager", refLocation: null, createdAt: serverTimestamp() }));
  log("add_doctor", { doctorId: key }); return key;
}
async function refsWhere(col, field, val) {
  const sn = await getDocs(query(collection(db, col), where(field, "==", val)));
  return sn.docs.map(d => d.ref || doc(db, col, d.id));
}
async function commitDeletes(refs) {
  for (const part of chunk(refs, 400)) { const b = writeBatch(db); part.forEach(r => b.delete(r)); await b.commit(); }
}
const hasItems = days => Object.values(days || {}).some(a => Array.isArray(a) && a.length);
// الحذف فوري على الشاشة: نمسح المستند الأساسي أولًا (يتحدّث العرض في نفس اللحظة)، وباقي السجلات تُمسح في الخلفية
const bg = (p, what) => p.catch(e => console.warn("cleanup " + what, e));
export async function deleteDoctor(id) {
  const d = state.doctors.get(id);
  await fast(deleteDoc(doc(db, "doctors", id)), 1500);
  bg((async () => {
    const visits = await refsWhere("visits", "doctorId", id);
    let plans = [];
    if (d && d.repId) { const sn = await getDocs(query(collection(db, "plans"), where("repId", "==", d.repId))); plans = sn.docs.map(x => ({ id: x.id, ...x.data() })); }
    else plans = [...state.plans.values()];
    const dels = [...visits], ups = [];
    plans.forEach(p => {
      const days = {}; let hit = false;
      Object.entries(p.days || {}).forEach(([k, arr]) => { if (!Array.isArray(arr)) return; const keep = arr.filter(x => x && x.doctorId !== id); if (keep.length !== arr.length) hit = true; days[k] = keep; });
      if (!hit) return;
      if (hasItems(days)) ups.push([doc(db, "plans", p.id), days]); else dels.push(doc(db, "plans", p.id));
    });
    await commitDeletes(dels);
    for (const [r, days] of ups) await updateDoc(r, { days });
  })(), "doctor");
}
export async function resetRefLocation(id) { await updateDoc(doc(db, "doctors", id), { refLocation: null, refSetAt: null, refVisitId: null }); log("reset_ref", { doctorId: id }); }
// مطابقة اسم المندوب: نتجاهل التشكيل والهمزات والمسافات وحالة الحروف
export const repNameKey = v => String(v || "").replace(/[\u064B-\u0652]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();
export function findRepByName(v) {
  const k = repNameKey(v);
  if (!k) return null;
  const list = [...state.reps.values()];
  return list.find(r => repNameKey(r.name) === k) || list.find(r => normCode(r.code) === normCode(v)) || null;
}
export async function importDoctors(items, defaultRepId, onProgress = () => {}) {
  const ok = items.filter(i => i.state === "ok");
  let n = 0;
  for (const part of chunk(ok, 400)) {
    const b = writeBatch(db);
    part.forEach(i => {
      const rep = (i.repName ? findRepByName(i.repName) : null) || (defaultRepId ? state.reps.get(defaultRepId) : null);
      b.set(doc(db, "doctors", i.id), {
        name: i.name, area: i.area, key: i.id, specialty: i.specialty, address: i.address, phone: i.phone,
        repId: rep?.id || null, repName: rep?.name || "", managerId: rep?.managerId || "", source: "Import Excel",
        refLocation: null, createdAt: serverTimestamp()
      });
    });
    await b.commit(); n += part.length; onProgress(n, ok.length);
  }
  log("import_doctors", { count: n }); return n;
}

/* ---------- مراجع سجل الطبيب: زيارات وخطط ---------- */
export function doctorRefs(id) {
  const visits = (state.visits || []).filter((v) => v.doctorId === id).length;
  let plans = 0;
  (state.plans ? [...state.plans.values()] : []).forEach((p) => Object.values(p.days || {}).forEach((a) => (a || []).forEach((it) => { if (it && it.doctorId === id) plans += 1; })));
  return { visits, plans, total: visits + plans, ready: !!(state.ready.visits && state.ready.plans) };
}
// نفس الفحص لكن من السيرفر لحظة العملية — أي فشل في الفحص = العملية بتترفض
export async function freshDoctorRefs(id) {
  const vs = await getDocs(query(collection(db, "visits"), where("doctorId", "==", id)));
  let lastVisit = "";
  vs.docs.forEach((d) => { const k = S(d.data().dayKey) || ""; if (k > lastVisit) lastVisit = k; });
  const ps = await getDocs(collection(db, "plans"));
  let plans = 0; const weeks = [];
  ps.docs.forEach((d) => {
    const days = d.data().days || {}; let hit = false;
    Object.values(days).forEach((a) => (a || []).forEach((it) => { if (it && it.doctorId === id) { plans += 1; hit = true; } }));
    if (hit) weeks.push(S(d.data().weekStart) || d.id);
  });
  return { visits: vs.size, plans, total: vs.size + plans, lastVisit, weeks };
}
// حذف مجموعة في دفعة واحدة: فحص الارتباط من البيانات الحالية (بدون طلبات لكل سجل)،
// وبعدها حذف على دفعات 400 بالتوازي — الصفوف بتختفي مرة واحدة.
export async function bulkDeleteDoctors(ids) {
  const list = [...new Set(ids)];
  const visitRef = new Set((state.visits || []).map((v) => v.doctorId));
  const planRef = new Set();
  state.plans.forEach((p) => planItems(p).forEach((it) => { if (it && it.doctorId) planRef.add(it.doctorId); }));
  const free = []; const skipped = []; const why = { visits: 0, plans: 0, other: 0 };
  const suspect = [];
  list.forEach((id) => { if (visitRef.has(id) || planRef.has(id)) suspect.push(id); else free.push(id); });
  // اللي البيانات المحلية شايفاه مربوط: نتأكد من السيرفر قبل ما نرفض حذفه
  if (suspect.length) {
    const checked = await Promise.all(suspect.map((id) => freshDoctorRefs(id).then((r) => ({ id, r })).catch(() => ({ id, r: null }))));
    checked.forEach(({ id, r }) => {
      if (!r) { skipped.push({ id, why: "error" }); why.other += 1; return; }
      if (r.visits) { skipped.push({ id, why: "visits", n: r.visits, last: r.lastVisit }); why.visits += 1; return; }
      if (r.plans) { skipped.push({ id, why: "plans", n: r.plans, week: (r.weeks || [])[0] || "" }); why.plans += 1; return; }
      free.push(id);   // مفيش ارتباط حقيقي: يتحذف عادي
    });
  }
  const parts = chunk(free, 400);
  const results = await Promise.all(parts.map(async (part) => {
    try { const b = writeBatch(db); part.forEach((id) => b.delete(doc(db, "doctors", id))); await b.commit(); return { part, ok: true }; }
    catch (e) { return { part, ok: false, why: e }; }
  }));
  let done = 0; let firstErr = null;
  results.forEach((r) => { if (r.ok) done += r.part.length; else { firstErr = firstErr || r.why; r.part.forEach((id) => { skipped.push({ id, why: "error", err: (r.why && (r.why.code || r.why.message)) || String(r.why) }); why.other += 1; }); } });
  log("bulk_delete_doctors", { asked: list.length, done, skipped: skipped.length });
  return { done, skipped, why, firstErr };
}
// حذف السجل نفسه فقط: ممنوع لو مرتبط بزيارات أو خطط، وممنوع لو الفحص نفسه فشل
export async function deleteDoctorOnly(id) {
  const r = await freshDoctorRefs(id);
  if (r.total) throw new Error(`Cannot delete: this record is linked to ${r.visits} visit(s) and ${r.plans} plan entr${r.plans === 1 ? "y" : "ies"}. Remove those first.`);
  await fast(deleteDoc(doc(db, "doctors", id)));
  log("delete_doctor_only", { doctorId: id });
}

/* ---------- Customers: نفس مجموعة doctors بزيادة حقول النوع/المحافظة/البرِك/التكرار ---------- */
const custFields = (f) => {
  const out = {
    type: String(f.type || "").trim(), governorate: String(f.governorate || "").trim(),
    brick: String(f.brick || "").trim(), frequency: String(f.frequency || "").trim()
  };
  if (Array.isArray(f.specialties)) { out.specialties = f.specialties.filter(Boolean); out.specialty = out.specialties.join(" · "); }
  if (f.employeeId !== undefined) {
    out.employeeId = f.employeeId || ""; out.employeeName = f.employeeName || ""; out.employeeCode = f.employeeCode || "";
  }
  return out;
};
export async function saveCustomer(f, existingId) {
  const name = stripDr(f.name), area = String(f.area || "").trim();
  if (!name || !area) throw new Error("Name and Area are required");
  const key = doctorId(name, area);
  if ([...state.doctors.values()].some(d => d.id !== existingId && (d.key || d.id) === key)) throw new Error("A record with the same name already exists in this area");
  // الشاشة دي بتعدّل حقول الورقة بس. الهاتف والمندوب وتبعية المشرف مش بنلمسهم لو مش موجودين في النموذج
  const patch = {
    name, area, key, specialty: String(f.specialty || "").trim(), address: String(f.address || "").trim(), ...custFields(f)
  };
  const rep = f.repId ? state.reps.get(f.repId) : null;
  if (f.repId !== undefined) { patch.repId = f.repId || null; patch.repName = rep?.name || ""; patch.repCode = rep?.code || ""; }
  if (rep?.managerId) patch.managerId = rep.managerId;
  if (existingId) {
    // الاسم والمنطقة هما مفتاح السجل — تغييرهم بيكسر ربط الزيارات والخطط
    const cur = state.doctors.get(existingId);
    const sameName = cur ? stripDr(cur.name || "") === name : false;
    const sameArea = cur ? String(cur.area || "").trim() === area : false;
    if (cur && (!sameName || !sameArea)) {
      const r = await freshDoctorRefs(existingId);
      if (r.total) throw new Error(`Cannot change the name or area: this record is linked to ${r.visits} visit(s) and ${r.plans} plan entr${r.plans === 1 ? "y" : "ies"}.`);
    }
    // تعديل حقل تاني ما بيغيّرش شكل الاسم أو المنطقة المحفوظين
    if (cur && sameName) patch.name = cur.name;
    if (cur && sameArea) patch.area = cur.area;
    await fast(updateDoc(doc(db, "doctors", existingId), patch)); log("edit_customer", { doctorId: existingId }); return existingId;
  }
  await fast(setDoc(doc(db, "doctors", key), {
    ...patch, phone: String(f.phone || "").trim(), repId: patch.repId || null, repName: patch.repName || "",
    managerId: patch.managerId || (state.me?.role === "supervisor" ? state.uid : ""),
    source: "Customers", refLocation: null, createdAt: serverTimestamp()
  }));
  log("add_customer", { doctorId: key }); return key;
}
export async function importCustomers(items, defaultRepId, onProgress = () => {}, emp = null) {
  const ok = items.filter(i => i.state === "ok");
  // سجل الموظف (employees) مش حساب الدخول (users) — بنوصل الاتنين بالكود
  // حساب الدخول المطابق للموظف: لازم يطابق الكود *والاسم* — الكود لوحده ممكن يكون مكرر على حساب قديم
  const empRep = emp ? ([...state.reps.values()].find((r) => normCode(r.code) === normCode(emp.code) && repNameKey(r.name) === repNameKey(emp.name)) || null) : null;
  let n = 0;
  for (const part of chunk(ok, 400)) {
    const b = writeBatch(db);
    part.forEach(i => {
      const rep = (i.repName ? findRepByName(i.repName) : null) || (defaultRepId ? state.reps.get(defaultRepId) : null) || empRep;
      const repNameFinal = emp ? (emp.name || "") : (rep?.name || "");
      b.set(doc(db, "doctors", i.id), {
        name: i.name, area: i.area, key: i.id, specialty: i.specialty || "", specialties: String(i.specialty || "").split(" · ").filter(Boolean),
        address: i.address || "", phone: i.phone || "",
        type: i.type || "", governorate: i.governorate || "", brick: i.brick || "", frequency: i.frequency || "",
        employeeId: emp ? emp.id : "", employeeName: emp ? emp.name : "", employeeCode: emp ? emp.code : "",
        repId: rep?.id || null, repName: repNameFinal, repCode: emp ? String(emp.code || "").toUpperCase() : String(rep?.code || "").toUpperCase(),
        managerId: rep?.managerId || (state.me?.role === "supervisor" ? state.uid : ""),
        source: "Excel import", refLocation: null, createdAt: serverTimestamp()
      });
    });
    await b.commit(); n += part.length; onProgress(n, ok.length);
  }
  log("import_customers", { count: n }); return n;
}

/* ---------- إشعارات الهاتف (Web Push) ---------- */
// رمز الجهاز يُحفظ في devices، وصندوق الإرسال outbox يقرأه العامل على Cloudflare بمفتاح الخدمة
const tokenKey = tk => {
  let h = 0; const s = String(tk || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return `${state.uid}_${h.toString(36)}`;
};
export async function saveDeviceToken(token) {
  if (!token || !state.uid) return;
  await setDoc(doc(db, "devices", tokenKey(token)), {
    uid: state.uid, token, role: state.me?.role || "", repId: state.me?.role === "rep" ? (state.me?.repId || state.uid) : "",
    ua: String(navigator.userAgent || "").slice(0, 180), updatedAt: serverTimestamp()
  }, { merge: true });
}
async function pushOut(repId, title, body, kind = "note", link = "") {
  if (!repId || !body) return;
  await setDoc(doc(collection(db, "outbox")), {
    toRepId: repId, title, body: String(body).slice(0, 400), kind, link,
    status: "pending", createdBy: state.uid, createdAt: serverTimestamp()
  });
}

/* ---------- الخطط ---------- */
export async function notifyRep(repId, text, kind = "note", target = null) {
  await setDoc(doc(collection(db, "notifs")), { repId, managerId: state.me?.role === "supervisor" ? state.uid : "", text, kind, read: false, serverTime: serverTimestamp(), ...(target ? { target } : {}) });
  await pushOut(repId, kind === "plan" ? "Weekly plan" : "Message from manager", text, kind);
}
// تنظيف إشعارات بقت بتشاور على حاجة اتحذفت (خطة أو زيارات) — بنمسحها من المصدر
export async function dropNotifsFor({ planId = "", visitIds = [] } = {}) {
  try {
    const snaps = [];
    if (planId) snaps.push(await getDocs(query(collection(db, "notifs"), where("target.planId", "==", planId))));
    for (const vid of visitIds.slice(0, 10)) {
      snaps.push(await getDocs(query(collection(db, "notifs"), where("target.visits", "array-contains", String(vid)))));
    }
    const seen = new Set();
    for (const snap of snaps) {
      for (const d of snap.docs) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        await deleteDoc(doc(db, "notifs", d.id)).catch(() => {});
      }
    }
  } catch (e) { /* الحذف الأساسي ميكملش يتوقف لو التنظيف فشل */ }
}

export async function approvePlan(id) {
  await guardAction();
  const p = state.plans.get(id);
  await updateDoc(doc(db, "plans", id), { status: "approved", approvedAt: serverTimestamp(), approvedBy: state.uid });
  log("approve_plan", { planId: id });
  if (p) await notifyRep(p.repId, `The manager approved your plan for week ${id.split("_")[1] || ""}. You can start it now.`, "plan", { planId: id });
}
// اعتماد جزء من الخطة: أيام كاملة و/أو زيارات محددة. الحالة الكلية بتتحسب أوتوماتيك.
export async function approvePlanSelection(id, { days = [], visits = [] } = {}) {
  await guardAction();
  const p = state.plans.get(id);
  if (!p) throw new Error("This plan is no longer available.");
  const daySet = new Set([...(p.approvedDays || []), ...days]);
  const visitSet = new Set([...(p.approvedVisitIds || []), ...visits]);
  const keys = Object.keys(p.days || {});
  let total = 0, approved = 0;
  for (const dk of keys) {
    const list = p.days[dk] || [];
    total += list.length;
    if (daySet.has(dk)) approved += list.length;
    else approved += list.filter(x => visitSet.has(`${dk}|${x.doctorId}`)).length;
  }
  if (!total) throw new Error("This plan has no visits to approve.");
  const all = approved >= total;
  await updateDoc(doc(db, "plans", id), {
    approvedDays: [...daySet],
    approvedVisitIds: [...visitSet],
    status: all ? "approved" : "submitted",
    partiallyApproved: !all && approved > 0,
    approvedCount: approved,
    approvedAt: serverTimestamp(),
    approvedBy: state.uid
  });
  log("approve_plan_parts", { planId: id, days: days.length, visits: visits.length, approved, total });
  if (p) await notifyRep(p.repId, all
    ? `The manager approved your whole plan for week ${id.split("_")[1] || ""}.`
    : `The manager approved ${approved} of ${total} visits in your plan for week ${id.split("_")[1] || ""}.`, "plan", { planId: id, days, visits });
  return { approved, total, all };
}

// رفض جزء من الخطة: اليوم أو زيارات معينة ترجع للمندوب للتعديل، والموافقات التانية بتفضل زي ما هي
export async function rejectPlanSelection(id, { days = [], visits = [] } = {}) {
  await guardAction();
  const p = state.plans.get(id);
  if (!p) throw new Error("This plan is no longer available.");
  const rejDays = new Set([...(p.rejectedDays || []), ...days]);
  const rejVisits = new Set([...(p.rejectedVisitIds || []), ...visits]);
  const apprDays = new Set((p.approvedDays || []).filter(d => !rejDays.has(d)));
  const apprVisits = new Set((p.approvedVisitIds || []).filter(k => !rejVisits.has(k)));
  let total = 0, approved = 0;
  for (const dk of Object.keys(p.days || {})) {
    const list = p.days[dk] || [];
    total += list.length;
    if (apprDays.has(dk)) approved += list.length;
    else approved += list.filter(x => apprVisits.has(`${dk}|${x.doctorId}`)).length;
  }
  await updateDoc(doc(db, "plans", id), {
    rejectedDays: [...rejDays], rejectedVisitIds: [...rejVisits],
    approvedDays: [...apprDays], approvedVisitIds: [...apprVisits],
    status: "draft", partiallyApproved: approved > 0, approvedCount: approved,
    reopenedAt: serverTimestamp(), reopenedBy: state.uid
  });
  log("reject_plan_parts", { planId: id, days: days.length, visits: visits.length });
  const NAMES = { sat: "Saturday", sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday" };
  const what = days.length ? days.map(d => NAMES[d] || d).join(", ") : `${visits.length} visit${visits.length === 1 ? "" : "s"}`;
  if (p) await notifyRep(p.repId, `The manager returned ${what} in your plan for week ${id.split("_")[1] || ""} for editing. Fix it and resend.`, "plan", { planId: id, days, visits });
  return { approved, total };
}

export async function reopenPlan(id) {
  await guardAction();
  const p = state.plans.get(id);
  await updateDoc(doc(db, "plans", id), { status: "draft", approvedVisits: null, reopenedAt: serverTimestamp(), reopenedBy: state.uid });
  log("reopen_plan", { planId: id });
  if (p) await notifyRep(p.repId, "The manager reopened your plan for editing. Review and resend it.", "plan", { planId: id });
}
export async function deletePlan(id) {
  await fast(deleteDoc(doc(db, "plans", id)));
  await dropNotifsFor({ planId: id });
  log("delete_plan", { planId: id });
}

/* ---------- الزيارات ---------- */
// مراجعة زيارة مشكوك في موقعها: تأكيد الموقع أو اعتماد الزيارة (حقل review إضافي فقط)
export async function reviewVisit(id, status, note = "") {
  const st = ["confirmed", "approved", "rejected"].includes(status) ? status : "confirmed";
  await fast(updateDoc(doc(db, "visits", id), {
    review: { status: st, by: state.uid || "", byName: (state.me && state.me.name) || "", note: String(note || "").slice(0, 300), at: serverTimestamp() }
  }));
  log("review_visit", { visitId: id, status: st });
}

export async function deleteVisit(id) {
  await fast(deleteDoc(doc(db, "visits", id)));
  await dropNotifsFor({ visitIds: [id] });
  log("delete_visit", { visitId: id });
}

/* ---------- إشعارات المندوب ---------- */
export async function sendNote(repId, text) {
  const t = (text || "").trim();
  if (!t) throw new Error("Write the note text");
  await setDoc(doc(collection(db, "notifs")), { repId, managerId: state.me?.role === "supervisor" ? state.uid : "", text: t, kind: "note", read: false, serverTime: serverTimestamp() });
  await pushOut(repId, "Message from manager", t, "note");
  log("send_note", { repId });
}

/* ---------- الصلاحيات (شاشة الأدمن) ---------- */
export async function listPerms() {
  const s = await getDocs(collection(db, "perms"));
  return new Map(s.docs.map((d) => [d.id, d.data()]));
}
export async function savePerms(uid, data) {
  if (!uid) throw new Error("Select a user first");
  await setDoc(doc(db, "perms", uid), { ...data, updatedAt: serverTimestamp(), updatedBy: state.uid }, { merge: true });
  log("save_perms", { uid });
}
export async function clearPerms(uid) {
  if (!uid) throw new Error("Select a user first");
  await deleteDoc(doc(db, "perms", uid));
  log("clear_perms", { uid });
}

/* ---------- المنتجات ---------- */
export async function saveProduct(name, id) {
  const n = (name || "").trim();
  if (!n || n.length > 80) throw new Error("Product name required (up to 80 chars)");
  if (id) { await fast(updateDoc(doc(db, "products", id), { name: n, updatedAt: serverTimestamp() })); }
  else await fast(setDoc(doc(collection(db, "products")), { name: n, createdAt: serverTimestamp() }));
  log("save_product", { name: n });
}
export async function deleteProduct(id) { await fast(deleteDoc(doc(db, "products", id))); log("delete_product", { id }); }

/* ---------- حذف مندوب ---------- */
export async function deleteRep(rep) {
  // أولًا: حذف حساب المندوب نفسه فورًا (يخرج المندوب تلقائيًا ويختفي من الشاشة)
  const first = writeBatch(db);
  first.delete(doc(db, "users", rep.id));
  if (rep.code) first.delete(doc(db, "loginIndex", rep.code));
  await fast(first.commit(), 1500);
  // ثم باقي سجله في الخلفية
  bg((async () => {
    const [v, p, n, pf] = await Promise.all([refsWhere("visits", "repId", rep.id), refsWhere("plans", "repId", rep.id), refsWhere("notifs", "repId", rep.id), refsWhere("profiles", "repId", rep.id)]);
    const refs = [...v, ...p, ...n, ...pf]; if (rep.authUid) refs.push(doc(db, "profiles", rep.authUid));
    const seen = new Set(), all = refs.filter(r => { const k = r.path || (r.col + "/" + r.id); if (seen.has(k)) return false; seen.add(k); return true; });
    await commitDeletes(all);
  })(), "rep");
}
// حذف بيانات تجريبية (زيارات/خطط) بمعرّفاتها — دفعات 400، من غير أي لمس للأطباء أو الموظفين
export async function deleteTestDocs(visitIds = [], planIds = []) {
  const jobs = [];
  const batchDel = (col, ids) => {
    const b = writeBatch(db);
    ids.forEach((id) => b.delete(doc(db, col, id)));
    return b.commit();
  };
  for (let i = 0; i < visitIds.length; i += 400) jobs.push(batchDel("visits", visitIds.slice(i, i + 400)));
  for (let i = 0; i < planIds.length; i += 400) jobs.push(batchDel("plans", planIds.slice(i, i + 400)));
  await Promise.all(jobs);
  log("delete_test_docs", { visits: visitIds.length, plans: planIds.length });
  return { visits: visitIds.length, plans: planIds.length };
}
// قائمة الزيارات والخطط الأقدم من تاريخ معيّن (من السيرفر، مش من الذاكرة)
export async function testDocsBefore(dayKey) {
  const [vs, ps] = await Promise.all([
    getDocs(query(collection(db, "visits"), where("dayKey", "<", dayKey))),
    getDocs(query(collection(db, "plans"), where("weekStart", "<", dayKey)))
  ]);
  // فلتر إضافي محليًا بنفس الشرط (حماية من أي اختلاف في المقارنة)
  return {
    visits: vs.docs.map((d) => ({ id: d.id, dayKey: S(d.data().dayKey), doctorName: S(d.data().doctorName), repName: S(d.data().repName) }))
      .filter((v) => v.dayKey && v.dayKey < dayKey),
    plans: ps.docs.map((d) => ({ id: d.id, weekStart: S(d.data().weekStart), repName: S(d.data().repName), status: S(d.data().status) }))
      .filter((p) => p.weekStart && p.weekStart < dayKey)
  };
}
// حذف حساب دخول يتيم (مالوش سجل موظف): بعد التأكد إنه مش مربوط بأي دكتور أو زيارة أو خطة.
// بيحذف مستند users + profiles بس. حساب الدخول نفسه في Firebase Authentication بيتشال من الكونسول.
export async function removeOrphanRep(rep) {
  const prof = await getDoc(doc(db, "profiles", rep.authUid || rep.id)).catch(() => null);
  const role = prof && prof.exists() ? String(prof.data().role || "") : "";
  if (role === "manager" || role === "supervisor") throw new Error("This is a manager account, not a rep account");
  const [d, v, p] = await Promise.all([
    getDocs(query(collection(db, "doctors"), where("repId", "==", rep.id))),
    getDocs(query(collection(db, "visits"), where("repId", "==", rep.id))),
    getDocs(query(collection(db, "plans"), where("repId", "==", rep.id)))
  ]);
  const linked = d.size + v.size + p.size;
  if (linked) throw new Error(`Still linked: ${d.size} doctor(s), ${v.size} visit(s), ${p.size} plan(s)`);
  const b = writeBatch(db);
  b.delete(doc(db, "users", rep.id));
  if (rep.authUid && rep.authUid !== rep.id) b.delete(doc(db, "profiles", rep.authUid));
  b.delete(doc(db, "profiles", rep.id));
  await b.commit();
  log("remove_orphan_rep", { repId: rep.id, code: rep.code });
  return true;
}
// تنظيف البيانات اليتيمة: كل ما لا ينتمي لمندوب أو طبيب موجود الآن
export async function cleanupData(onStep = () => {}) {
  const ids = async col => new Set((await getDocs(collection(db, col))).docs.map(d => d.id));
  onStep("Reading reps and doctors...");
  const reps = await ids("users"), docs = await ids("doctors");
  const counts = { plans: 0, plansFixed: 0, visits: 0, notifs: 0, logs: 0 };
  onStep("Plans...");
  const dels = [], ups = [];
  (await getDocs(collection(db, "plans"))).docs.forEach(x => {
    const p = x.data();
    if (!reps.has(p.repId)) { dels.push(doc(db, "plans", x.id)); counts.plans++; return; }
    const days = {}; let hit = false;
    Object.entries(p.days && typeof p.days === "object" ? p.days : {}).forEach(([k, arr]) => { if (!Array.isArray(arr)) { hit = true; return; } const keep = arr.filter(i => i && docs.has(i.doctorId)); if (keep.length !== arr.length) hit = true; days[k] = keep; });
    if (!hit) return;
    if (hasItems(days)) { ups.push([doc(db, "plans", x.id), days]); counts.plansFixed++; } else { dels.push(doc(db, "plans", x.id)); counts.plans++; }
  });
  onStep("Visits...");
  (await getDocs(collection(db, "visits"))).docs.forEach(x => { const v = x.data(); if (!reps.has(v.repId) || !docs.has(v.doctorId)) { dels.push(doc(db, "visits", x.id)); counts.visits++; } });
  onStep("Notifications and log...");
  (await getDocs(collection(db, "notifs"))).docs.forEach(x => { if (!reps.has(x.data().repId)) { dels.push(doc(db, "notifs", x.id)); counts.notifs++; } });
  (await getDocs(collection(db, "logs"))).docs.forEach(x => { dels.push(doc(db, "logs", x.id)); counts.logs++; });
  onStep("Cleaning...");
  await commitDeletes(dels);
  for (const [r, days] of ups) await updateDoc(r, { days });
  return counts;
}

export async function recentLogs(n = 60) {
  const { orderBy, limit } = await import("./shared-fb.js");
  const s = await getDocs(query(collection(db, "logs"), orderBy("serverTime", "desc"), limit(n)));
  return s.docs.map(d => ({ id: d.id, ...d.data() }));
}

// هوية الشركة
export async function initBranding() { try { state.branding = await loadBranding(); } catch (e) {} }
// قائمة أسماء المديرين التي يختار منها المندوب في الزيارة المزدوجة
export async function updateBranding(data) { state.branding = await writeBranding(data); log("save_branding", { name: state.branding.name }); return state.branding; }
