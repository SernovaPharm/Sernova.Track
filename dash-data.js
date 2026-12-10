import { app, auth, db, firebaseConfig } from "./shared-firebase-config.js";
import { loadBranding, writeBranding } from "./shared-branding.js";
import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where, onSnapshot, writeBatch, serverTimestamp,
  signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, getAuth, initializeApp, deleteApp
} from "./shared-fb.js";
import { drName, stripDr, drDays, normCode, repEmail, doctorId, dayKeyOf, addDays, chunk, planItems, S, validDayKey, serverDayKey } from "./shared-utils.js";
import { PIN_LENGTH } from "./shared-constants.js";
import { guardAction } from "./shared-updater.js";
import { can as canPerm, areaOk as areaOkPerm, areaList as areaListPerm } from "./shared-perms.js";

export const state = { uid: null, me: null, perms: null, branding: { name: 'PharmaTrack', logo: '' }, reps: new Map(), doctors: new Map(), plans: new Map(), visits: [], products: new Map(), ready: {}, cacheFrom: null, unsubs: [], errors: {} };

// توحيد الوثائق القديمة/الناقصة حتى لا يكسر حقل مفقود العرض
const normRep = (id, x) => ({ id, ...x, name: S(x.name), code: S(x.code), area: S(x.area), phone: S(x.phone), email: S(x.email), status: S(x.status) });
const normDoc = (id, x) => ({ id, ...x, name: drName(S(x.name)), area: S(x.area), specialty: S(x.specialty), phone: S(x.phone), address: S(x.address), repId: S(x.repId) });
const normPlan = (id, x) => ({ id, ...x, repId: S(x.repId), repName: S(x.repName), weekStart: validDayKey(x.weekStart) ? x.weekStart : "", status: S(x.status), days: drDays(x.days) });
const normVisit = (id, x) => ({ id, ...x, repId: S(x.repId), repName: S(x.repName), doctorName: drName(S(x.doctorName)), doctorId: S(x.doctorId), area: S(x.area), dayKey: serverDayKey(x) || S(x.dayKey), deviceTime: S(x.deviceTime), planDate: S(x.planDate), locationStatus: S(x.locationStatus), kind: S(x.kind), notes: S(x.notes), visitType: S(x.visitType) || "single", withManager: S(x.withManager) });
const subs = new Set();
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
// كتابة سريعة: الواجهة تتحدّث فورًا من الذاكرة المحلية، والأخطاء الحقيقية (صلاحيات) ما زالت تظهر
const fast = (p, ms = 1200) => Promise.race([p, new Promise(r => setTimeout(() => r("queued"), ms))]);
const notify = () => subs.forEach(f => f());

export function errText(e) {
  const c = e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-email")) return "البريد أو كلمة المرور غير صحيحة";
  if (c.includes("too-many-requests")) return "محاولات كثيرة. انتظر قليلًا";
  if (c.includes("email-already-in-use")) return "هذا الكود مستخدم بالفعل في حساب دخول";
  if (c.includes("permission-denied")) return "لا تملك صلاحية (تحقق من نشر قواعد Firestore ومن ملف المدير profiles)";
  if (c.includes("network")) return "لا يوجد اتصال بالإنترنت";
  return e.message || "حدث خطأ غير متوقع";
}

/* ---------- الصلاحيات ---------- */
export const can = (g, k) => canPerm(state.perms, g, k);
export const areaAllowed = (a) => areaOkPerm(state.perms, a);
export const areasAllowed = () => areaListPerm(state.perms);

