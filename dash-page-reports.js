import { dateLoc } from "./shared-i18n.js";
import { state, visitsRange, plansRange, can } from "./dash-data.js";
import { plannedIn, doneKeySet, isDone, dateRange, summarize, byRep } from "./dash-analytics.js";
import { $, dataTable, exportXlsx, skeleton, empty } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, weekStartOf, addDays, pct, toDate, S } from "./shared-utils.js";
import { LOC_STATUS, VISIT_KIND, VISIT_TYPE } from "./shared-constants.js";
import { repsList, areasList, today, isReady } from "./dash-common.js";

const TYPES = {
  daily: "تقرير يومي", weekly: "تقرير أسبوعي", monthly: "تقرير شهري", rep: "تقرير أداء مندوب", area: "تقرير أداء منطقة",
  mismatch: "تقرير الزيارات غير المطابقة", late: "تقرير الزيارات المتأخرة", doctors: "تقرير الأطباء الذين تمت زيارتهم", plan: "تقرير مقارنة المخطط والمنفذ"
};
const st = { type: "daily", date: today(), rep: "", area: "" };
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
const vrow = v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area, VISIT_KIND[v.kind], VISIT_TYPE[v.visitType] || VISIT_TYPE.single, v.withManager || "—", LOC_STATUS[v.locationStatus]?.label, fmtDist(v.refDistance), (v.products || []).join("، "), v.notes];
const VH = ["التاريخ", "الوقت", "المندوب", "الطبيب", "المنطقة", "النوع", "فردية/مزدوجة", "المدير المرافق", "حالة الموقع", "المسافة", "المنتجات", "الملاحظات"];

