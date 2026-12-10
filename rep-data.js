import { auth, db } from "./shared-firebase-config.js";
import { loadBranding } from "./shared-branding.js";
import {
  collection, doc, getDoc, getDocFromServer, setDoc, query, where, onSnapshot, writeBatch, serverTimestamp, deleteDoc, updateDoc,
  signInWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword, reauthenticateWithCredential, EmailAuthProvider
} from "./shared-fb.js";
import { drName, stripDr, drDays, normCode, repEmail, doctorId, evalLocation, dayKeyOf, isoNow, planItems, S, validDayKey, serverDayKey } from "./shared-utils.js";
import { geoOf, computeRisk } from "./shared-risk.js";
import { nativeMockFacts } from "./rep-gps.js";
import { MATCH_RADIUS_M } from "./shared-constants.js";
import { guardAction } from "./shared-updater.js";
import { can as canPerm, areaOk as areaOkPerm } from "./shared-perms.js";
import { pushPermission, existingToken } from "./shared-push.js";

export const state = { uid: null, repId: null, push: { ok: false, rid: "", at: 0 }, perms: null, branding: { name: 'PharmaTrack', logo: '' }, rep: null, doctors: new Map(), plans: new Map(), visits: [], products: [], notifs: [], managers: [], listeners: [], ready: { d: false, p: false, v: false } };
const subs = new Set();
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
// كتابة سريعة: الواجهة تتحدّث فورًا من الذاكرة المحلية، والأخطاء الحقيقية (صلاحيات) ما زالت تظهر
const fast = (p, ms = 1200) => Promise.race([p, new Promise(r => setTimeout(() => r("queued"), ms))]);
function notify() { subs.forEach(f => f()); }

/* ---------- الصلاحيات ---------- */
export const can = (g, k) => canPerm(state.perms, g, k);
export const areaAllowed = (a) => areaOkPerm(state.perms, a);

/* ---------- الدخول ---------- */
// قفل مؤقت بعد المحاولات الغلط (حماية إضافية فوق حد Firebase نفسه)
const LKEY = c => "pt-lock-" + c;
const lockState = c => { try { return JSON.parse(localStorage.getItem(LKEY(c)) || '{"n":0,"until":0}'); } catch (e) { return { n: 0, until: 0 }; } };
function lockCheck(c) {
  const s = lockState(c);
  if (s.until && Date.now() < s.until) {
    const m = Math.max(1, Math.ceil((s.until - Date.now()) / 60000));
    throw new Error(`محاولات كثيرة غلط. جرّب تاني بعد ${m} ${m === 1 ? 'دقيقة' : 'دقايق'}`);
  }
}
function lockFail(c) {
  const s = lockState(c); s.n = (s.n || 0) + 1;
  if (s.n >= 5) s.until = Date.now() + (s.n < 10 ? 60000 : s.n < 15 ? 300000 : 900000);
  try { localStorage.setItem(LKEY(c), JSON.stringify(s)); } catch (e) {}
}
const lockReset = c => { try { localStorage.removeItem(LKEY(c)); } catch (e) {} };

export async function login(code, pin) {
  await guardAction();
  const c = normCode(code);
  if (!c) throw new Error("أدخل كود المندوب");
  lockCheck(c);
  // الحساب العادي بريده = الكود@الدومين، فمفيش أي قراءة من قاعدة البيانات قبل الدخول.
  try {
    await signInWithEmailAndPassword(auth, repEmail(c), pin);
    lockReset(c);
    return;
  } catch (e) {
    const ec = String(e.code || "");
    if (!/invalid-credential|user-not-found|wrong-password/.test(ec)) throw e;
    // حساب قديم أُعيد تعيين رقمه السري: بريده مختلف ومسجّل في فهرس الدخول (legacy)
    const idx = await getDoc(doc(db, "loginIndex", c)).catch(() => null);
    if (idx && idx.exists() && idx.data().email) {
      try { await signInWithEmailAndPassword(auth, idx.data().email, pin); lockReset(c); return; }
      catch (e2) { lockFail(c); throw e2; }
    }
    lockFail(c);
    throw e;
  }
}
export function logout() { stopListeners(); return signOut(auth); }
export function authErrorText(e) {
  const c = e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "كود المندوب أو الرقم السري غير صحيح";
  if (c.includes("too-many-requests")) return "محاولات كثيرة خاطئة. انتظر قليلًا ثم أعد المحاولة";
  if (c.includes("network")) return "لا يوجد اتصال بالإنترنت. الدخول الأول يحتاج إنترنت";
  if (c.includes("permission-denied")) return "ليس لديك صلاحية. تواصل مع المدير";
  return e.message || "حدث خطأ غير متوقع";
}
export async function changePin(oldPin, newPin) {
  const u = auth.currentUser;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, oldPin));
  await updatePassword(u, newPin);
  addLog("change_pin", {});
}

