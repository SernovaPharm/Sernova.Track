// ===== Field Force: سجلات البيانات (موظفين / مديرين / فرق) على نفس قاعدة بيانات التطبيق =====
// سجلات بيانات فقط: مفيش إنشاء حسابات دخول ولا تعديل على users أو profiles.
import { db } from "./shared-firebase-config.js";
import { collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, getDocs, query, where } from "./shared-fb.js";
import { esc } from "./shared-utils.js";

export const SPECIALTIES = [
  "Allergy & Immunology",
  "Anesthesiology",
  "Andrology",
  "Cardiology",
  "Cardiothoracic Surgery",
  "Chest / Pulmonology",
  "Clinical Pathology",
  "Clinical Pharmacy",
  "Community Medicine",
  "Critical Care",
  "Dentistry",
  "Dermatology",
  "Diabetes & Endocrinology",
  "Emergency Medicine",
  "ENT",
  "Family Medicine",
  "Gastroenterology & Hepatology",
  "General Practice",
  "General Surgery",
  "Geriatrics",
  "Gynaecology & Obstetrics",
  "Haematology",
  "Internal Medicine",
  "Nephrology",
  "Neurology",
  "Neurosurgery",
  "Nuclear Medicine",
  "Nursing",
  "Nutrition & Dietetics",
  "Occupational Medicine",
  "Oncology",
  "Ophthalmology",
  "Orthopaedics",
  "Paediatric Surgery",
  "Paediatrics",
  "Pain Management",
  "Pharmacy",
  "Physical Therapy & Rehabilitation",
  "Plastic Surgery",
  "Psychiatry",
  "Radiology",
  "Rheumatology",
  "Sports Medicine",
  "Urology",
  "Vascular Surgery",
  "Other"
];
export const JOB_TITLES = [
  "Medical Representative",
  "Senior Medical Representative",
  "Area Manager",
  "District Manager",
  "Sales Manager",
  "Sales Director",
  "Product Manager",
  "Product Specialist",
  "Brand Manager",
  "Marketing Manager",
  "Marketing Director",
  "Business Unit Manager",
  "Key Account Manager",
  "Medical Science Liaison",
  "Training Manager",
  "Regulatory Affairs",
  "Pharmacovigilance",
  "Supply Chain",
  "Logistics",
  "Finance",
  "HR",
  "Administration",
  "General Manager",
  "Other"
];
// الاختيار المتعدد للتخصصات بياخد نفس الليستة الكاملة
export const SPECS = SPECIALTIES;
// نفس ليستة المسميات الوظيفية في فورم الموظف وفورم المدير
export const TITLES = { employees: JOB_TITLES, managers: JOB_TITLES };

// حالة مشتركة بين الشاشات (تتحدّث من Firestore مباشرة)
export const ff = { employees: [], managers: [], teams: [], ready: {}, err: {} };
const subs = new Set();
export const onFF = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const notify = () => subs.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });

const S = (v) => (v == null ? "" : String(v));
const sortBy = (a, b, k) => S(a[k]).localeCompare(S(b[k]), "en");
const norm = (list, k) => list.sort((a, b) => sortBy(a, b, k));

let started = false;
export function startFF() {
  if (started) return;
  started = true;
  const w = (name, key, field) => onSnapshot(collection(db, name), (s) => {
    ff[key] = s.docs.map((d) => { const v = { id: d.id, ...d.data() }; if (v.code) v.code = String(v.code).toUpperCase(); return v; });
    try { window.__ptFF = ff; } catch (e) {}
    norm(ff[key], field);
    ff.ready[key] = true;
    notify();
  }, (e) => { ff.err[key] = e; ff.ready[key] = true; notify(); });
  w("employees", "employees", "name");
  w("managers", "managers", "name");
  w("teams", "teams", "name");
}
export const ffReady = (k) => !!ff.ready[k];
export const ffError = (k) => ff.err[k] || null;