async function build() {
  const [from, to] = range(), t = today(), f = { rep: st.rep, area: st.area };
  const vsAll = await visitsRange(from, to);
  const vs = vsAll.filter(v => (!f.rep || v.repId === f.rep) && (!f.area || v.area === f.area));
  const plans = await plansRange(from, to);
  const reps = repsList();
  const repSummary = () => byRep(reps, plans, vsAll, from, to, t, f).map(x => [x.rep.name, x.planned, x.executed, x.rate + "%", x.visits, x.overdue, x.mismatch]);
  const RSH = ["المندوب", "المخطط", "المنفذ", "نسبة التنفيذ", "إجمالي الزيارات", "المتأخرة", "غير المطابقة"];
  switch (st.type) {
    case "daily": case "weekly": case "monthly":
      return { from, to, parts: [{ name: "ملخص المناديب", headers: RSH, rows: repSummary() }, { name: "الزيارات", headers: VH, rows: vs.map(vrow) }] };
    case "rep": {
      const days = dateRange(from, to);
      return { from, to, parts: [{ name: "الأداء اليومي", headers: ["اليوم", "مخطط", "منفذ", "النسبة", "إجمالي الزيارات", "غير مطابقة"], rows: days.map(d => { const s = summarize(plans, vsAll, d, d, t, f); return [d, s.planned, s.executed, s.rate + "%", s.visits.length, s.mismatch]; }) }, { name: "الزيارات", headers: VH, rows: vs.map(vrow) }] };
    }
    case "area": {
      const m = new Map(); vs.forEach(v => { const a = v.area || "غير محدد"; const o = m.get(a) || { v: 0, docs: new Set(), reps: new Set(), mm: 0 }; o.v++; o.docs.add(v.doctorId); o.reps.add(v.repId); if (v.locationStatus === "mismatch") o.mm++; m.set(a, o); });
      return { from, to, parts: [{ name: "المناطق", headers: ["المنطقة", "عدد الزيارات", "أطباء تمت زيارتهم", "عدد المناديب", "غير مطابقة", "نسبة عدم المطابقة"], rows: [...m.entries()].sort((a, b) => b[1].v - a[1].v).map(([a, o]) => [a, o.v, o.docs.size, o.reps.size, o.mm, pct(o.mm, o.v) + "%"]) }] };
    }
    case "mismatch":
      return { from, to, parts: [{ name: "غير مطابقة", headers: [...VH.slice(0, 9), "المسافة عن العيادة", "دقة GPS (م)", "الملاحظات"], rows: vs.filter(v => v.locationStatus === "mismatch").map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area, VISIT_KIND[v.kind], VISIT_TYPE[v.visitType] || VISIT_TYPE.single, v.withManager || "—", "غير مطابقة", fmtDist(v.refDistance), v.accuracy, v.notes]) }] };
    case "late": {
      const done = doneKeySet(vsAll), items = plannedIn(plans, from, to, f).filter(i => i.dayKey < t && !isDone(i, done));
      return { from, to, parts: [{ name: "زيارات فائتة لم تنفذ", headers: ["تاريخ الخطة", "المندوب", "الطبيب", "المنطقة", "أيام التأخير"], rows: items.map(i => [i.dayKey, i.repName, i.doctorName, i.area, Math.round((new Date(t) - new Date(i.dayKey)) / 864e5)]) },
        { name: "زيارات نُفذت متأخرة", headers: VH, rows: vs.filter(v => v.kind === "late").map(vrow) }] };
    }
    case "doctors": {
      const m = new Map(); vs.forEach(v => { const o = m.get(v.doctorId) || { v, n: 0 }; o.n++; if ((v.deviceTime || "") > (o.v.deviceTime || "")) o.v = v; m.set(v.doctorId, o); });
      const notVisited = [...state.doctors.values()].filter(d => !m.has(d.id) && (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area));
      return { from, to, parts: [{ name: "تمت زيارتهم", headers: ["الطبيب", "التخصص", "المنطقة", "المندوب", "عدد الزيارات", "آخر زيارة"], rows: [...m.values()].map(o => [o.v.doctorName, o.v.specialty || "", o.v.area, o.v.repName, o.n, o.v.dayKey]) },
        { name: "لم تتم زيارتهم", headers: ["الطبيب", "التخصص", "المنطقة", "المندوب"], rows: notVisited.map(d => [d.name, d.specialty || "", d.area, state.reps.get(d.repId)?.name || d.repName || "غير مسند"]) }] };
    }
    case "plan": {
      const done = doneKeySet(vsAll), items = plannedIn(plans, from, to, f);
      const vOf = new Map(); vsAll.forEach(v => { if (v.planDate) vOf.set(v.repId + "|" + v.planDate + "|" + v.doctorId, v); });
      return { from, to, parts: [{ name: "المخطط والمنفذ", headers: ["تاريخ الخطة", "المندوب", "الطبيب", "المنطقة", "الحالة", "وقت التنفيذ", "حالة الموقع"],
        rows: items.sort((a, b) => S(a.dayKey).localeCompare(S(b.dayKey))).map(i => { const v = vOf.get(i.repId + "|" + i.dayKey + "|" + i.doctorId); return [i.dayKey, i.repName, i.doctorName, i.area, v ? (v.kind === "late" ? "نُفذت متأخرة" : "نُفذت") : i.dayKey < t ? "لم تنفذ (متأخرة)" : i.dayKey === t ? "اليوم" : "قادمة", v ? fmtTime(v.deviceTime) : "—", v ? LOC_STATUS[v.locationStatus]?.label : "—"]; }) },
        { name: "ملخص المناديب", headers: RSH, rows: repSummary() }] };
    }
  }
}