// يتحقق من الدور والحالة ثم يبدأ الاستماع للبيانات
let pendingNotice = "";
let kickMsg = "";
// لو التطبيق اتقفل/اتعمل له تحميل بعد الطرد: الرسالة تفضل ظاهرة على شاشة الدخول
try { const k0 = localStorage.getItem("pt-kick"); if (k0) { kickMsg = k0; pendingNotice = k0; localStorage.removeItem("pt-kick"); } } catch (e) {}
export const peekNotice = () => pendingNotice;
export const clearNotice = () => { pendingNotice = ""; };
// سبب الخروج الإجباري (حذف/إيقاف/تغيير كود): شاشة الدخول بتعرضه للمندوب
export const peekKick = () => kickMsg;
export const clearKick = () => { kickMsg = ""; pendingNotice = ""; };
export function watchAuth(onUser, onNone, onError) {
  return onAuthStateChanged(auth, async u => {
    if (!u) { stopListeners(); return onNone(); }
    try {
      const p = await getDoc(doc(db, "profiles", u.uid));
      if (!p.exists()) throw new Error("هذا الحساب غير مفعّل. تواصل مع المدير.");
      if (p.data().role !== "rep") {
        pendingNotice = "الحساب المسجّل على الجهاز حساب مدير. تطبيق المندوب بيفتح بكود المندوب والرقم السري.";
        await signOut(auth); stopListeners();
        return onNone();
      }
      const r = await getDoc(doc(db, "users", p.data().repId));
      if (!r.exists()) throw new Error("تم حذف حسابك من قبل المدير. تواصل مع المدير لو ده مش متوقع.");
      if (r.data().status !== "active") { await signOut(auth); throw new Error("تم إيقاف حسابك من قبل المدير. تواصل مع المدير."); }
      pendingNotice = ""; state.uid = u.uid; state.repId = p.data().repId; state.rep = { id: r.id, ...r.data() };
      startListeners(); onUser(state.rep);
    } catch (e) { stopListeners(); onError(e); }
  });
}

let onKicked = () => {};
let kicked = false;

