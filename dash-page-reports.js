import { managerOptions, managerValue, managerOfVisit } from "./shared-manager-roster.js";
import { dateLoc } from "./shared-i18n.js";
import { printReport as kitPrint, periodLine } from "./shared-reportkit.js";
import { state, visitsRange, plansRange, can } from "./dash-data.js";
import { plannedIn, doneKeySet, isDone, dateRange, summarize, byRep } from "./dash-analytics.js";
import { $, dataTable, exportXlsx, skeleton, empty, picker, bindPicker, whoRep, whoDoc, whoRepT, whoDocT } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, weekStartOf, addDays, pct, toDate, S } from "./shared-utils.js";
import { LOC_STATUS, VISIT_KIND, VISIT_TYPE } from "./shared-constants.js";
import { repsList, areasList, today, isReady, repOk } from "./dash-common.js";

const TYPES = {
  daily: "Daily report", weekly: "Weekly report", monthly: "Monthly report", rep: "Rep performance report", area: "Area performance report",
  mismatch: "Mismatch visits report", late: "Late visits report", doctors: "Visited doctors report", plan: "Planned vs done report"
};
const st = { type: "daily", date: today(), rep: "", area: "", manager: "" };
// التقارير المسموحة لهذا المستخدم من شاشة الصلاحيات
const allowedTypes = () => Object.keys(TYPES).filter((k) => can("reports", k));
const typesNow = () => { const L = allowedTypes(); return L.length ? L : Object.keys(TYPES); };

function range() {
  const d = st.date;
  if (st.type === "daily") return [d, d];
  if (st.type === "weekly") { const w = weekStartOf(d); return [w, addDays(w, 5)]; }
  if (st.type === "monthly") { const f = d.slice(0, 8) + "01", e = new Date(+d.slice(0, 4), +d.slice(5, 7), 0); return [f, `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, "0")}-${String(e.getDate()).padStart(2, "0")}`]; }
  const m = d.slice(0, 8) + "01"; return [m, d]; // بقية التقارير: من أول الشهر حتى التاريخ المختار
}
const vrow = v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area, VISIT_KIND[v.kind], VISIT_TYPE[v.visitType] || VISIT_TYPE.single, v.withManager || "—", LOC_STATUS[v.locationStatus]?.label, fmtDist(v.refDistance), (v.products || []).join(", "), v.notes];
const VH = ["Date", "Time", "Rep", "Doctor", "Area", "Type", "Single/Double", "Accompanying manager", "Location status", "Distance", "Products", "Notes"];