/* ---------- الدخول ---------- */
export const login = (email, pass) => signInWithEmailAndPassword(auth, email.trim(), pass);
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
          ? `الحساب ${email} مسجّل على الجهاز كحساب مندوب، ولوحة التحكم بتفتح بحساب المدير. ادخل ببريد المدير وكلمة المرور.`
          : p.exists()
            ? `الحساب ${email} دوره "${p.data().role ?? "فارغ"}" — دخول لوحة التحكم يحتاج حساب مدير.`
            : `الحساب ${email} مش مربوط بحساب مدير. ادخل بحساب المدير.`;
        await signOut(auth); stop();
        return onNone();
      }
      pendingNotice = ""; state.uid = u.uid; state.me = { email: u.email, name: p.data().name || (role === "supervisor" ? "المشرف" : "المدير"), role };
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
function stop() { state.unsubs.forEach(u => u()); state.unsubs = []; state.perms = null; state.ready = {}; state.errors = {}; state.reps = new Map(); state.doctors = new Map(); state.plans = new Map(); state.visits = []; state.products = new Map(); }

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
async function createAuthUser(email, pin) {
  const sec = initializeApp(firebaseConfig, "sec-" + Date.now());
  try {
    const a = getAuth(sec);
    const cred = await createUserWithEmailAndPassword(a, email, pin);
    await signOut(a);
    return cred.user.uid;
  } finally { deleteApp(sec).catch(() => {}); }
}
const pinOk = p => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(p);