// يسأل السيرفر نفسه (مش الكاش): هل حساب المندوب لسه موجود وفعّال وبنفس الكود؟
export async function verifyAccess() {
  const rid = state.repId;
  if (!rid || kicked) return true;
  try {
    const r = await getDocFromServer(doc(db, "users", rid));
    if (!r.exists()) { state.kick && state.kick("تم حذف حسابك من قبل المدير، وتم تسجيل خروجك من التطبيق."); return false; }
    const dd = r.data() || {};
    if (S(dd.status) !== "active") { state.kick && state.kick("تم إيقاف حسابك من قبل المدير، وتم تسجيل خروجك من التطبيق. تواصل مع المدير."); return false; }
    const cd = S(dd.code);
    if (cd && state.rep && state.rep.code && cd !== S(state.rep.code)) { state.kick && state.kick("تم تغيير كود الدخول بتاعك من قبل المدير. سجّل دخول بالكود الجديد."); return false; }
    return true;
  } catch (e) {
    if ((e.code || "").includes("permission-denied")) { state.kick && state.kick("تم إيقاف حسابك من قبل المدير، وتم تسجيل خروجك من التطبيق. تواصل مع المدير."); return false; }
    return true;   // نت مقطوع أو خطأ شبكة: مانطردش المندوب بسبب النت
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
  // صلاحيات هذا المندوب من شاشة الأدمن: تتحدث لحظيًا بدون إعادة تسجيل دخول.
  // الأدمن يحفظها على معرّف المندوب (repId)، والنسخة 1.37 كانت تحفظها على معرّف حساب الدخول.
  // نسمع للاثنين، ومستند repId له الأولوية. فشل أحدهما (قاعدة قديمة مثلًا) لا يلغي الآخر.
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
  const fail = k => e => { console.error(k, e); state.ready[k] = true; notify(); };
  // لو المدير حذف حساب المندوب: يخرج تلقائيًا من التطبيق
  kicked = false;
  const kick = (reason) => {
    if (kicked) return; kicked = true;
    kickMsg = reason || "تم إيقاف حسابك. تواصل مع المدير.";
    pendingNotice = kickMsg;
    try { localStorage.setItem("pt-kick", kickMsg); } catch (e) {}
    stopListeners(); signOut(auth).catch(() => {}); onKicked(kickMsg);
  };
  state.kick = kick;
  // المدير حذف الحساب / وقفه / غيّر كود الدخول → خروج فوري برسالة واضحة
  state.listeners.push(onSnapshot(doc(db, "users", rid), s => {
    if (s.metadata && s.metadata.fromCache) return;
    if (!s.exists()) return kick("تم حذف حسابك من قبل المدير، وتم تسجيل خروجك من التطبيق.");
    const dd = s.data() || {};
    if (S(dd.status) !== "active") return kick("تم إيقاف حسابك من قبل المدير، وتم تسجيل خروجك من التطبيق. تواصل مع المدير.");
    const cd = S(dd.code);
    if (cd && state.rep && state.rep.code && cd !== S(state.rep.code)) return kick("تم تغيير كود الدخول بتاعك من قبل المدير. سجّل دخول بالكود الجديد.");
  }, e => { if ((e.code || "").includes("permission-denied")) kick("تم إيقاف حسابك من قبل المدير، وتم تسجيل خروجك من التطبيق. تواصل مع المدير."); }));
  // تأكيد الصلاحية من السيرفر: أول ما يفتح، كل دقيقة، ومع كل عودة للتطبيق أو رجوع النت
  verifyAccess(); watchAccess();
  state.listeners.push(onSnapshot(query(collection(db, "doctors"), where("repId", "==", rid)), opt, s => {
    state.doctors = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data(), name: drName(S(d.data().name)), area: S(d.data().area), specialty: S(d.data().specialty), phone: S(d.data().phone), address: S(d.data().address), repId: S(d.data().repId) }])); state.ready.d = true; notify();
  }, fail("d")));
  state.listeners.push(onSnapshot(query(collection(db, "plans"), where("repId", "==", rid)), opt, s => {
    state.plans = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data(), repId: S(d.data().repId), status: S(d.data().status), weekStart: validDayKey(d.data().weekStart) ? d.data().weekStart : "", days: drDays(d.data().days), _pending: d.metadata.hasPendingWrites }])); state.ready.p = true; notify();
  }, fail("p")));
  state.listeners.push(onSnapshot(query(collection(db, "visits"), where("repId", "==", rid)), opt, s => {
    state.visits = s.docs.map(d => ({ id: d.id, ...d.data(), doctorName: drName(S(d.data().doctorName)), doctorId: S(d.data().doctorId), dayKey: serverDayKey(d.data()) || S(d.data().dayKey), deviceTime: S(d.data().deviceTime), planDate: S(d.data().planDate), locationStatus: S(d.data().locationStatus), kind: S(d.data().kind), notes: S(d.data().notes), visitType: S(d.data().visitType) || "single", withManager: S(d.data().withManager), _pending: d.metadata.hasPendingWrites }))
      .sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
    state.ready.v = true; notify();
  }, fail));
  state.listeners.push(onSnapshot(query(collection(db, "products")), s => {
    state.products = s.docs.map(d => ({ id: d.id, ...d.data() })).map(x => S(x.name)).filter(Boolean).sort((a, b) => a.localeCompare(b, "ar"));
    notify();
  }, e => console.error("products", e)));
  state.listeners.push(onSnapshot(query(collection(db, "notifs"), where("repId", "==", rid)), s => {
    state.notifs = s.docs.map(d => ({ id: d.id, ...d.data(), text: S(d.data().text), kind: S(d.data().kind) }))
      .sort((a, b) => (b.serverTime?.seconds || 0) - (a.serverTime?.seconds || 0)).slice(0, 50);
    notify();
  }, e => console.error("notifs", e)));
  // قائمة المديرين (لزيارة Double): يحدّثها المدير من الإعدادات
  state.listeners.push(onSnapshot(doc(db, "settings", "managers"), s => {
    const L = s.exists() ? s.data().names : null;
    state.managers = Array.isArray(L) ? [...new Set(L.map(x => S(x).trim()).filter(x => x && x.length <= 120))] : [];
    notify();
  }, e => console.error("managers", e)));
}
// وسم كل الإشعارات كمقروءة
export async function markNotifsRead() {
  const un = state.notifs.filter(n => !n.read);
  if (!un.length) return;
  const b = writeBatch(db);
  un.forEach(n => b.update(doc(db, "notifs", n.id), { read: true }));
  await b.commit().catch(() => {});
}
function stopListeners() {
  clearInterval(accessTimer);
  state.perms = null;
  state.listeners.forEach(u => u()); state.listeners = [];
  state.doctors = new Map(); state.plans = new Map(); state.visits = []; state.products = []; state.notifs = []; state.managers = []; state.ready = { d: false, p: false, v: false };
}

