import { state, reopenPlan, approvePlan, deletePlan, errText } from "./dash-data.js";
import { $, $$, modal, toast, confirmBox, dataTable, skeleton } from "./dash-ui.js";
import { esc, weekStartOf, addDays, fmtShortDate, planDayKey, toDate, fmtTime } from "./shared-utils.js";
import { DAYS } from "./shared-constants.js";
import { doneKeySet } from "./dash-analytics.js";
import { repsList, today, isReady } from "./dash-common.js";
import { printReport, exportParts } from "./shared-reportkit.js";

let ws = null;
const STATUS = {
  draft: '<span class="badge-soft b-secondary">مسودة عند المندوب</span>',
  submitted: '<span class="badge-soft b-gold">بانتظار اعتمادك</span>',
  approved: '<span class="badge-soft b-success">معتمدة</span>'
};
export default {
  title: "الخطط الأسبوعية",
  render(host) {
    if (!isReady("reps", "plans", "visits")) { host.innerHTML = skeleton(4); return; }
    const t = today(); if (!ws) ws = weekStartOf(t);
    const reps = repsList().filter(r => r.status === "active");
    const rows = reps.map(r => ({ r, p: state.plans.get(`${r.id}_${ws}`) || null }));
    const appr = rows.filter(x => x.p?.status === "approved").length;
    const pend = rows.filter(x => x.p?.status === "submitted").length;
    host.innerHTML = `<div class="card-x"><div class="d-flex flex-wrap align-items-center gap-2 mb-3">
      <button class="btn btn-soft" id="w-prev"><i class="bi bi-chevron-right"></i></button>
      <h6 class="mb-0 mx-2">أسبوع ${esc(fmtShortDate(ws))} - ${esc(fmtShortDate(addDays(ws, 5)))}</h6>
      <button class="btn btn-soft" id="w-next"><i class="bi bi-chevron-left"></i></button>
      <button class="btn btn-soft me-2" id="w-now">الأسبوع الحالي</button><button class="btn btn-soft no-print" id="w-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button><button class="btn btn-soft no-print" id="w-xls"><i class="bi bi-file-earmark-excel ms-1"></i> Excel</button>
      <span class="badge-soft b-success me-auto">${appr} من ${rows.length} خطة معتمدة</span>
      ${pend ? `<span class="badge-soft b-gold">${pend} بانتظار الاعتماد</span>` : ""}</div><div id="p-tbl"></div></div>`;
    $("#w-prev", host).onclick = () => { ws = addDays(ws, -7); this.render(host); };
    $("#w-next", host).onclick = () => { ws = addDays(ws, 7); this.render(host); };
    $("#w-now", host).onclick = () => { ws = weekStartOf(t); this.render(host); };
    const wkPart = () => ({ name: "خطط الأسبوع", headers: ["المندوب", "الحالة", "عدد الزيارات", "وقت الإرسال"],
      rows: rows.map(x => [x.r.name, !x.p ? "لم يرسل خطة" : x.p.status === "approved" ? "معتمدة" : x.p.status === "submitted" ? "بانتظار الاعتماد" : "مسودة عند المندوب",
        Object.values(x.p?.days || {}).reduce((s2, a) => s2 + a.length, 0), x.p?.submittedAt ? fmtTime(x.p.submittedAt) : "—"]) });
    $("#w-print", host).onclick = () => printReport({ title: "الخطط الأسبوعية", sub: `أسبوع ${fmtShortDate(ws)} إلى ${fmtShortDate(addDays(ws, 5))}`, meta: [`${appr} من ${rows.length} خطة معتمدة`], parts: [wkPart()], brand: state.branding });
    $("#w-xls", host).onclick = () => exportParts({ filename: `الخطط-${ws}.xlsx`, parts: [wkPart()] });
    const count = p => p ? Object.values(p.days || {}).reduce((s, a) => s + a.length, 0) : 0;
    const stKey = x => x.p?.status || "none";
    dataTable($("#p-tbl", host), [
      { t: "المندوب", render: x => `<b>${esc(x.r.name)}</b>`, val: x => x.r.name },
      { t: "الحالة", render: x => !x.p ? '<span class="badge-soft b-danger">لم يرسل خطة</span>' : (STATUS[x.p.status] || STATUS.draft), val: stKey },
      { t: "عدد الزيارات", render: x => count(x.p), val: x => count(x.p) },
      { t: "وقت الإرسال", render: x => x.p?.submittedAt ? fmtTime(x.p.submittedAt) : "—", val: x => toDate(x.p?.submittedAt)?.getTime() || 0 },
      { t: "", render: x => { if (!x.p) return ""; const id = x.p.id;
        let b = `<button class="btn btn-soft btn-sm" data-v="${id}">عرض</button> `;
        if (x.p.status === "submitted") b += `<button class="btn btn-gold btn-sm" data-a="${id}"><i class="bi bi-check2-circle ms-1"></i>اعتماد</button> `;
        if (x.p.status === "approved") b += `<button class="btn btn-soft btn-sm text-warning-emphasis" data-o="${id}">إعادة فتح</button> `;
        if (state.me?.role !== "supervisor") b += `<button class="btn btn-soft btn-sm text-danger" data-d="${id}" data-n="${esc(x.r.name)}"><i class="bi bi-trash"></i></button>`;
        return b; } }
    ], rows, { pageSize: 50 });
    $("#p-tbl", host).addEventListener("click", async e => {
      const v = e.target.closest("[data-v]"), a = e.target.closest("[data-a]"), o = e.target.closest("[data-o]"), d = e.target.closest("[data-d]");
      if (v) show(state.plans.get(v.dataset.v));
      if (a) { const p = state.plans.get(a.dataset.a); if (await confirmBox(`اعتماد خطة ${esc(p.repName)}؟ سيصله إشعار فوري بأن خطته معتمدة.`, "اعتماد")) { try { await approvePlan(p.id); toast("تم اعتماد الخطة وإشعار المندوب", "ok"); } catch (x) { toast(errText(x), "err"); } } }
      if (o) { const p = state.plans.get(o.dataset.o); if (await confirmBox(`إعادة فتح خطة ${esc(p.repName)} للتعديل؟ ستعود مسودة عند المندوب وسيصله إشعار.`, "إعادة فتح")) { try { await reopenPlan(p.id); toast("تمت إعادة فتح الخطة", "ok"); } catch (x) { toast(errText(x), "err"); } } }
      if (d) { if (await confirmBox(`حذف خطة ${esc(d.dataset.n)} نهائيًا؟ لا يمكن التراجع.`, "حذف", true)) { try { await deletePlan(d.dataset.d); toast("تم حذف الخطة", "ok"); } catch (x) { toast(errText(x), "err"); } } }
    });
  }
};
function show(p) {
  const done = doneKeySet(state.visits), t = today();
  modal(`خطة ${esc(p.repName)}`, `<div class="mb-2">${STATUS[p.status] || STATUS.draft}</div><div class="row g-2">${DAYS.map((d, i) => { const dk = planDayKey(p.weekStart, i), L = p.days?.[d.key] || [];
    return `<div class="col-md-4"><div class="daycol"><b>${d.name}</b> <small class="text-secondary">${esc(fmtShortDate(dk))}</small>
      ${L.length ? L.map((x, n) => `<div class="small mt-1">${n + 1}. ${esc(x.doctorName)} ${p.status !== "draft" && dk <= t ? (done.has(`${p.repId}|${dk}|${x.doctorId}`) ? '<span class="badge-soft b-success">تمت</span>' : dk < t ? '<span class="badge-soft b-danger">متأخرة</span>' : "") : ""}</div>`).join("") : '<div class="small text-secondary">—</div>'}</div></div>`; }).join("")}</div>`, { size: "modal-lg" });
}
