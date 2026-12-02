import { state, reopenPlan, errText } from "./dash-data.js";
import { $, $$, modal, toast, confirmBox, dataTable, skeleton } from "./dash-ui.js";
import { esc, weekStartOf, addDays, fmtShortDate, planDayKey, toDate, fmtTime } from "./shared-utils.js";
import { DAYS } from "./shared-constants.js";
import { doneKeySet } from "./dash-analytics.js";
import { repsList, today, isReady } from "./dash-common.js";

let ws = null;
export default {
  title: "الخطط الأسبوعية",
  render(host) {
    if (!isReady("reps", "plans", "visits")) { host.innerHTML = skeleton(4); return; }
    const t = today(); if (!ws) ws = weekStartOf(t);
    const reps = repsList().filter(r => r.status === "active");
    const rows = reps.map(r => ({ r, p: state.plans.get(`${r.id}_${ws}`) || null }));
    const sub = rows.filter(x => x.p?.status === "submitted").length;
    host.innerHTML = `<div class="card-x"><div class="d-flex flex-wrap align-items-center gap-2 mb-3">
      <button class="btn btn-soft" id="w-prev"><i class="bi bi-chevron-right"></i></button>
      <h6 class="mb-0 mx-2">أسبوع ${esc(fmtShortDate(ws))} - ${esc(fmtShortDate(addDays(ws, 5)))}</h6>
      <button class="btn btn-soft" id="w-next"><i class="bi bi-chevron-left"></i></button>
      <button class="btn btn-soft me-2" id="w-now">الأسبوع الحالي</button>
      <span class="badge-soft b-success me-auto">${sub} من ${rows.length} خطة معتمدة</span></div><div id="p-tbl"></div></div>`;
    $("#w-prev", host).onclick = () => { ws = addDays(ws, -7); this.render(host); };
    $("#w-next", host).onclick = () => { ws = addDays(ws, 7); this.render(host); };
    $("#w-now", host).onclick = () => { ws = weekStartOf(t); this.render(host); };
    const count = p => p ? Object.values(p.days || {}).reduce((s, a) => s + a.length, 0) : 0;
    dataTable($("#p-tbl", host), [
      { t: "المندوب", render: x => `<b>${esc(x.r.name)}</b>`, val: x => x.r.name },
      { t: "الحالة", render: x => !x.p ? '<span class="badge-soft b-danger">لم يرسل خطة</span>' : x.p.status === "submitted" ? '<span class="badge-soft b-success">معتمدة</span>' : '<span class="badge-soft b-secondary">مسودة عند المندوب</span>', val: x => x.p?.status || "" },
      { t: "عدد الزيارات", render: x => count(x.p), val: x => count(x.p) },
      { t: "وقت الإرسال", render: x => x.p?.submittedAt ? `${esc(fmtShortDate(weekStartOf(toDate(x.p.submittedAt).toISOString().slice(0, 10))))} ${fmtTime(x.p.submittedAt)}` : "—" },
      { t: "", render: x => x.p ? `<button class="btn btn-soft btn-sm" data-v="${x.r.id}">عرض</button> ${x.p.status === "submitted" ? `<button class="btn btn-soft btn-sm text-danger" data-o="${x.r.id}">إعادة فتح</button>` : ""}` : "" }
    ], rows, { pageSize: 50 });
    $("#p-tbl", host).addEventListener("click", async e => {
      const v = e.target.closest("[data-v]"), o = e.target.closest("[data-o]");
      if (v) show(state.plans.get(`${v.dataset.v}_${ws}`));
      if (o) { const p = state.plans.get(`${o.dataset.o}_${ws}`); if (await confirmBox(`إعادة فتح خطة ${esc(p.repName)} للتعديل؟ ستعود مسودة عند المندوب.`, "إعادة فتح")) { try { await reopenPlan(p.id); toast("تمت إعادة فتح الخطة", "ok"); } catch (x) { toast(errText(x), "err"); } } }
    });
  }
};
function show(p) {
  const done = doneKeySet(state.visits), t = today();
  modal(`خطة ${esc(p.repName)}`, `<div class="row g-2">${DAYS.map((d, i) => { const dk = planDayKey(p.weekStart, i), L = p.days?.[d.key] || [];
    return `<div class="col-md-4"><div class="daycol"><b>${d.name}</b> <small class="text-secondary">${esc(fmtShortDate(dk))}</small>
      ${L.length ? L.map((x, n) => `<div class="small mt-1">${n + 1}. ${esc(x.doctorName)} ${p.status === "submitted" && dk <= t ? (done.has(`${p.repId}|${dk}|${x.doctorId}`) ? '<span class="badge-soft b-success">تمت</span>' : dk < t ? '<span class="badge-soft b-danger">متأخرة</span>' : "") : ""}</div>`).join("") : '<div class="small text-secondary">—</div>'}</div></div>`; }).join("")}</div>`, { size: "modal-lg" });
}