export function addLog(action, details) {} // السجل متوقف: لا تخزين في Firestore

/* ---------- الأطباء ---------- */
export async function saveDoctor(form, existingId) {
  const name = stripDr(form.name), area = form.area.trim();
  if (!name || !area) throw new Error("اسم الطبيب والمنطقة مطلوبان");
  const key = doctorId(name, area);
  const clash = [...state.doctors.values()].some(d => d.id !== existingId && (d.key || d.id) === key);
  if (clash) throw new Error("هذا الطبيب مسجل بالفعل في نفس المنطقة");
  const base = { name, area, specialty: form.specialty.trim(), address: form.address.trim(), phone: form.phone.trim(), key };
  if (existingId) { // نُبقي المعرّف ثابتًا حتى لا تنقطع الخطط والسجلات
    await fast(updateDoc(doc(db, "doctors", existingId), base));
    addLog("edit_doctor", { doctorId: existingId });
    return existingId;
  }
  let ex = null;
  try { ex = await Promise.race([getDoc(doc(db, "doctors", key)), new Promise(r => setTimeout(() => r(null), 2000))]); } catch (e) { throw new Error("هذا الطبيب مسجل بالفعل في نفس المنطقة"); }
  if (ex && ex.exists()) throw new Error("هذا الطبيب مسجل بالفعل في نفس المنطقة");
  await fast(setDoc(doc(db, "doctors", key), { ...base, repId: state.repId, repName: state.rep.name, managerId: state.rep.managerId || "", source: "المندوب", refLocation: null, createdAt: serverTimestamp() }));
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
          repId: state.repId, repName: state.rep.name, managerId: state.rep.managerId || "", source: "المندوب (إكسل)", refLocation: null, createdAt: serverTimestamp() });
        saved++;
      }
    } catch (e) { skipped++; }
    onProgress(saved + skipped, ok.length);
  }
  addLog("import_doctors", { count: saved });
  return { saved, skipped };
}
export async function removeDoctor(id) { await fast(deleteDoc(doc(db, "doctors", id))); addLog("delete_doctor", { doctorId: id }); }

/* ---------- الخطط ---------- */
export function planId(weekStart) { return `${state.repId}_${weekStart}`; }
export function getPlan(weekStart) { return state.plans.get(planId(weekStart)) || null; }
export async function savePlan(weekStart, days, submit) {
  if (submit) await guardAction();
  const id = planId(weekStart), old = state.plans.get(id);
  if (old && old.status !== "draft") throw new Error("الخطة معتمدة ولا يمكن تعديلها. اطلب من المدير إعادة فتحها.");
  const clean = {};
  Object.entries(days).forEach(([k, arr]) => clean[k] = arr.map(x => ({ doctorId: x.doctorId, doctorName: x.doctorName, area: x.area || "", specialty: x.specialty || "" })));
  const data = {
    repId: state.repId, repName: state.rep.name, repCode: state.rep.code, managerId: state.rep.managerId || "", weekStart, days: clean,
    status: submit ? "submitted" : "draft", updatedAt: serverTimestamp(), submittedAt: submit ? serverTimestamp() : null
  };
  const p = setDoc(doc(db, "plans", id), data);
  await raceOffline(p);
  addLog(submit ? "submit_plan" : "save_draft", { weekStart });
}