async function build() {
  const [from, to] = range(), t = today(), f = { rep: st.rep, area: st.area };
  const mgr = state.managers.find(m => managerValue(m) === st.manager);
  const base = await visitsRange(from, to);
  const vsAll = base;
  const vs = vsAll.filter(v => repOk(f, v) && (!f.area || v.area === f.area) && (!mgr || managerOfVisit(mgr, v)));
  if (mgr) return { from, to, parts: [{ name: "Visits", headers: VH, rows: vs.filter(v => st.type !== "mismatch" || v.locationStatus === "mismatch").map(vrow) }] };
  const plans = await plansRange(from, to);
  const reps = repsList();
  const repSummary = () => byRep(reps, plans, vsAll, from, to, t, f).map(x => [x.rep.name, x.planned, x.executed, x.rate + "%", x.visits, x.overdue, x.mismatch]);
  const RSH = ["Rep", "Planned", "Done", "Completion rate", "Total visits", "Late", "Mismatch"];
  switch (st.type) {
    case "daily": case "weekly": case "monthly":
      return { from, to, parts: [{ name: "Reps summary", headers: RSH, rows: repSummary() }, { name: "Visits", headers: VH, rows: vs.map(vrow) }] };
    case "rep": {
      const days = dateRange(from, to);
      return { from, to, parts: [{ name: "Daily performance", headers: ["Today", "Planned", "Done", "Percent", "Total visits", "Mismatch"], rows: days.map(d => { const s = summarize(plans, vsAll, d, d, t, f); return [d, s.planned, s.executed, s.rate + "%", s.visits.length, s.mismatch]; }) }, { name: "Visits", headers: VH, rows: vs.map(vrow) }] };
    }
    case "area": {
      const m = new Map(); vs.forEach(v => { const a = v.area || "Not set"; const o = m.get(a) || { v: 0, docs: new Set(), reps: new Set(), mm: 0 }; o.v++; o.docs.add(v.doctorId); o.reps.add(v.repId); if (v.locationStatus === "mismatch") o.mm++; m.set(a, o); });
      return { from, to, parts: [{ name: "Areas", headers: ["Area", "Visits count", "Doctors visited", "Reps count", "Mismatch", "Mismatch rate"], rows: [...m.entries()].sort((a, b) => b[1].v - a[1].v).map(([a, o]) => [a, o.v, o.docs.size, o.reps.size, o.mm, pct(o.mm, o.v) + "%"]) }] };
    }
    case "mismatch":
      return { from, to, parts: [{ name: "Mismatch", headers: [...VH.slice(0, 9), "Distance from clinic", "GPS accuracy (m)", "Notes"], rows: vs.filter(v => v.locationStatus === "mismatch").map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area, VISIT_KIND[v.kind], VISIT_TYPE[v.visitType] || VISIT_TYPE.single, v.withManager || "—", "Mismatch", fmtDist(v.refDistance), v.accuracy, v.notes]) }] };
    case "late": {
      const done = doneKeySet(vsAll), items = plannedIn(plans, from, to, f).filter(i => i.dayKey < t && !isDone(i, done));
      return { from, to, parts: [{ name: "Missed visits not done", headers: ["Plan date", "Rep", "Doctor", "Area", "Days late"], rows: items.map(i => [i.dayKey, i.repName, i.doctorName, i.area, Math.round((new Date(t) - new Date(i.dayKey)) / 864e5)]) },
        { name: "Visits done late", headers: VH, rows: vs.filter(v => v.kind === "late").map(vrow) }] };
    }
    case "doctors": {
      const m = new Map(); vs.forEach(v => { const o = m.get(v.doctorId) || { v, n: 0 }; o.n++; if ((v.deviceTime || "") > (o.v.deviceTime || "")) o.v = v; m.set(v.doctorId, o); });
      const notVisited = [...state.doctors.values()].filter(d => !m.has(d.id) && repOk(f, d) && (!f.area || d.area === f.area));
      return { from, to, parts: [{ name: "Visited", headers: ["Doctor", "Specialty", "Area", "Rep", "Visits count", "Last visit"], rows: [...m.values()].map(o => [o.v.doctorName, o.v.specialty || "", o.v.area, o.v.repName, o.n, o.v.dayKey]) },
        { name: "Not visited", headers: ["Doctor", "Specialty", "Area", "Rep"], rows: notVisited.map(d => [d.name, d.specialty || "", d.area, state.reps.get(d.repId)?.name || d.repName || "Unassigned"]) }] };
    }
    case "plan": {
      const done = doneKeySet(vsAll), items = plannedIn(plans, from, to, f);
      const vOf = new Map(); vsAll.forEach(v => { if (v.planDate) vOf.set(v.repId + "|" + v.planDate + "|" + v.doctorId, v); });
      return { from, to, parts: [{ name: "Planned vs done", headers: ["Plan date", "Rep", "Doctor", "Area", "Status", "Done at", "Location status"],
        rows: items.sort((a, b) => S(a.dayKey).localeCompare(S(b.dayKey))).map(i => { const v = vOf.get(i.repId + "|" + i.dayKey + "|" + i.doctorId); return [i.dayKey, i.repName, i.doctorName, i.area, v ? (v.kind === "late" ? "Done late" : "Done") : i.dayKey < t ? "Not done (late)" : i.dayKey === t ? "Today" : "Upcoming", v ? fmtTime(v.deviceTime) : "—", v ? LOC_STATUS[v.locationStatus]?.label : "—"]; }) },
        { name: "Reps summary", headers: RSH, rows: repSummary() }] };
    }
  }
}

function refreshManagerFilter(host) {
  const mode = ["daily", "weekly", "monthly", "rep", "area", "mismatch"].includes(st.type);
  const el = $("#rp-m", host);
  if (!el) return;
  el.closest("[data-manager-filter]").hidden = !mode;
  if (!mode || !state.managers.some(m => managerValue(m) === st.manager)) st.manager = "";
  const html = managerOptions(state.managers, st.manager);
  if (el.dataset.roster !== html) { el.innerHTML = html; el.dataset.roster = html; }
  el.value = st.manager;
}