/* ---------- مراجع السجلات: ممنوع نسيب مرجع معلّق ---------- */
export const teamUsers = (name) => (ff.employees || []).filter((e) => String(e.team || "").trim() === String(name || "").trim());
export const managerUsers = (name) => (ff.employees || []).filter((e) => String(e.manager || "").trim() === String(name || "").trim());
export const productTeams = (name) => (ff.teams || []).filter((t) => (t.products || []).indexOf(name) !== -1);
const loading = (k) => !ff.ready[k];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// فحص المراجع من السيرفر لحظة العملية (مش من الذاكرة) — أي فشل في الفحص = العملية بتترفض
export async function freshTeamUsers(name) {
  const s = await getDocs(collection(db, "employees"));
  return s.docs.map((d) => d.data()).filter((e) => String(e.team || "").trim() === String(name || "").trim()).length;
}
export async function freshManagerUsers(name) {
  const s = await getDocs(collection(db, "employees"));
  return s.docs.map((d) => d.data()).filter((e) => String(e.manager || "").trim() === String(name || "").trim()).length;
}
// المنتج بيتربط بفرق (teams.products) وبزيارات (visits.products) — الاتنين بنفحصهم من السيرفر
export async function freshProductRefs(name) {
  const ts = await getDocs(collection(db, "teams"));
  const teams = ts.docs.map((d) => d.data()).filter((t) => (t.products || []).indexOf(name) !== -1).map((t) => String(t.name || "")).filter(Boolean);
  const vs = await getDocs(query(collection(db, "visits"), where("products", "array-contains", name)));
  return { teams, visits: vs.size };
}

/* ---------- أكواد تلقائية ---------- */
const maxNum = (list, re) => list.reduce((m, x) => { const v = S(x.code).match(re); return v ? Math.max(m, parseInt(v[1], 10)) : m; }, 0);
export const nextCode = (kind) => {
  const pad = (n) => String(n).padStart(4, "0");
  if (kind === "employees") return "R-" + pad(maxNum(ff.employees, /^R-(\d+)$/) + 1);
  if (kind === "managers") return "M-" + pad(maxNum(ff.managers, /^M-(\d+)$/) + 1);
  return "T-" + String(maxNum(ff.teams, /^T-(\d+)$/) + 1).padStart(2, "0");
};

/* ---------- حفظ السجلات ---------- */
const clean = (o) => { const out = {}; for (const k in o) out[k] = typeof o[k] === "string" ? o[k].trim() : o[k]; return out; };

export async function saveEmployee(kind, f, id) {
  const col = kind === "employees" ? "employees" : "managers";
  const data = clean({
    name: f.name, code: f.code, title: f.title, team: f.team, manager: f.manager, area: f.area, hiredAt: f.hiredAt
  });
  if (!data.name) throw new Error("Full name is required");
  if (!data.title) throw new Error("Job title is required");
  if (!data.hiredAt) throw new Error("Hiring date is required");
  // ممنوع كتابة اسم فريق أو مدير مش موجود في سجلاته (مرجع معلّق من أول يوم)
  const curEmp = id ? ((kind === "managers" ? ff.managers : ff.employees) || []).find((x) => x.id === id) : null;
  if (data.team && String(curEmp ? curEmp.team || "" : "").trim() !== data.team && !(ff.teams || []).some((t) => String(t.name || "").trim() === data.team))
    throw new Error(`Team "${data.team}" does not exist. Pick it from the list.`);
  if (data.manager && String(curEmp ? curEmp.manager || "" : "").trim() !== data.manager && !(ff.managers || []).some((m) => String(m.name || "").trim() === data.manager))
    throw new Error(`Manager "${data.manager}" does not exist. Pick it from the list.`);
  // تغيير اسم مدير Field Force بيكسر ربط الموظفين بيه — بنمنعه وبنقول السبب
  if (kind === "managers" && id) {
    const cur = (ff.managers || []).find((x) => x.id === id);
    if (cur && String(cur.name || "").trim() !== data.name) {
      const n = await freshManagerUsers(cur.name);
      if (n) throw new Error(`Cannot rename: ${plural(n, "employee record still names", "employee records still name")} this manager. Update them first.`);
    }
  }
  if (id) await updateDoc(doc(db, col, id), { ...data, updatedAt: serverTimestamp() });
  else await setDoc(doc(collection(db, col)), { ...data, createdAt: serverTimestamp() });
  return data;
}
export async function deleteEmployee(kind, id) {
  if (kind === "managers") {
    const cur = (ff.managers || []).find((x) => x.id === id);
    if (cur) {
      const n = await freshManagerUsers(cur.name);
      if (n) throw new Error(`Cannot delete: ${plural(n, "employee record still names", "employee records still name")} this manager.`);
    }
  }
  await deleteDoc(doc(db, kind === "employees" ? "employees" : "managers", id));
}