// يتجاهل الانتظار الطويل عند انقطاع الإنترنت (الكتابة محفوظة محليًا وتُزامَن لاحقًا)
function raceOffline(p, ms = 4000) {
  return Promise.race([p, new Promise(r => setTimeout(() => r("queued"), ms))]);
}

/* ---------- الصورة الشخصية ---------- */
export async function savePhoto(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) throw new Error("الصورة غير صالحة");
  if (dataUrl.length > 400000) throw new Error("الصورة كبيرة. جرب صورة أخرى");
  await updateDoc(doc(db, "users", state.repId), { photo: dataUrl });
  state.rep.photo = dataUrl;
  addLog("update_photo", {});
}

/* ---------- الزيارات ---------- */
export function visitedSet() {
  const s = new Set();
  state.visits.forEach(v => { if (v.planDate) s.add(v.planDate + "|" + v.doctorId); });
  return s;
}
// عناصر الخطط المعتمدة الفائتة ولم تُنفذ (آخر 5 أسابيع)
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

// يحفظ الزيارة. kind: planned | late | unplanned و visitType: single | double ومع أي مدير كانت
export async function saveVisit({ doctor, kind, planDate, products, samples, notes, pos, visitType, withManager }) {
  await guardAction();
  const ref = doctor.refLocation && typeof doctor.refLocation.lat === "number" ? doctor.refLocation : null;
  const ev = evalLocation(pos, ref, MATCH_RADIUS_M);
  const vref = doc(collection(db, "visits"));
  const now = new Date();
  // حقول جديدة: قراءة الموقع كاملة + درجة خطورة محسوبة من تاريخ زيارات المندوب
  const geo = geoOf(pos, now.getTime());
  const nmock = nativeMockFacts();
  if (geo && nmock) geo.mock = nmock;   // حقائق الموك من تطبيق أندرويد (لو موجود)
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
    visitType: visitType === "double" ? "double" : "single", withManager: visitType === "double" ? S(withManager).trim().slice(0, 120) : "",
    products, samples, notes: notes.trim(),
    lat: pos.lat, lng: pos.lng, accuracy: Math.round(pos.accuracy), attempts: pos.attempts || 1,
    lowAccuracy: !!pos.lowAccuracy,
    refDistance: ev.distance, locationStatus: ev.status, radius: MATCH_RADIUS_M,
    deviceTime: now.toISOString(), serverTime: serverTimestamp(),
    // إضافات كشف الفيك لوكيشن (العقد القديم كما هو فوق)
    geo, distance: ev.distance, platform, risk
  };
  const batch = writeBatch(db);
  batch.set(vref, data);
  // لا نحفظ موقعًا مرجعيًا من قراءة ضعيفة الدقة (كان سيفسد مقارنة الزيارات القادمة)
  if (ev.status === "reference" && !pos.lowAccuracy) {
    batch.update(doc(db, "doctors", doctor.id), { refLocation: { lat: pos.lat, lng: pos.lng, accuracy: Math.round(pos.accuracy) }, refSetAt: serverTimestamp(), refVisitId: vref.id });
  }
  const p = batch.commit();
  p.catch(e => { window.dispatchEvent(new CustomEvent("pt-error", { detail: "تعذر حفظ الزيارة: " + authErrorText(e) })); });
  const r = await raceOffline(p, 3500);
  addLog("visit", { visitId: vref.id, doctorId: doctor.id, locationStatus: ev.status });
  return { id: vref.id, locationStatus: ev.status, distance: ev.distance, lowAccuracy: !!pos.lowAccuracy, queued: r === "queued" };
}

// إشعارات الهاتف: رمز الجهاز يُحفظ في devices ليقرأه العامل ويُرسل منه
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

// تسجيل رمز الجهاز تلقائيًا بعد الدخول (بدون ما المندوب يعمل حاجة):
// يقرأ الرمز الحالي إن كان السماح ممنوحًا ويكتبه في devices بمعرّف المندوب الذي يقرأه العامل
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