export async function createRep(f) {
  const code = normCode(f.code), name = f.name.trim();
  if (!name || !code) throw new Error("الاسم والكود مطلوبان");
  if (!pinOk(f.pin)) throw new Error(`الرقم السري المبدئي يجب أن يكون ${PIN_LENGTH} أرقام`);
  // الكود مستخدم فقط لو فيه مندوب حالي بنفس الكود (فهرس قديم متبقي من مندوب محذوف لا يمنع)
  if ([...state.reps.values()].some(r => r.code === code)) throw new Error("كود المندوب مستخدم بالفعل");
  let email = repEmail(code), uid, legacy = false;
  try { uid = await createAuthUser(email, f.pin); }
  catch (e) {
    if (!String(e.code || "").includes("email-already-in-use")) throw e;
    email = repEmail(code, Date.now().toString(36)); // حساب دخول قديم لمندوب محذوف: ننشئ حسابًا جديدًا
    legacy = true;
    uid = await createAuthUser(email, f.pin);
  }
  const b = writeBatch(db);
  b.set(doc(db, "users", uid), { name, code, phone: f.phone.trim(), area: f.area.trim(), email: (f.email || "").trim(), status: "active", authUid: uid, createdAt: serverTimestamp() });
  b.set(doc(db, "profiles", uid), { role: "rep", repId: uid });
  // البريد العادي مشتق من الكود، فمفيش مستند فهرسة. الفهرسة بتبقى للحسابات اللي بريدها مختلف بس.
  if (legacy) b.set(doc(db, "loginIndex", code), { email, repId: uid, legacy: true });
  await b.commit(); log("create_rep", { repId: uid, code });
  return uid;
}
export async function updateRep(id, f) {
  await updateDoc(doc(db, "users", id), { name: f.name.trim(), phone: f.phone.trim(), area: f.area.trim(), email: (f.email || "").trim() });
  log("update_rep", { repId: id });
}
export async function setRepStatus(id, status) { await updateDoc(doc(db, "users", id), { status }); log("rep_status", { repId: id, status }); }
// إعادة تعيين PIN: حساب دخول جديد لنفس المندوب، ويُلغى الحساب القديم
export async function resetPin(rep, pin) {
  if (!pinOk(pin)) throw new Error(`الرقم السري يجب أن يكون ${PIN_LENGTH} أرقام`);
  const email = repEmail(rep.code, Date.now().toString(36));
  const uid = await createAuthUser(email, pin);
  const b = writeBatch(db);
  b.set(doc(db, "profiles", uid), { role: "rep", repId: rep.id });
  if (rep.authUid && rep.authUid !== uid) b.delete(doc(db, "profiles", rep.authUid));
  b.set(doc(db, "loginIndex", rep.code), { email, repId: rep.id, legacy: true });
  b.update(doc(db, "users", rep.id), { authUid: uid, pinResetAt: serverTimestamp() });
  await b.commit(); log("reset_pin", { repId: rep.id });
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

/* ---------- المشرفون (حسابات مديري الفرق) ---------- */
// كل مشرف حساب دخول مستقل دوره supervisor، ويرى فقط مناديبه وسجلاتهم (managerId)
export async function listSupervisors() {
  const s = await getDocs(query(collection(db, "profiles"), where("role", "==", "supervisor")));
  return s.docs.map(d => ({ uid: d.id, name: S(d.data().name), email: S(d.data().email) }));
}
// يضمن أن كل أسماء المشرفين موجودة في قائمة المديرين التي يختار منها المندوب (يضيف الناقص فقط)
export async function syncManagerNames(sups) {
  const names = await loadManagers(), miss = sups.map(s => (s.name || "").trim()).filter(n => n && n.length <= 120 && !names.includes(n));
  if (miss.length) await saveManagers([...names, ...miss]);
}
export async function createSupervisor({ name, email, password }) {
  const nm = (name || "").trim(), em = (email || "").trim();
  if (!nm || nm.length > 120) throw new Error("اسم المشرف مطلوب");
  if (!em) throw new Error("البريد الإلكتروني مطلوب");
  if (!password || password.length < 6) throw new Error("كلمة المرور 6 أحرف على الأقل");
  const uid = await createAuthUser(em, password);
  await setDoc(doc(db, "profiles", uid), { role: "supervisor", name: nm, email: em, createdAt: serverTimestamp() });
  // اسمه ينضم تلقائيًا لقائمة المديرين التي يختار منها المندوب في الزيارة المزدوجة
  try { const names = await loadManagers(); if (!names.includes(nm)) await saveManagers([...names, nm]); } catch (e) { console.warn("managers list", e); }
  log("create_supervisor", { uid });
  return uid;
}
export async function renameSupervisor(uid, name) {
  const nm = (name || "").trim();
  if (!nm || nm.length > 120) throw new Error("اسم المشرف مطلوب");
  await updateDoc(doc(db, "profiles", uid), { name: nm });
  try { const names = await loadManagers(); if (!names.includes(nm)) await saveManagers([...names, nm]); } catch (e) { console.warn("managers list", e); }
  log("rename_supervisor", { uid });
}
export async function deleteSupervisor(uid) {
  if ([...state.reps.values()].some(r => r.managerId === uid)) throw new Error("هذا المشرف له مناديب. انقلهم لمشرف آخر أولًا من زر الفريق.");
  await deleteDoc(doc(db, "profiles", uid));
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
  if (!name || !area) throw new Error("اسم الطبيب والمنطقة مطلوبان");
  const key = doctorId(name, area);
  if ([...state.doctors.values()].some(d => d.id !== existingId && (d.key || d.id) === key)) throw new Error("الطبيب موجود بالفعل في نفس المنطقة");
  const rep = f.repId ? state.reps.get(f.repId) : null;
  const base = { name, area, key, specialty: f.specialty.trim(), address: f.address.trim(), phone: f.phone.trim(), repId: f.repId || null, repName: rep?.name || "", managerId: rep?.managerId || (state.me?.role === "supervisor" ? state.uid : "") };
  if (existingId) { await fast(updateDoc(doc(db, "doctors", existingId), base)); log("edit_doctor", { doctorId: existingId }); return existingId; }
  await fast(setDoc(doc(db, "doctors", key), { ...base, source: "المدير", refLocation: null, createdAt: serverTimestamp() }));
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
        repId: rep?.id || null, repName: rep?.name || "", managerId: rep?.managerId || "", source: "استيراد Excel",
        refLocation: null, createdAt: serverTimestamp()
      });
    });
    await b.commit(); n += part.length; onProgress(n, ok.length);
  }
  log("import_doctors", { count: n }); return n;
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
  }).catch(() => {});
}