export async function saveTeam(f, id) {
  const specs = Array.isArray(f.specialties) ? f.specialties.filter(Boolean) : (f.specialty ? [f.specialty] : []);
  const data = clean({ name: f.name, code: f.code, products: f.products || [], specialties: specs, specialty: specs.join(" · ") });
  if (!data.name) throw new Error("Team name is required");
  if (!data.specialty) throw new Error("Specialty is required");
  // تغيير اسم الفريق بيكسر ربط الموظفين — بنمنعه وبنقول السبب
  if (id) {
    const cur = (ff.teams || []).find((x) => x.id === id);
    if (cur && String(cur.name || "").trim() !== data.name) {
      const n = await freshTeamUsers(cur.name);
      if (n) throw new Error(`Cannot rename: ${plural(n, "employee record still uses", "employee records still use")} this team. Update them first.`);
    }
  }
  if (id) await updateDoc(doc(db, "teams", id), { ...data, updatedAt: serverTimestamp() });
  else await setDoc(doc(collection(db, "teams")), { ...data, createdAt: serverTimestamp() });
  return data;
}
export async function deleteTeam(id) {
  const cur = (ff.teams || []).find((x) => x.id === id);
  if (!cur) throw new Error("Team not found");
  const n = await freshTeamUsers(cur.name);
  if (n) throw new Error(`Cannot delete: ${plural(n, "employee record still uses", "employee records still use")} this team.`);
  await deleteDoc(doc(db, "teams", id));
}

/* ================= مكوّنات الواجهة ================= */
// دروب داون قابل للبحث بأي جزء من الكلمة (اختيار واحد) — نفس نمط Job title
const emptyAttrs = (empty) => empty
  ? ` data-empty="${esc(empty.text || "No match")}"${empty.btn ? ` data-empty-act="${esc(empty.act || "")}" data-empty-btn="${esc(empty.btn)}"` : ""}`
  : "";
export const comboHtml = (list, ph, hint, empty) =>
  `<div class="ff-combo"${emptyAttrs(empty)}><div class="ff-inwrap"><input class="form-control ff-in" type="text" placeholder="${esc(ph)}" autocomplete="off" data-list="${esc(list.join("|"))}"><i class="bi bi-chevron-down ff-caret"></i></div><div class="ff-list d-none"></div>${hint ? `<div class="ff-hint">${esc(hint)}</div>` : ""}</div>`;

// اختيار متعدد (المنتجات): شيبس + بحث + اختيار أكتر من واحد
export const multiHtml = (list, ph, hint, extraCls, empty) =>
  `<div class="ff-combo ff-multi ${extraCls || ""}"${emptyAttrs(empty)}><div class="ff-chips"></div><div class="ff-inwrap"><input class="form-control ff-in" type="text" placeholder="${esc(ph)}" autocomplete="off" data-list="${esc(list.join("|"))}"><i class="bi bi-chevron-down ff-caret"></i></div><div class="ff-list d-none"></div>${hint ? `<div class="ff-hint">${esc(hint)}</div>` : ""}</div>`;

// منتقي تاريخ بتقويم كامل، بيتفتح فوق أو تحت حسب المساحة، ومش بيتقص جوه أي نافذة
export const dateHtml = (ph) =>
  `<div class="ff-date"><input class="form-control ff-din" type="text" readonly placeholder="${esc(ph || "Pick a date")}" autocomplete="off"><i class="bi bi-calendar3 ff-dic"></i><div class="ff-cal d-none"></div></div>`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n) => (n < 10 ? "0" : "") + n;

function placePop(pop, anchor, gap, maxH) {
  const r = anchor.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
  pop.style.position = "fixed";
  pop.style.maxHeight = "none";
  pop.style.overflow = "visible";
  // جوه نافذة (modal/sheet) بنحسب المساحة من إطار النافذة نفسها، مش من الشاشة كلها،
  // عشان القايمة تفضل جوه النافذة ومتتقصّش عند حافتها
  const host = pop.closest(".modal-content") || pop.closest(".sheet");
  const hr = host ? host.getBoundingClientRect() : null;
  const top0 = hr ? Math.max(8, hr.top + 6) : 8;
  const bot0 = hr ? Math.min(vh - 8, hr.bottom - 6) : vh - 8;
  const maxW = (hr ? Math.min(hr.width, vw) : vw) - 16;
  const w = Math.min(pop.dataset.w ? parseInt(pop.dataset.w, 10) : 300, Math.max(200, maxW));
  pop.style.width = w + "px";
  const full = pop.offsetHeight || 200;
  const cap = Math.min(full, maxH || 320);
  const below = bot0 - r.bottom - gap, above = r.top - gap - top0;
  const limit = Math.min(cap, Math.max(below, above));
  if (full > limit) { pop.style.maxHeight = Math.max(110, limit) + "px"; pop.style.overflow = "auto"; }
  const ph = Math.min(full, limit);
  const side = below >= ph ? below : above;
  const h = ph;
  let wantTop = (side === above) ? (r.top - gap - h) : (r.bottom + gap);
  wantTop = Math.max(top0, Math.min(wantTop, bot0 - h));
  pop.style.top = "0px"; pop.style.left = "0px";
  const pr = pop.getBoundingClientRect();
  const left0 = hr ? hr.left + 8 : 8, right0 = hr ? hr.right - 8 : vw - 8;
  const wantLeft = Math.max(left0, Math.min(r.left, right0 - w));
  pop.style.left = wantLeft + "px";
  pop.style.top = (wantTop - pr.top) + "px";
  const pr2 = pop.getBoundingClientRect();
  pop.style.left = (wantLeft + (wantLeft - pr2.left)) + "px";
}