export default {
  title: "مركز التقارير",
  async render(host) {
    if (!isReady("reps", "doctors")) { host.innerHTML = skeleton(2); return; }
    if (host.dataset.built === "1" && host.querySelector("#rp-out")) return; // لا نعيد رسم التقرير مع كل تحديث للبيانات
    if (!typesNow().includes(st.type)) st.type = typesNow()[0];
    host.dataset.built = "1";
    host.innerHTML = `<div class="card-x"><div class="filters">
      <div style="flex:2"><label>نوع التقرير</label><select id="rp-t" class="form-select">${typesNow().map((k) => `<option value="${k}" ${st.type === k ? "selected" : ""}>${TYPES[k]}</option>`).join("")}</select></div>
      <div><label>التاريخ</label><input type="date" id="rp-d" class="form-control" value="${st.date}"></div>
      <div><label>المندوب</label><select id="rp-r" class="form-select"><option value="">الكل</option>${repsList().map(r => `<option value="${r.id}" ${st.rep === r.id ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></div>
      <div><label>المنطقة</label><select id="rp-a" class="form-select"><option value="">الكل</option>${areasList().map(a => `<option ${st.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></div>
      <div style="flex:none"><button class="btn btn-gold px-4" id="rp-go"><i class="bi bi-bar-chart ms-1"></i> عرض التقرير</button></div></div>
      <div class="small text-secondary mt-2" id="rp-hint"></div></div><div id="rp-out">${empty("bi-file-earmark-bar-graph", "اختر نوع التقرير ثم اضغط عرض التقرير")}</div>`;
    const hint = () => { const [a, b] = range(); $("#rp-hint", host).textContent = `الفترة: ${a} إلى ${b}`; };
    hint();
    ["rp-t", "rp-d", "rp-r", "rp-a"].forEach(id => $("#" + id, host).onchange = () => { st.type = $("#rp-t", host).value; st.date = $("#rp-d", host).value || st.date; st.rep = $("#rp-r", host).value; st.area = $("#rp-a", host).value; hint(); });
    $("#rp-go", host).onclick = async () => {
      const out = $("#rp-out", host); out.innerHTML = skeleton(2);
      try {
        const rep = await build();
        out.innerHTML = `<div class="card-x"><div class="d-flex justify-content-between align-items-center mb-3"><h6 class="mb-0">${TYPES[st.type]} <small class="text-secondary">(${rep.from} إلى ${rep.to})</small></h6>
          <div class="d-flex gap-2 no-print">${can("actions", "print") ? `<button class="btn btn-soft" id="rp-print"><i class="bi bi-printer ms-1"></i> طباعة A4</button>` : ""}${can("actions", "export") ? `<button class="btn btn-navy" id="rp-x"><i class="bi bi-file-earmark-excel ms-1"></i> تصدير Excel</button>` : ""}</div></div>
          ${rep.parts.map((p, i) => `<h6 class="mt-3">${p.name} <span class="badge-soft b-navy">${p.rows.length}</span></h6><div id="rp-p${i}"></div>`).join("")}</div>`;
        rep.parts.forEach((p, i) => dataTable($("#rp-p" + i, out), p.headers.map((h, c) => ({ t: h, render: r => esc(r[c] ?? ""), val: r => r[c] })), p.rows, { pageSize: 30 }));
        const xb = $("#rp-x", out); if (xb) xb.onclick = () => exportXlsx(`${TYPES[st.type]}-${rep.from}.xlsx`, rep.parts);
        const pb = $("#rp-print", out); if (pb) pb.onclick = () => printReport(TYPES[st.type], rep);
      } catch (e) { out.innerHTML = `<div class="alert alert-danger">تعذر تجهيز التقرير: ${esc(e.message)}</div>`; }
    };
  }
};

// طباعة ورقية منسقة A4 بهوية الشركة
function printReport(title, rep) {
  const br = state.branding || { name: "PharmaTrack", logo: "" };
  const root = document.getElementById("print-root"); if (!root) { window.print(); return; }
  const cell = c => esc(String(c ?? ""));
  root.innerHTML = `<div class="pr-head">${br.logo ? `<img src="${br.logo}" alt="">` : ""}<div style="flex:1"><h2>${esc(br.name)}</h2><h4>${esc(title)}</h4>
    <div class="pr-sub">الفترة: ${rep.from} إلى ${rep.to} · أُصدر بتاريخ ${new Date().toLocaleDateString(dateLoc())}</div></div></div>
    ${rep.parts.map(p => `<h3>${esc(p.name)} (${p.rows.length})</h3><table class="pr-tbl"><thead><tr>${p.headers.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${p.rows.length ? p.rows.map(rw => `<tr>${rw.map(c => `<td>${cell(c)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${p.headers.length}" style="text-align:center;color:#777">لا توجد بيانات</td></tr>`}</tbody></table>`).join("")}
    <div class="pr-foot">${esc(br.name)} — نظام متابعة المناديب · طُبع في ${new Date().toLocaleString(dateLoc())}</div>`;
  document.body.classList.add("printing");
  window.onafterprint = () => document.body.classList.remove("printing");
  setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove("printing"), 800); }, 60);
}