/* ---------- الخطط ---------- */
async function notifyRep(repId, text, kind = "note") {
  await setDoc(doc(collection(db, "notifs")), { repId, managerId: state.me?.role === "supervisor" ? state.uid : "", text, kind, read: false, serverTime: serverTimestamp() }).catch(() => {});
  await pushOut(repId, kind === "plan" ? "خطة أسبوعية" : "رسالة من المدير", text, kind);
}
export async function approvePlan(id) {
  await guardAction();
  const p = state.plans.get(id);
  await updateDoc(doc(db, "plans", id), { status: "approved", approvedAt: serverTimestamp(), approvedBy: state.uid });
  log("approve_plan", { planId: id });
  if (p) await notifyRep(p.repId, `اعتمد المدير خطتك لأسبوع ${id.split("_")[1] || ""}. يمكنك تنفيذها الآن.`, "plan");
}
export async function reopenPlan(id) {
  await guardAction();
  const p = state.plans.get(id);
  await updateDoc(doc(db, "plans", id), { status: "draft", reopenedAt: serverTimestamp(), reopenedBy: state.uid });
  log("reopen_plan", { planId: id });
  if (p) await notifyRep(p.repId, "أعاد المدير فتح خطتك للتعديل. راجعها وأعد إرسالها.", "plan");
}
export async function deletePlan(id) { await fast(deleteDoc(doc(db, "plans", id))); log("delete_plan", { planId: id }); }

/* ---------- الزيارات ---------- */
// مراجعة زيارة مشكوك في موقعها: تأكيد الموقع أو اعتماد الزيارة (حقل review إضافي فقط)
export async function reviewVisit(id, status, note = "") {
  const st = ["confirmed", "approved", "rejected"].includes(status) ? status : "confirmed";
  await fast(updateDoc(doc(db, "visits", id), {
    review: { status: st, by: state.uid || "", byName: (state.me && state.me.name) || "", note: String(note || "").slice(0, 300), at: serverTimestamp() }
  }));
  log("review_visit", { visitId: id, status: st });
}

export async function deleteVisit(id) { await fast(deleteDoc(doc(db, "visits", id))); log("delete_visit", { visitId: id }); }

/* ---------- إشعارات المندوب ---------- */
export async function sendNote(repId, text) {
  const t = (text || "").trim();
  if (!t) throw new Error("اكتب نص الملاحظة");
  await setDoc(doc(collection(db, "notifs")), { repId, managerId: state.me?.role === "supervisor" ? state.uid : "", text: t, kind: "note", read: false, serverTime: serverTimestamp() });
  await pushOut(repId, "رسالة من المدير", t, "note");
  log("send_note", { repId });
}

/* ---------- الصلاحيات (شاشة الأدمن) ---------- */
export async function listPerms() {
  const s = await getDocs(collection(db, "perms"));
  return new Map(s.docs.map((d) => [d.id, d.data()]));
}
export async function savePerms(uid, data) {
  if (!uid) throw new Error("اختر مستخدمًا أولًا");
  await setDoc(doc(db, "perms", uid), { ...data, updatedAt: serverTimestamp(), updatedBy: state.uid }, { merge: true });
  log("save_perms", { uid });
}
export async function clearPerms(uid) {
  if (!uid) throw new Error("اختر مستخدمًا أولًا");
  await deleteDoc(doc(db, "perms", uid));
  log("clear_perms", { uid });
}