export function wireFF(root) {
  // ---------- دروب داون / اختيار متعدد ----------
  root.querySelectorAll(".ff-combo").forEach((box) => {
    const inp = box.querySelector(".ff-in"), list = box.querySelector(".ff-list");
    const items = () => (inp.getAttribute("data-list") || "").split("|").filter(Boolean);
    const multi = box.classList.contains("ff-multi");
    const chips = box.querySelector(".ff-chips");
    let chosen = [];
    if (multi) { try { chosen = JSON.parse(box.dataset.values || "[]"); } catch (e) { chosen = []; } }
    const setVal = (v) => { box.dataset.value = v || ""; };
    const setVals = (a) => { chosen = a; box.dataset.values = JSON.stringify(a); paintChips(); };
    function paintChips() {
      if (!chips) return;
      chips.innerHTML = chosen.map((v) => `<span class="ff-chip">${esc(v)}<b data-x="${esc(v)}">&times;</b></span>`).join("");
      chips.querySelectorAll("[data-x]").forEach((b) => { b.onclick = () => setVals(chosen.filter((x) => x !== b.getAttribute("data-x"))); });
    }
    function paint() {
      const q = inp.value.trim().toLowerCase();
      const all = items();
      const hits = all.filter((x) => (multi ? chosen.indexOf(x) === -1 : true) && (q === "" || x.toLowerCase().indexOf(q) !== -1));
      if (!all.length) {
        // مفيش ولا عنصر في الليستة: بنقول السبب وبنعرض زرار يفتح شاشة الإضافة بدل ليستة فاضية
        const btn = box.dataset.emptyBtn || "";
        list.innerHTML = `<div class="ff-none">${esc(box.dataset.empty || "Nothing to pick yet")}</div>`
          + (btn ? `<button type="button" class="ff-empty-act"><i class="bi bi-plus-lg ms-1"></i> ${esc(btn)}</button>` : "");
        return;
      }
      list.innerHTML = hits.length ? hits.map((x) => {
        const i = q ? x.toLowerCase().indexOf(q) : -1;
        const lab = i < 0 ? esc(x) : esc(x.slice(0, i)) + "<mark>" + esc(x.slice(i, i + q.length)) + "</mark>" + esc(x.slice(i + q.length));
        return `<button type="button" class="ff-opt" data-v="${esc(x)}">${lab}</button>`;
      }).join("") : `<div class="ff-none">No match</div>`;
    }
    function show() { paint(); list.dataset.w = String(Math.max(240, Math.round(inp.getBoundingClientRect().width))); list.classList.remove("d-none"); placePop(list, inp, 5); }
    function hide() { list.classList.add("d-none"); }
    inp.addEventListener("focus", show);
    inp.addEventListener("input", show);
    list.addEventListener("mousedown", (ev) => {
      const act = ev.target.closest(".ff-empty-act");
      if (act) { ev.preventDefault(); hide(); box.dispatchEvent(new CustomEvent("ff:empty-action", { bubbles: true, detail: box.dataset.emptyAct || "" })); return; }
      const b = ev.target.closest(".ff-opt"); if (!b) return;
      ev.preventDefault();
      const v = b.getAttribute("data-v");
      if (multi) { if (chosen.indexOf(v) === -1) setVals(chosen.concat([v])); inp.value = ""; paint(); list.classList.remove("d-none"); placePop(list, inp, 5); }
      else { inp.value = v; setVal(v); hide(); }
    });
    inp.addEventListener("blur", () => setTimeout(hide, 140));
    inp.addEventListener("keydown", (e) => { if (e.key === "Escape") { hide(); inp.blur(); } });
    document.addEventListener("scroll", () => { if (!list.classList.contains("d-none")) placePop(list, inp, 5); }, true);
    window.addEventListener("resize", () => { if (!list.classList.contains("d-none")) placePop(list, inp, 5); });
    // الصفحة تقدر تحدّث الليستة بعد أي إضافة من غير ما تقفل النافذة
    box._ffSetItems = (arr) => { inp.setAttribute("data-list", (arr || []).filter(Boolean).join("|")); };
    box._ffRepaint = paint;
    if (multi) paintChips();
  });

  // ---------- منتقي التاريخ ----------
  root.querySelectorAll(".ff-date").forEach((box) => {
    const inp = box.querySelector(".ff-din"), pop = box.querySelector(".ff-cal");
    const view = new Date(); view.setDate(1);
    let sel = null;
    const today = new Date();
    function paint() {
      const y = view.getFullYear(), m = view.getMonth();
      const startDow = (new Date(y, m, 1).getDay() + 6) % 7;
      const days = new Date(y, m + 1, 0).getDate();
      let html = `<div class="ff-cal-h"><button type="button" data-nav="-12" title="Previous year">&laquo;</button><button type="button" data-nav="-1" title="Previous month">&lsaquo;</button><b>${MONTHS[m]} ${y}</b><button type="button" data-nav="1" title="Next month">&rsaquo;</button><button type="button" data-nav="12" title="Next year">&raquo;</button></div><div class="ff-cal-w">${["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => `<span>${d}</span>`).join("")}</div><div class="ff-cal-g">`;
      for (let i = 0; i < startDow; i++) html += "<span></span>";
      for (let d = 1; d <= days; d++) {
        let cls = "ff-cal-d";
        if (sel && sel.getFullYear() === y && sel.getMonth() === m && sel.getDate() === d) cls += " on";
        if (today.getFullYear() === y && today.getMonth() === m && today.getDate() === d) cls += " today";
        html += `<button type="button" class="${cls}" data-d="${d}">${d}</button>`;
      }
      pop.innerHTML = html + "</div>";
      pop.querySelectorAll("[data-nav]").forEach((b) => { b.onclick = () => { view.setMonth(view.getMonth() + parseInt(b.getAttribute("data-nav"), 10)); paint(); placePop(pop, inp, 6); }; });
      pop.querySelectorAll(".ff-cal-d").forEach((b) => { b.onclick = () => {
        sel = new Date(y, m, parseInt(b.getAttribute("data-d"), 10));
        inp.value = sel.getFullYear() + "-" + pad(sel.getMonth() + 1) + "-" + pad(sel.getDate());
        box.dataset.value = inp.value;
        pop.classList.add("d-none");
      }; });
    }
    function open() { paint(); pop.classList.remove("d-none"); placePop(pop, inp, 6); }
    inp.addEventListener("focus", open);
    inp.addEventListener("click", open);
    inp.addEventListener("blur", () => setTimeout(() => pop.classList.add("d-none"), 160));
    pop.addEventListener("mousedown", (ev) => ev.preventDefault());
    document.addEventListener("scroll", () => { if (!pop.classList.contains("d-none")) placePop(pop, inp, 6); }, true);
    window.addEventListener("resize", () => { if (!pop.classList.contains("d-none")) placePop(pop, inp, 6); });
  });
}

// قراءة قيم الحقول من نافذة
export const val = (w, sel) => { const e = w.querySelector(sel); return e ? (e.value || "").trim() : ""; };
export const pickVal = (w, sel) => { const e = w.querySelector(sel); return e ? (e.dataset.value || "").trim() : ""; };
export const pickVals = (w, sel) => { const e = w.querySelector(sel); if (!e) return []; try { return JSON.parse(e.dataset.values || "[]"); } catch (x) { return []; } };
export const setPick = (w, sel, v) => { const e = w.querySelector(sel); if (!e) return; const i = e.querySelector(".ff-in"); if (i) i.value = v || ""; e.dataset.value = v || ""; };
export const setPicks = (w, sel, arr) => { const e = w.querySelector(sel); if (!e) return; e.dataset.values = JSON.stringify(arr || []); const c = e.querySelector(".ff-chips"); if (c) c.innerHTML = (arr || []).map((v) => `<span class="ff-chip">${esc(v)}<b>&times;</b></span>`).join(""); };
