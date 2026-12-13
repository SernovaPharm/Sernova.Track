// Planning — Visits Plans: the weekly plan list, and the plan screen (week grid Saturday → Thursday).
// Data: plans/{repId}_{weekStart} (the collection the rep app already writes). Manager screens only.
import { db } from "./shared-firebase-config.js";
import { collection, doc, getDocs, query, where, updateDoc, deleteDoc, serverTimestamp } from "./shared-fb.js";
import { ff, onFF, ffReady, ffError } from "./shared-ff.js";
import { $, $$, toast, confirmBox, skeleton, empty, dataTable, modal } from "./dash-ui.js";
import { esc, weekStartOf, addDays, fmtShortDate, fmtTime, toDate, planDayKey } from "./shared-utils.js";
import { dateLoc } from "./shared-i18n.js";
import { DAYS } from "./shared-constants.js";
import { state, subscribe, notifyRep, dropNotifsFor } from "./dash-data.js";

const S = (v) => (v == null ? "" : String(v));
// الحذف والتعديل للمدير العام (admin) بس — المشرف (sub-manager) له الاعتماد والرفض فقط
const isAdmin = () => state.me?.role !== "supervisor";
const nc = (v) => S(v).trim().toUpperCase();
const DAY_EN = { sat: "Saturday", sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday" };
// v2.16: بنقرأ من مجموعة plans الموجودة أصلاً والمسموحة في القواعد اللي عند البشمهندس
// (المدير العام يقرأ ويعدّل — والإنشاء بيفضل على المندوب)، فمفيش حاجة تتنشر في Firebase.
const COL = "plans";

const STATUS = {
  approved: { t: "Approved", c: "b-success" },
  submitted: { t: "Awaiting approval", c: "b-gold" },
  draft: { t: "Draft at rep", c: "b-secondary" },
  none: { t: "Not submitted", c: "b-danger" },
};
const fmtDT = (ts) => { const d = toDate(ts); return d ? `${d.toLocaleDateString(dateLoc(), { day: "numeric", month: "short" })}, ${fmtTime(ts)}` : "—"; };
const stOf = (p) => (p && STATUS[S(p.status)]) || STATUS.none;
const badge = (p) => { const s = stOf(p); return `<span class="badge-soft ${s.c}">${s.t}</span>`; };

const dayOf = (p, k) => (p && p.days && p.days[k]) || null;
const num = (v) => { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; };
// خطة المندوب بتتخزن كـ days[sat] = [ {doctorId, doctorName...}, ... ]، وبنقبل كمان شكل العدّادات لو ظهر
const dayVisits = (d) => (Array.isArray(d) ? d.length : (d ? num(d.amVisits) + num(d.pmVisits) : 0));
const visitsOf = (p) => DAYS.reduce((n, d) => n + dayVisits(dayOf(p, d.key)), 0);
const hasPlan = (p) => !!p && DAYS.some((d) => { const v = dayOf(p, d.key); return Array.isArray(v) ? v.length > 0 : !!v; });
// يوم مكتمل = كل شفت فيه زيارات ليه وقت بداية ونهاية. يوم فيه زيارات من غير وقت = مستني.
const dayState = (d) => {
  if (!d) return "none";
  if (Array.isArray(d)) return d.length ? "ok" : "none";
  const amP = num(d.amVisits) > 0 || S(d.amStart) || S(d.amEnd);
  const pmP = num(d.pmVisits) > 0 || S(d.pmStart) || S(d.pmEnd);
  if (!amP && !pmP) return "none";
  const okAM = !amP || (S(d.amStart) && S(d.amEnd));
  const okPM = !pmP || (S(d.pmStart) && S(d.pmEnd));
  return okAM && okPM ? "ok" : "pend";
};
const confirmedDays = (p) => DAYS.filter((d) => dayState(dayOf(p, d.key)) === "ok").length;
const pendingDays = (p) => DAYS.filter((d) => dayState(dayOf(p, d.key)) === "pend").length;

/* ---- اعتماد أو رفض جزء من الخطة: أيام كاملة أو زيارات محددة ---- */
const planVisitKeys = (plan) => DAYS.flatMap((d) => {
  const list = dayOf(plan, d.key);
  return Array.isArray(list) ? list.map((x) => ({ day: d.key, id: S(x.doctorId) })) : [];
});
function approvePatch(plan, { days = [], visits = [] } = {}) {
  const ad = new Set([...(plan.approvedDays || []), ...days]);
  const av = new Set([...(plan.approvedVisitIds || []), ...visits]);
  const map = { ...(plan.approvedVisits || {}) };
  let approved = 0;
  DAYS.forEach((d) => {
    const list = dayOf(plan, d.key);
    if (!Array.isArray(list) || !list.length) return;
    const keep = list.map((x) => S(x.doctorId)).filter((id) => ad.has(d.key) || av.has(`${d.key}|${id}`));
    approved += keep.length;
    if (keep.length) map[d.key] = keep; else delete map[d.key];
  });
  const total = planVisitKeys(plan).length, all = total > 0 && approved >= total;
  return {
    patch: {
      approvedDays: [...ad], approvedVisitIds: [...av], approvedVisits: Object.keys(map).length ? map : null,
      status: all ? "approved" : "submitted", partiallyApproved: !all && approved > 0, approvedCount: approved,
      approvedAt: serverTimestamp(), approvedBy: state.uid || ""
    },
    approved, total, all
  };
}
function rejectPatch(plan, { days = [], visits = [] } = {}) {
  const rd = new Set([...(plan.rejectedDays || []), ...days]);
  const rv = new Set([...(plan.rejectedVisitIds || []), ...visits]);
  const ad = new Set((plan.approvedDays || []).filter((k) => !rd.has(k)));
  const av = new Set((plan.approvedVisitIds || []).filter((k) => !rv.has(k)));
  const map = { ...(plan.approvedVisits || {}) };
  rd.forEach((k) => { delete map[k]; });
  rv.forEach((k) => {
    const [d, id] = k.split("|");
    if (map[d]) { map[d] = map[d].filter((x) => x !== id); if (!map[d].length) delete map[d]; }
  });
  let approved = 0;
  DAYS.forEach((d) => {
    const list = dayOf(plan, d.key);
    if (!Array.isArray(list)) return;
    approved += list.filter((x) => ad.has(d.key) || av.has(`${d.key}|${S(x.doctorId)}`)).length;
  });
  return {
    rejectedDays: [...rd], rejectedVisitIds: [...rv], approvedDays: [...ad], approvedVisitIds: [...av],
    approvedVisits: Object.keys(map).length ? map : null, status: "draft",
    partiallyApproved: approved > 0, approvedCount: approved, reopenedAt: serverTimestamp(), reopenedBy: state.uid || ""
  };
}

let ws = weekStartOf();
let plans = new Map(); // repId -> plan
let loaded = false;
let loadErr = null;
let busy = false;

async function loadWeek(week) {
  const s = await getDocs(query(collection(db, COL), where("weekStart", "==", week)));
  const m = new Map();
  s.docs.forEach((d) => { const v = { id: d.id, ...d.data() }; m.set(S(v.repId), v); });
  return m;
}

// employee record + its login account + this week's plan
const rows = () => (ff.employees || []).map((e) => {
  const rep = [...state.reps.values()].find((r) => nc(r.code) && nc(r.code) === nc(e.code)) || null;
  return { e, rep, plan: rep ? plans.get(S(rep.id)) || null : null };
});

const empById = (id) => (ff.employees || []).find((x) => x.id === id) || null;

function shellButtons() {
  return `<div class="d-flex align-items-center gap-2">
      <button class="btn btn-soft btn-sm" data-wk="-1" title="Previous week"><i class="bi bi-chevron-left"></i></button>
      <b class="plan-wk">${esc(fmtShortDate(ws))} – ${esc(fmtShortDate(addDays(ws, 5)))}</b>
      <button class="btn btn-soft btn-sm" data-wk="1" title="Next week"><i class="bi bi-chevron-right"></i></button>
      <button class="btn btn-soft btn-sm" data-wk="0">This week</button>
    </div>`;
}

function bindWeek(host) {
  $$("[data-wk]", host).forEach((b) => {
    b.onclick = async () => {
      const n = Number(b.dataset.wk);
      ws = n === 0 ? weekStartOf() : addDays(ws, n * 7);
      await reload(host);
    };
  });
}

async function reload(host) {
  loaded = false; loadErr = null;
  draw(host);
  try { plans = await loadWeek(ws); } catch (e) { loadErr = e; try { console.warn("plans load failed:", (e && (e.code || e.message)) || e); } catch (x) {} }
  loaded = true;
  draw(host);
}

/* ===================== list ===================== */
function drawList(host, arg) {
  if (!ffReady("employees")) { host.innerHTML = skeleton(4); return; }
  const list = rows();
  const withPlan = list.filter((x) => hasPlan(x.plan));
  const approved = list.filter((x) => S(x.plan?.status) === "approved").length;
  const waiting = list.filter((x) => S(x.plan?.status) === "submitted").length;
  const missing = list.length - withPlan.length;

  host.innerHTML = `
  ${loadErr ? `<div class="alert alert-warning py-2 small d-flex align-items-center justify-content-between gap-2"><span>This week's plans could not be loaded. Check the connection and try again.</span><button class="btn btn-soft btn-sm" id="bp-retry">Try again</button></div>` : ""}
  <div class="row g-3 mb-3">
    <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-calendar-week"></i></div><div><b>${withPlan.length}</b><span>Plans this week</span></div></div></div>
    <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-check2-circle"></i></div><div><b>${approved}</b><span>Approved</span></div></div></div>
    <div class="col-6 col-lg-3"><div class="kpi gd"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div><b>${waiting}</b><span>Awaiting approval</span></div></div></div>
    <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-exclamation-circle"></i></div><div><b>${missing}</b><span>No plan yet</span></div></div></div>
  </div>
  <div class="card-x">
    <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
      ${shellButtons()}
      <button class="btn btn-soft btn-sm" id="bp-approve-days" disabled title="Tick the days you approve, then press here"><i class="bi bi-check2-square ms-1"></i> Approve selected days</button>
      <span class="small text-secondary">${approved} of ${list.length} plans approved</span>
    </div>
    <div id="bp-tbl"></div>
  </div>`;
  bindWeek(host);
  const rb = $("#bp-retry", host); if (rb) rb.onclick = async () => { rb.disabled = true; await reload(host); };

  if (!list.length) {
    $("#bp-tbl", host).innerHTML = empty("bi-person-badge", "No employee records yet. Add them in Field Force → Employees.");
    return;
  }
  if (!loaded) { $("#bp-tbl", host).innerHTML = skeleton(2); return; }

  dataTable($("#bp-tbl", host), [
    { t: "Employee", render: (x) => `<b>${esc(x.e.name || "—")}</b><div class="hint">${esc(x.e.code || "")}</div>`, val: (x) => S(x.e.name) },
    { t: "Job title", render: (x) => esc(x.e.title || "—"), val: (x) => S(x.e.title) },
    { t: "Manager", render: (x) => esc(x.e.manager || "—"), val: (x) => S(x.e.manager) },
    // عمود لكل يوم فيه تشيك بوكس: اعتماد أيام محددة من الجدول نفسه
    ...DAYS.map((d, i) => {
      const dk = planDayKey(ws, i);
      return {
        t: `${(DAY_EN[d.key] || d.key).slice(0, 3)} <span class="hint">${esc(dk.slice(8))}</span>`, cls: "plan-day-col",
        render: (x) => {
          const list2 = dayOf(x.plan, d.key);
          const n = Array.isArray(list2) ? list2.length : 0;
          if (!x.plan || !n) return '<span class="text-secondary">—</span>';
          const apprIds = x.plan.approvedVisits?.[d.key] || [];
          const all = (x.plan.approvedDays || []).includes(d.key) || apprIds.length >= n;
          const can = ["submitted", "approved"].includes(S(x.plan.status));
          const back = (x.plan.rejectedDays || []).includes(d.key);
          const title = `${n} visit${n === 1 ? "" : "s"}${all ? " · approved" : ""}${back ? " · returned for editing" : ""}`;
          return `<input type="checkbox" class="plan-day-ck" data-plan="${esc(x.plan.id)}" data-day="${esc(d.key)}" data-rep="${esc(x.rep?.id || "")}" ${all ? "checked" : ""} ${can ? "" : "disabled"} title="${esc(title)}" aria-label="Approve ${esc(DAY_EN[d.key] || d.key)}">`;
        }
      };
    }),
    { t: "Status", render: (x) => badge(x.plan), val: (x) => S(x.plan?.status || "none") },
    { t: "Visits count", render: (x) => (hasPlan(x.plan) ? `<b>${visitsOf(x.plan)}</b>` : "—"), val: (x) => visitsOf(x.plan) },
    { t: "Submitted at", render: (x) => esc(fmtDT(x.plan?.submittedAt)), val: (x) => toDate(x.plan?.submittedAt)?.getTime() || 0 },
    { t: "", cls: "text-end", render: (x) => `<div class="rq-act"><button class="btn btn-soft btn-sm" data-view="${esc(x.e.id)}"><i class="bi bi-eye"></i> View</button>${x.plan && isAdmin() ? `<button class="btn btn-soft btn-sm rq-rej" data-delplan="${esc(x.plan.id)}" title="Delete plan"><i class="bi bi-trash"></i></button>` : ""}</div>` },
  ], list, { pageSize: 50 });

  // اعتماد أيام محددة من الجدول مباشرة
  const dayCks = () => $$(".plan-day-ck", host);
  const bulk = $("#bp-approve-days", host);
  const syncBulk = () => {
    if (!bulk) return;
    const n = dayCks().filter((c) => c.checked).length;
    bulk.disabled = !n;
    bulk.textContent = n ? `Approve ${n} selected day${n === 1 ? "" : "s"}` : "Approve selected days";
  };
  $("#bp-tbl", host).addEventListener("change", (e) => { if (e.target.closest(".plan-day-ck")) syncBulk(); });
  if (bulk) bulk.onclick = async () => {
    const picked = dayCks().filter((c) => c.checked);
    if (!picked.length) return;
    const byPlan = new Map();
    picked.forEach((c) => {
      if (!byPlan.has(c.dataset.plan)) byPlan.set(c.dataset.plan, { days: new Set(), rep: c.dataset.rep });
      byPlan.get(c.dataset.plan).days.add(c.dataset.day);
    });
    const label = `Approve ${picked.length} day${picked.length === 1 ? "" : "s"} in ${byPlan.size} plan${byPlan.size === 1 ? "" : "s"}`;
    if (!(await confirmBox(`${label}? The reps get a notification with what was approved.`, "Approve selected days"))) return;
    let done = 0;
    for (const [pid, info] of byPlan) {
      const row = list.find((x) => S(x.plan?.id) === S(pid));
      if (!row) continue;
      const res = approvePatch(row.plan, { days: [...info.days] });
      try {
        await updateDoc(doc(db, COL, pid), res.patch);
        if (info.rep) {
          const what = [...info.days].map((k) => DAY_EN[k] || k).join(", ");
          await notifyRep(info.rep, `The manager approved ${what} in your plan for week ${ws}.`, "plan").catch(() => {});
        }
        done++;
      } catch (e) { toast(e.message || String(e), "err"); }
    }
    if (done) toast(`${done} plan${done === 1 ? "" : "s"} updated`, "ok");
    await reload(host);
  };
  $$("[data-view]", host).forEach((b) => { b.onclick = () => { location.hash = `#/b-plans/${b.dataset.view}`; }; });
  $$("[data-delplan]", host).forEach((b) => {
    b.onclick = async () => {
      if (!(await confirmBox("Delete this week's plan? The rep will have to submit it again.", "Delete", true))) return;
      try { await deleteDoc(doc(db, COL, b.dataset.delplan)); await dropNotifsFor({ planId: b.dataset.delplan }); toast("Plan deleted", "ok"); await reload(host); }
      catch (e) { toast(e.message || String(e), "err"); }
    };
  });
}

/* ===================== plan screen ===================== */
// خطة بنظام قائمة أطباء اليوم (الشكل اللي المندوب بيحفظه فعلاً)
function arrSlotHtml(list, dayKey) {
  const n = list.length;
  const names = list.slice(0, 5).map((x) => S(x.doctorName || x.name || "")).filter(Boolean);
  const st = n ? `<div class="ws-st ok"><i class="bi bi-check-circle-fill"></i> Planned</div>` : `<div class="ws-st none"><i class="bi bi-dash-circle"></i> No plan</div>`;
  return `<div class="wslot${n ? "" : " empty"}">
    <div class="ws-top"><span class="ws-p">DAY</span></div>
    ${n ? `<div class="ws-cnt">${n} <small>${n === 1 ? "visit" : "visits"}</small></div>` : ""}
    ${names.length ? `<div class="ws-se" style="flex-direction:column;gap:2px;align-items:flex-start">${list.slice(0, 5).map((x) => `<span class="plan-doc"><span style="font-size:.72rem;color:var(--title);font-weight:700">${esc(x.doctorName || x.name || "")}</span>${isAdmin() ? `<button type="button" class="btn btn-soft btn-sm plan-mini-x" data-rmdoc="${esc(dayKey)}|${esc(x.doctorId)}" title="Remove this doctor from the plan"><i class="bi bi-x"></i></button>` : ""}</span>`).join("")}${n > 5 ? `<span>+${n - 5} more</span>` : ""}</div>` : ""}
    ${st}</div>`;
}
const dayCell = (d, shifts, dayKey) => {
  const visits = Array.isArray(d) ? d : [];
  // يوم فاضي: بلوك قصير بدل شفتين فاضيين — عشان الأيام تبان مختلفة عن بعضها
  if (!visits.length && !Object.values(shifts || {}).some((f) => f && (f.startTime || f.startPoint))) {
    return `<div class="wslot empty"><div class="ws-st none"><i class="bi bi-dash-circle"></i> No plan for this day</div></div>`;
  }
  const unassigned = visits.filter(x => x.shift !== "AM" && x.shift !== "PM");
  return ["AM", "PM"].map(label => {
    const prefix = label.toLowerCase();
    const legacy = Array.isArray(d) ? {} : { startTime: d?.[prefix + "Start"], startPoint: d?.[prefix + "StartPoint"] };
    const fields = shifts?.[label] || legacy;
    const list = visits.filter(x => x.shift === label);
    return slotHtml(label, fields, list, num(Array.isArray(d) ? 0 : d?.[prefix + "Visits"]), dayKey);
  }).join("") + (unassigned.length ? arrSlotHtml(unassigned, dayKey) : "");
};

function slotHtml(label, fields, visits, legacyCount, dayKey) {
  const n = visits.length || legacyCount;
  const planned = n || Object.values(fields).some(Boolean);
  return `<div class="wslot${planned ? "" : " empty"}">
    <div class="ws-top"><span class="ws-p">${label}</span><b>${n} <small>${n === 1 ? "visit" : "visits"}</small></b></div>
    <div class="ws-se" style="flex-direction:column;align-items:flex-start;gap:.28rem">
      ${[["Start time", "startTime"], ["Start point", "startPoint"]].map(([name, key]) => `<span>${name}: <b>${esc(fields[key] || "—")}</b></span>`).join("")}
      ${visits.map(x => `<span class="plan-doc"><span>${esc(x.doctorName || x.name || "")}</span>${isAdmin() ? `<button type="button" class="btn btn-soft btn-sm plan-mini-x" data-rmdoc="${esc(dayKey)}|${esc(x.doctorId)}" title="Remove this doctor from the plan"><i class="bi bi-x"></i></button>` : ""}</span>`).join("")}
    </div></div>`;
}

async function drawPlan(host, empId) {
  const e = empById(empId);
  if (!e) { location.hash = "#/b-plans"; return; }
  const rep = [...state.reps.values()].find((r) => nc(r.code) && nc(r.code) === nc(e.code)) || null;
  const plan = rep ? plans.get(S(rep.id)) || null : null;
  const ini = S(e.name).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
  const rejectedDays = new Set(plan?.rejectedDays || []);
  const rejectedVisits = new Set(plan?.rejectedVisitIds || []);
  // جدول اليوم: Status / Visits count / Submitted at / Approve or reject
  const dayStatus = (key) => {
    const list = dayOf(plan, key);
    const arr = Array.isArray(list) ? list : [];
    if (!arr.length) return null;
    const appr = arr.filter((x) => (plan.approvedDays || []).includes(key) || (plan.approvedVisits?.[key] || []).includes(S(x.doctorId))).length;
    if (rejectedDays.has(key)) return { t: "Returned for editing", c: "b-danger" };
    if (appr === arr.length) return { t: "Approved", c: "b-success" };
    if (appr > 0) return { t: `Partially approved (${appr}/${arr.length})`, c: "b-gold" };
    if (S(plan?.status) === "draft") return { t: "Draft at rep", c: "b-secondary" };
    return { t: "Awaiting approval", c: "b-gold" };
  };
  const canDecide = ["submitted", "approved"].includes(S(plan?.status));
  const dayTbl = `<table class="table table-sm plan-days-tbl mb-3"><thead><tr><th>Day</th><th>Status</th><th>Visits count</th><th>Submitted at</th>${canDecide ? '<th class="text-end">Approve or reject</th>' : ""}</tr></thead><tbody>${DAYS.map((d, i) => {
    const st2 = dayStatus(d.key); if (!st2) return "";
    const n = (dayOf(plan, d.key) || []).length;
    return `<tr><td><b>${esc(DAY_EN[d.key] || d.key)}</b> <small class="text-secondary">${esc(fmtShortDate(planDayKey(ws, i)))}</small></td>
      <td><span class="badge-soft ${st2.c}">${st2.t}</span></td><td>${n}</td><td>${esc(fmtDT(plan?.submittedAt))}</td>
      ${canDecide ? `<td class="text-end"><div class="plan-mini"><button class="btn btn-gold btn-sm" data-dayok="${d.key}"><i class="bi bi-check2"></i> Approve</button><button class="btn btn-soft btn-sm text-danger" data-dayno="${d.key}"><i class="bi bi-x"></i> Reject</button></div></td>` : ""}</tr>`;
  }).join("")}</tbody></table>`;
  const confirmed = confirmedDays(plan);
  const pending = pendingDays(plan);
  const total = visitsOf(plan);
  const st = stOf(plan);
  const selecting = S(plan?.status) === "submitted";
  const approvalFields = (key) => {
    const list = dayOf(plan, key);
    if (!Array.isArray(list) || !list.length || (!selecting && !plan?.approvedVisits)) return "";
    return `<div class="plan-review" data-review-day="${key}">${selecting ? `<label><input type="checkbox" class="form-check-input" data-review-all> Select whole day</label>` : ""}${list.map(x => `<div class="plan-review-row"><label><input type="checkbox" class="form-check-input" data-review-visit value="${esc(x.doctorId)}" ${selecting ? "" : "disabled"} ${!selecting && plan.approvedVisits[key]?.includes(x.doctorId) ? "checked" : ""}> ${esc(x.doctorName)}</label>${selecting ? `<button type="button" class="btn btn-soft btn-sm plan-mini-x" data-vno="${esc(key)}|${esc(x.doctorId)}" title="Reject this visit"><i class="bi bi-x"></i></button>` : ""}</div>`).join("")}</div>`;
  };

  host.innerHTML = `
  <a class="back-link" href="#/b-plans"><i class="bi bi-arrow-left"></i> Back to Visits Plans</a>
  <div class="rep-hero">
    <div class="rh-av"><div class="avatar-fb" style="width:66px;height:66px;font-size:1.3rem">${esc(ini || "?")}</div></div>
    <div class="rh-info">
      <div class="rh-name">${esc(e.name || "—")} <span class="badge-soft ${st.c}" style="font-size:.72rem">${st.t}</span></div>
      <div class="rh-meta">
        <span><i class="bi bi-upc"></i>${esc(e.code || "—")}</span>
        <span><i class="bi bi-person-badge"></i>${esc(e.title || "—")}</span>
        <span><i class="bi bi-diagram-3"></i>Manager: ${esc(e.manager || "—")}</span>
        <span><i class="bi bi-calendar-week"></i>${esc(fmtShortDate(ws))} – ${esc(fmtShortDate(addDays(ws, 5)))}</span>
      </div>
      <div class="rh-act">
        ${S(plan?.status) === "submitted" ? `<button class="btn btn-gold btn-sm" data-approve="${esc(plan.id)}"><i class="bi bi-check2-circle"></i> Approve plan</button>` : ""}
        ${["submitted", "approved"].includes(S(plan?.status)) ? `<button class="btn btn-soft btn-sm" data-reopen="${esc(plan.id)}"><i class="bi bi-arrow-counterclockwise"></i> ${plan.status === "submitted" ? "Return for editing" : "Reopen"}</button>` : ""}
        ${plan && isAdmin() ? `<button class="btn btn-soft btn-sm rq-rej" data-delplan2="${esc(plan.id)}"><i class="bi bi-trash"></i> Delete plan</button>` : ""}
        <button class="btn btn-soft btn-sm" data-back="1"><i class="bi bi-arrow-left"></i> All plans</button>
      </div>
    </div>
    <div class="rh-rate"><b>${total}</b><span>planned visits</span><small>${confirmed} of 6 days</small></div>
  </div>

  <div class="hero-kpis">
    <div class="mini"><span>Expected visits</span><b>${total}</b></div>
    <div class="mini"><span>Days confirmed</span><b style="color:var(--ok)">${confirmed}</b></div>
    <div class="mini"><span>Days pending</span><b style="color:var(--gold-ink)">${pendingDays(plan)}</b></div>
    <div class="mini"><span>Submitted at</span><b style="font-size:.95rem">${esc(fmtDT(plan?.submittedAt))}</b></div>
  </div>

  <div class="card-x">
    <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
      <h6 class="mb-0">Week grid · Saturday to Thursday</h6>
      <div class="legend"><span><i class="bi bi-check-circle-fill" style="color:var(--ok)"></i>Planned</span><span><i class="bi bi-clock-history" style="color:var(--gold-ink)"></i>Pending</span><span><i class="bi bi-dash-circle" style="color:var(--mut2)"></i>Empty</span></div>
    </div>
    ${dayTbl}
    <div class="wk">
      ${DAYS.map((d, i) => `<div class="wday"><div class="wday-h"><b>${esc(DAY_EN[d.key] || d.key)}</b><span>${esc(fmtShortDate(planDayKey(ws, i)))}</span>${plan && isAdmin() ? `<button type="button" class="btn btn-soft btn-sm plan-mini-x" data-editshift="${esc(d.key)}" title="Edit the AM/PM start time and start point"><i class="bi bi-pencil"></i></button>` : ""}</div>${dayCell(dayOf(plan, d.key), plan?.shifts?.[planDayKey(ws, i)], d.key)}${approvalFields(d.key)}</div>`).join("")}
    </div>
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3 pt-3" style="border-top:1px solid var(--line)">
      <div class="stat-line"><span>Total <b>${total} visits</b></span><span>Confirmed days <b>${confirmed}</b></span><span>Pending days <b>${pendingDays(plan)}</b></span></div>
      <div class="hint">${plan?.approvedAt ? `Approved ${esc(fmtDT(plan.approvedAt))}` : (hasPlan(plan) ? "Not approved yet" : "The rep has not submitted a plan for this week")}</div>
    </div>
  </div>`;

  $("[data-back]", host)?.addEventListener("click", () => { location.hash = "#/b-plans"; });
  $$('[data-review-day]', host).forEach(box => {
    const all = $('[data-review-all]', box), parts = $$('[data-review-visit]', box);
    if (!all) return;
    all.onchange = () => parts.forEach(p => { p.checked = all.checked; });
    parts.forEach(p => p.onchange = () => { all.checked = parts.every(x => x.checked); all.indeterminate = !all.checked && parts.some(x => x.checked); });
  });
  // اعتماد أو رفض أيام/زيارات محددة
  const doApprove = async (days = [], visits = [], label = "Approve") => {
    if (!plan) return toast("No plan to approve yet", "err");
    if (!days.length && !visits.length) return toast("Select a day or at least one visit first", "err");
    if (!(await confirmBox(`${label}? The rep gets a notification with what was approved.`, label))) return;
    const res = approvePatch(plan, { days, visits });
    busy = true;
    try {
      await updateDoc(doc(db, COL, plan.id), res.patch);
      if (rep) await notifyRep(S(rep.id), res.all
        ? `The manager approved your whole plan for week ${ws}.`
        : `The manager approved ${res.approved} of ${res.total} visits in your plan for week ${ws}.`, "plan").catch(() => {});
      toast(res.all ? "Whole plan approved" : `${res.approved} of ${res.total} visits approved`, "ok");
    } catch (x) { toast(x.message || String(x), "err"); }
    busy = false;
    await reload(host);
  };
  const doReject = async (days = [], visits = [], label = "Reject") => {
    if (!plan) return;
    if (!days.length && !visits.length) return toast("Select a day or at least one visit first", "err");
    if (!(await confirmBox(`${label}? It goes back to the rep for editing and they get a notification.`, label, true))) return;
    busy = true;
    try {
      await updateDoc(doc(db, COL, plan.id), rejectPatch(plan, { days, visits }));
      const what = days.length ? days.map((k) => DAY_EN[k] || k).join(", ") : `${visits.length} visit${visits.length === 1 ? "" : "s"}`;
      if (rep) await notifyRep(S(rep.id), `The manager returned ${what} in your plan for week ${ws} for editing. Fix it and resend.`, "plan").catch(() => {});
      toast("Returned to the rep for editing", "ok");
    } catch (x) { toast(x.message || String(x), "err"); }
    busy = false;
    await reload(host);
  };
  $("[data-approve]", host)?.addEventListener("click", async () => {
    if (busy) return;
    const days = [], visits = [];
    $$("[data-review-day]", host).forEach((box) => {
      const parts = $$("[data-review-visit]", box);
      if (!parts.length) return;
      if ($("[data-review-all]", box)?.checked || parts.every((p) => p.checked)) days.push(box.dataset.reviewDay);
      else parts.filter((p) => p.checked).forEach((p) => visits.push(`${box.dataset.reviewDay}|${p.value}`));
    });
    if (!days.length && !visits.length) return toast("Select a day or at least one visit to approve.", "err");
    await doApprove(days, visits, "Approve selected");
  });
  // تعديل الخطة: شيل دكتور من يوم، أو عدّل وقت ونقطة بداية الشفتات
  $$("[data-rmdoc]", host).forEach((b) => {
    b.onclick = async () => {
      if (!plan) return;
      if (S(plan.status) === "approved") return toast("Reopen the plan before editing it.", "err");
      const [dk, docId] = String(b.dataset.rmdoc).split("|");
      const list = (dayOf(plan, dk) || []).filter((x) => S(x.doctorId) !== docId);
      if (!(await confirmBox("Remove this doctor from the plan for that day?", "Remove", true))) return;
      try {
        await updateDoc(doc(db, COL, plan.id), { days: { ...(plan.days || {}), [dk]: list }, updatedAt: serverTimestamp() });
        toast("Removed from the plan", "ok");
        await reload(host);
      } catch (x) { toast(x.message || String(x), "err"); }
    };
  });
  $$("[data-editshift]", host).forEach((b) => {
    b.onclick = () => {
      if (!plan) return;
      const dk = b.dataset.editshift;
      const dkDate = planDayKey(ws, DAYS.findIndex((d) => d.key === dk));
      const cur = plan.shifts?.[dkDate] || {};
      const row2 = (sh) => `<div class="row g-2 mb-2"><div class="col-12"><div class="form-sec">${sh}</div></div>
        <div class="col-6"><label class="form-label small">Start time</label><input class="form-control" id="sh-${sh}-time" placeholder="09:00" maxlength="10" value="${esc(cur?.[sh]?.startTime || "")}"></div>
        <div class="col-6"><label class="form-label small">Start point</label><input class="form-control" id="sh-${sh}-point" maxlength="160" value="${esc(cur?.[sh]?.startPoint || "")}"></div></div>`;
      modal(`Edit ${esc(DAY_EN[dk] || dk)} start`, `${row2("AM")}${row2("PM")}`, {
        footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-3" id="sh-save">Save</button>`,
        onMount: (w, api) => {
          $("#sh-save", w).onclick = async () => {
            const val = (sh, k) => ($(`#sh-${sh}-${k}`, w).value || "").trim();
            const shifts = { ...(plan.shifts || {}) };
            shifts[dkDate] = { AM: { startTime: val("AM", "time"), startPoint: val("AM", "point") }, PM: { startTime: val("PM", "time"), startPoint: val("PM", "point") } };
            const btn = $("#sh-save", w); btn.disabled = true;
            try { await updateDoc(doc(db, COL, plan.id), { shifts, updatedAt: serverTimestamp() }); api.close(); toast("Start time saved", "ok"); await reload(host); }
            catch (x) { btn.disabled = false; toast(x.message || String(x), "err"); }
          };
        }
      });
    };
  });
  $$("[data-dayok]", host).forEach((b) => { b.onclick = () => doApprove([b.dataset.dayok], [], "Approve this day"); });
  $$("[data-dayno]", host).forEach((b) => { b.onclick = () => doReject([b.dataset.dayno], [], "Reject this day"); });
  $$("[data-vno]", host).forEach((b) => { b.onclick = () => doReject([], [b.dataset.vno], "Reject this visit"); });
  $("[data-delplan2]", host)?.addEventListener("click", async () => {
    if (!(await confirmBox("Delete this week's plan? The rep will have to submit it again.", "Delete", true))) return;
    try { await deleteDoc(doc(db, COL, plan.id)); await dropNotifsFor({ planId: plan.id }); toast("Plan deleted", "ok"); location.hash = "#/b-plans"; }
    catch (e) { toast(e.message || String(e), "err"); }
  });
  $("[data-reopen]", host)?.addEventListener("click", async () => {
    if (busy) return;
    const action = plan.status === "submitted" ? "Return" : "Reopen";
    if (!(await confirmBox(`${action} ${esc(e.name)}'s plan for editing? It goes back to the rep.`, action))) return;
    busy = true;
    try { await updateDoc(doc(db, COL, plan.id), { status: "draft", approvedVisits: null, reopenedAt: serverTimestamp(), reopenedBy: state.uid || "" }); plans.set(S(rep.id), { ...plan, status: "draft", approvedVisits: null }); toast(action === "Return" ? "Plan returned for editing" : "Plan reopened", "ok"); }
    catch (x) { toast(x.message || String(x), "err"); }
    busy = false; drawPlan(host, empId);
  });
}

/* ===================== page ===================== */
let cur = { host: null, arg: undefined };
function draw() {
  if (!cur.host?.isConnected) return;
  if (cur.arg) drawPlan(cur.host, cur.arg); else drawList(cur.host, cur.arg);
}

// سجلّات Field Force وحسابات الدخول بتوصل بعد فتح الصفحة — نعيد الرسم لما تتحدّث
onFF(() => draw());
subscribe(() => { if (cur.host && !cur.arg) draw(); });

export default {
  title: "Visits Plans",
  destroy() { cur = { host: null, arg: undefined }; },
  render(host, arg) {
    if (arg && cur.host === host && cur.arg === arg && host.querySelector(".wk")) return;
    cur = { host, arg };
    if (!ws) ws = weekStartOf();
    draw();   // v2.16: لازم نرسم فورًا حتى لو البيانات محمّلة، وإلا شاشة الخطة تفتح فاضية
    if (!arg || !loaded) {
      loadWeek(ws).then((m) => { plans = m; loaded = true; loadErr = null; draw(); })
        .catch((e) => { loadErr = e; loaded = true; draw(); });
    }
  },
};