/* ---------- المنتجات ---------- */
export async function saveProduct(name, id) {
  const n = (name || "").trim();
  if (!n || n.length > 80) throw new Error("اسم المنتج مطلوب (حتى 80 حرفًا)");
  if (id) { await fast(updateDoc(doc(db, "products", id), { name: n })); }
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
// تنظيف البيانات اليتيمة: كل ما لا ينتمي لمندوب أو طبيب موجود الآن
export async function cleanupData(onStep = () => {}) {
  const ids = async col => new Set((await getDocs(collection(db, col))).docs.map(d => d.id));
  onStep("قراءة المناديب والأطباء...");
  const reps = await ids("users"), docs = await ids("doctors");
  const counts = { plans: 0, plansFixed: 0, visits: 0, notifs: 0, logs: 0 };
  onStep("الخطط...");
  const dels = [], ups = [];
  (await getDocs(collection(db, "plans"))).docs.forEach(x => {
    const p = x.data();
    if (!reps.has(p.repId)) { dels.push(doc(db, "plans", x.id)); counts.plans++; return; }
    const days = {}; let hit = false;
    Object.entries(p.days && typeof p.days === "object" ? p.days : {}).forEach(([k, arr]) => { if (!Array.isArray(arr)) { hit = true; return; } const keep = arr.filter(i => i && docs.has(i.doctorId)); if (keep.length !== arr.length) hit = true; days[k] = keep; });
    if (!hit) return;
    if (hasItems(days)) { ups.push([doc(db, "plans", x.id), days]); counts.plansFixed++; } else { dels.push(doc(db, "plans", x.id)); counts.plans++; }
  });
  onStep("الزيارات...");
  (await getDocs(collection(db, "visits"))).docs.forEach(x => { const v = x.data(); if (!reps.has(v.repId) || !docs.has(v.doctorId)) { dels.push(doc(db, "visits", x.id)); counts.visits++; } });
  onStep("الإشعارات والسجل...");
  (await getDocs(collection(db, "notifs"))).docs.forEach(x => { if (!reps.has(x.data().repId)) { dels.push(doc(db, "notifs", x.id)); counts.notifs++; } });
  (await getDocs(collection(db, "logs"))).docs.forEach(x => { dels.push(doc(db, "logs", x.id)); counts.logs++; });
  onStep("جاري المسح...");
  await commitDeletes(dels);
  for (const [r, days] of ups) await updateDoc(r, { days });
  return counts;
}

/* ---------- بيانات تجريبية ---------- */
export async function seedDemo(onStep = () => {}) {
  const demoReps = [
    { name: "أحمد سمير (تجريبي)", code: "demo1", phone: "01000000001", area: "الغردقة", pin: "123456" },
    { name: "منى عادل (تجريبي)", code: "demo2", phone: "01000000002", area: "القاهرة", pin: "123456" }
  ];
  const sites = {
    demo1: { area: "الغردقة", lat: 27.2579, lng: 33.8116, docs: [["د. محمود فؤاد", "باطنة"], ["د. سارة حلمي", "أطفال"], ["د. كريم نبيل", "قلب"], ["د. هالة رشدي", "نساء وتوليد"], ["د. وائل عزت", "عظام"], ["د. ياسمين عادل", "جلدية"]] },
    demo2: { area: "القاهرة", lat: 30.0444, lng: 31.2357, docs: [["د. طارق منصور", "مسالك"], ["د. نهى إبراهيم", "أنف وأذن"], ["د. عمرو سعيد", "باطنة"], ["د. لمياء فتحي", "أطفال"], ["د. حسام الدين", "سكر وغدد"], ["د. رانيا مجدي", "عيون"]] }
  };
  const today = dayKeyOf();
  for (const r of demoReps) {
    onStep(`إنشاء المندوب ${r.name}`);
    let repId = [...state.reps.values()].find(x => x.code === r.code)?.id;
    if (!repId) repId = await createRep({ ...r, email: "" });
    const site = sites[r.code], rep = { id: repId, name: r.name, code: r.code };
    const b = writeBatch(db);
    site.docs.forEach(([name, spec], i) => {
      const id = doctorId(name, site.area);
      b.set(doc(db, "doctors", id), {
        name, area: site.area, key: id, specialty: spec, address: `شارع ${i + 1}، ${site.area}`, phone: "0100000" + (1000 + i),
        repId, repName: r.name, source: "بيانات تجريبية", createdAt: serverTimestamp(),
        refLocation: i < 4 ? { lat: site.lat + i * 0.002, lng: site.lng + i * 0.002, accuracy: 15 } : null
      });
    });
    await b.commit();
    // الخطة والزيارات تُنشأ بحساب المندوب نفسه (القواعد تمنع المدير من إنشاء زيارات)
    onStep(`إنشاء خطة وزيارات ${r.name}`);
    const sec = initializeApp(firebaseConfig, "seed-" + r.code + Date.now());
    try {
      const sa = getAuth(sec);
      const idx = await getDoc(doc(db, "loginIndex", r.code));
      await signInWithEmailAndPassword(sa, idx.data().email, r.pin).catch(() => { throw new Error(`تعذر الدخول بالمندوب ${r.code}. الرقم السري التجريبي 123456 (إن غيّرته لن يعمل التوليد)`); });
      const sdb = (await import("./shared-fb.js")).getFirestore(sec);
      const { weekStartOf } = await import("./shared-utils.js");
      const ws = weekStartOf(today), docsArr = site.docs.map(([n, s]) => ({ id: doctorId(n, site.area), n, s }));
      const days = { sat: [], sun: [], mon: [], tue: [], wed: [], thu: [] }, keys = Object.keys(days);
      docsArr.forEach((d, i) => days[keys[i % 6]].push({ doctorId: d.id, doctorName: d.n, area: site.area, specialty: d.s }));
      await setDoc(doc(sdb, "plans", `${repId}_${ws}`), { repId, repName: r.name, repCode: r.code, weekStart: ws, days, status: "submitted", updatedAt: serverTimestamp(), submittedAt: serverTimestamp() });
      const wb = writeBatch(sdb);
      docsArr.forEach((d, i) => {
        const dayKey = addDays(ws, i % 6);
        if (dayKey > today || i > 3) return; // زيارات الأيام السابقة فقط، وبعضها يبقى متأخرًا
        const off = i === 2 ? 0.01 : 0.0001 * i; // زيارة واحدة غير مطابقة
        const lat = site.lat + i * 0.002 + off, lng = site.lng + i * 0.002;
        const dist = Math.round(Math.abs(off) * 111000);
        wb.set(doc(collection(sdb, "visits")), {
          repId, repName: r.name, repCode: r.code, doctorId: d.id, doctorName: d.n, specialty: d.s, area: site.area, address: "",
          dayKey, planDate: dayKey, kind: "planned", products: ["منتج أ", "منتج ب"], samples: ["عينة × 3"], notes: "زيارة تجريبية - تم عرض المنتجات وتسليم العينات",
          lat, lng, accuracy: 12 + i, attempts: 1, refDistance: dist, locationStatus: dist <= 150 ? "matched" : "mismatch", radius: 150,
          deviceTime: new Date(dayKey + "T1" + i + ":15:00").toISOString(), serverTime: serverTimestamp()
        });
      });
      await wb.commit(); await signOut(sa);
    } finally { deleteApp(sec).catch(() => {}); }
  }
  // منتجات تجريبية يختار منها المندوب أثناء الزيارة
  if (!state.products.size) {
    onStep("إضافة المنتجات التجريبية");
    const pb = writeBatch(db);
    ["سيرنوفا كريم 30 جم", "سيرنوفا غسول 200 مل", "سيرنوفا واقي شمس", "سيرنوفا سيروم"].forEach(n => pb.set(doc(collection(db, "products")), { name: n, createdAt: serverTimestamp() }));
    await pb.commit();
  }
  log("seed_demo", {});
}

export async function recentLogs(n = 60) {
  const { orderBy, limit } = await import("./shared-fb.js");
  const s = await getDocs(query(collection(db, "logs"), orderBy("serverTime", "desc"), limit(n)));
  return s.docs.map(d => ({ id: d.id, ...d.data() }));
}

// هوية الشركة
export async function initBranding() { try { state.branding = await loadBranding(); } catch (e) {} }
// قائمة أسماء المديرين التي يختار منها المندوب في الزيارة المزدوجة
export async function loadManagers() {
  const s = await getDoc(doc(db, "settings", "managers"));
  const L = s.exists() ? s.data().names : null;
  return Array.isArray(L) ? [...new Set(L.map(x => S(x).trim()).filter(x => x && x.length <= 120))] : [];
}
export async function saveManagers(names) {
  const clean = [...new Set(names.map(x => S(x).trim()).filter(x => x && x.length <= 120))].slice(0, 50);
  await setDoc(doc(db, "settings", "managers"), { names: clean });
  log("save_managers", { count: clean.length });
  return clean;
}
export async function updateBranding(data) { state.branding = await writeBranding(data); log("save_branding", { name: state.branding.name }); return state.branding; }