export default {
  title: "Reports center",
  async render(host) {
    if (!isReady("reps", "doctors")) { host.innerHTML = skeleton(2); return; }
    if (host.dataset.built === "1" && host.querySelector("#rp-out")) { refreshManagerFilter(host); return; } // لا نعيد رسم التقرير مع كل تحديث للبيانات
    if (!typesNow().includes(st.type)) st.type = typesNow()[0];
    host.dataset.built = "1";
    host.innerHTML = `<div class="card-x"><div class="filters">
      <div style="flex:2"><label>Report type</label><select id="rp-t" class="form-select">${typesNow().map((k) => `<option value="${k}" ${st.type === k ? "selected" : ""}>${TYPES[k]}</option>`).join("")}</select></div>
      <div><label>Date</label><input type="date" id="rp-d" class="form-control" value="${st.date}"></div>
      <div><label>Rep</label>${picker({ id: "rp-r", allLabel: "All", value: st.rep || "", placeholder: "Type a rep name", items: repsList().map(r => ({ v: r.id, label: r.name, sub: [r.code, r.area].filter(Boolean).join(" · ") })) })}</div>
      <div><label>Area</label><select id="rp-a" class="form-select"><option value="">All</option>${areasList().map(a => `<option ${st.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></div>
      <div data-manager-filter><label for="rp-m">Accompanying manager</label><select id="rp-m" class="form-select"></select></div>
      <div style="flex:none"><button class="btn btn-gold px-4" id="rp-go"><i class="bi bi-bar-chart ms-1"></i> View report</button></div></div>
      <div class="small text-secondary mt-2" id="rp-hint"></div></div><div id="rp-out">${empty("bi-file-earmark-bar-graph", "Choose a report type then press View report")}</div>`;
    const hint = () => { const [a, b] = range(); $("#rp-hint", host).textContent = `Period: ${a} to ${b}`; };
    hint(); refreshManagerFilter(host);
    $("#rp-m", host).onchange = e => { st.manager = e.target.value; };
    ["rp-t", "rp-d", "rp-a"].forEach(id => $("#" + id, host).onchange = () => { st.type = $("#rp-t", host).value; st.date = $("#rp-d", host).value || st.date; st.rep = $("#rp-r", host).value; st.area = $("#rp-a", host).value; refreshManagerFilter(host); hint(); });
    bindPicker(host, "rp-r", v => { st.rep = v; hint(); });
    $("#rp-go", host).onclick = async () => {
      const out = $("#rp-out", host); out.innerHTML = skeleton(2);
      try {
        const rep = await build();
        out.innerHTML = `<div class="card-x"><div class="d-flex justify-content-between align-items-center mb-3"><h6 class="mb-0">${TYPES[st.type]} <small class="text-secondary">(${rep.from} to ${rep.to})</small></h6>
          <div class="d-flex gap-2 no-print">${can("actions", "print") ? `<button class="btn btn-soft" id="rp-print"><i class="bi bi-printer ms-1"></i> Print A4</button>` : ""}${can("actions", "export") ? `<button class="btn btn-navy" id="rp-x"><i class="bi bi-file-earmark-excel ms-1"></i> Export Excel</button>` : ""}</div></div>
          ${rep.parts.map((p, i) => `<h6 class="mt-3">${p.name} <span class="badge-soft b-navy">${p.rows.length}</span></h6><div id="rp-p${i}"></div>`).join("")}</div>`;
        const WHO = { "Rep": "rep", "Doctor": "doc" };
        rep.parts.forEach((p, i) => dataTable($("#rp-p" + i, out), p.headers.map((h, c) => ({ t: h, render: r => { const k = WHO[h], v = r[c] ?? ""; if (k === "rep" && v) return whoRepT(v); if (k === "doc" && v) return whoDocT(v); return esc(v); }, val: r => r[c] })), p.rows, { pageSize: 30 }));
        const xb = $("#rp-x", out); if (xb) xb.onclick = () => exportXlsx(`${TYPES[st.type]}-${rep.from}.xlsx`, rep.parts);
        const pb = $("#rp-print", out); if (pb) pb.onclick = () => kitPrint({ title: TYPES[st.type], meta: [periodLine(rep.from, rep.to)], parts: rep.parts, brand: state.branding });
      } catch (e) { out.innerHTML = `<div class="alert alert-danger">Could not prepare the report: ${esc(e.message)}</div>`; }
    };
  }
};
