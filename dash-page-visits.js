import { state, visitsRange, deleteVisit, errText } from "./dash-data.js";
import { visitsIn } from "./dash-analytics.js";
import { $, filterBar, bindFilters, dataTable, skeleton, locBadge, exportXlsx, toast, confirmBox, whoRep, whoDoc, whoRepT, whoDocT } from "./dash-ui.js";
import { esc, normText, fmtShortDate, fmtTime, fmtDist, weekStartOf, mapsLink } from "./shared-utils.js";
import { LOC_STATUS, VISIT_KIND, VISIT_TYPE, REVIEW_STATUS } from "./shared-constants.js";
import { t as tr } from "./shared-i18n.js";
import { riskForVisit, riskShort } from "./shared-risk.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { visitDetail } from "./dash-visitdetail.js";
import { printReport, exportParts, periodLine } from "./shared-reportkit.js";

const f = newFilters("week"); const x = { text: "", loc: "", kind: "", vt: "", risk: "" };
const riskPill = (r) => r.level === "suspect"
  ? `<span class="risk-pill"><i class="bi bi-exclamation-triangle-fill"></i> <span dir="ltr">Fake GPS visit</span><span class="risk-score">${r.score}</span></span>`
  : r.level === "check"
    ? `<span class="risk-pill warn"><i class="bi bi-exclamation-circle-fill"></i> يحتاج مراجعة<span class="risk-score">${r.score}</span></span>`
    : "";
const reviewChip = (v) => v.review && REVIEW_STATUS[v.review.status]
  ? `<span class="badge-soft ${v.review.status === "approved" ? "b-success" : v.review.status === "rejected" ? "b-danger" : "b-gold"}" title="${esc(v.review.byName || "")}">${esc(REVIEW_STATUS[v.review.status])}</span>`
  : (v._risk && (v._risk.level === "suspect" || v._risk.level === "check")
    ? `<span class="badge-soft b-secondary">قيد المراجعة</span>`
    : `<span style="color:var(--mut)">—</span>`);
export default {
  title: "سجل الزيارات",
  async render(host) {
    if (!isReady("reps", "visits")) { host.innerHTML = skeleton(4); return; }
    const t = today();
    const extra = `<div><label>حالة الموقع</label><select id="x-loc" class="form-select"><option value="">الكل</option>${["matched", "mismatch", "reference"].filter(k => LOC_STATUS[k].label).map(k => `<option value="${k}" ${x.loc === k ? "selected" : ""}>${LOC_STATUS[k].label}</option>`).join("")}</select></div>
      <div><label>الشك في الموقع</label><select id="x-risk" class="form-select" style="${x.risk ? "border-color:var(--bad);color:var(--bad);font-weight:700" : ""}"><option value="">الكل</option><option value="flagged" ${x.risk === "flagged" ? "selected" : ""}>زيارات مشكوك في موقعها</option><option value="suspect" ${x.risk === "suspect" ? "selected" : ""}>مشكوك فيه فقط</option><option value="check" ${x.risk === "check" ? "selected" : ""}>يحتاج مراجعة</option></select></div>
      <div><label>نوع الزيارة</label><select id="x-kind" class="form-select"><option value="">الكل</option>${Object.entries(VISIT_KIND).map(([k, v]) => `<option value="${k}" ${x.kind === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div><label>فردية / مزدوجة</label><select id="x-vt" class="form-select"><option value="">الكل</option>${Object.entries(VISIT_TYPE).map(([k, v]) => `<option value="${k}" ${x.vt === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div style="flex:2"><label>بحث (طبيب / ملاحظات / منتج)</label><input id="x-text" class="form-control" value="${esc(x.text)}"></div>`;
    host.innerHTML = filterBar({ reps: repsList(), areas: areasList(), f, extra }) + `<div class="card-x"><div class="d-flex justify-content-between mb-2"><h6 id="v-h">سجل الزيارات</h6>
      <div class="d-flex gap-2 no-print"><button class="btn btn-soft" id="v-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button><button class="btn btn-soft" id="v-exp"><i class="bi bi-file-earmark-arrow-down ms-1"></i> تصدير Excel</button></div></div><div id="v-tbl">${skeleton(2)}</div></div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    $("#x-loc", host).onchange = e => { x.loc = e.target.value; draw(); };
    $("#x-risk", host).onchange = e => { x.risk = e.target.value; draw(); };
    $("#x-kind", host).onchange = e => { x.kind = e.target.value; draw(); };
    $("#x-vt", host).onchange = e => { x.vt = e.target.value; draw(); };
    $("#x-text", host).oninput = e => { x.text = e.target.value; draw(); };
    const base = await visitsRange(f.from, f.to);
    let rows = [];
    const draw = () => {
      const q = normText(x.text);
      rows = visitsIn(base, f.from, f.to, f)
        .map(v => ({ ...v, _risk: riskForVisit(v, base, state.doctors.get(v.doctorId)?.refLocation) }))
        .filter(v => (!x.loc || v.locationStatus === x.loc) && (!x.kind || v.kind === x.kind) && (!x.vt || (v.visitType || "single") === x.vt) &&
          (!x.risk || (x.risk === "flagged" ? (v._risk.level === "suspect" || v._risk.level === "check") : v._risk.level === x.risk)) &&
          (!q || normText([v.doctorName, v.notes, (v.products || []).join(" "), v.repName].join(" ")).includes(q)));
      dataTable($("#v-tbl", host), [
        { t: "الشك", render: v => v._risk.level === "suspect"
            ? `<span class="row-flag" title="${esc(riskShort(v._risk))}"><i class="bi bi-exclamation-triangle-fill"></i></span>`
            : v._risk.level === "check" ? `<span class="row-flag warn" title="${esc(riskShort(v._risk))}"><i class="bi bi-exclamation-circle-fill"></i></span>` : "",
          val: v => (v._risk.level === "suspect" ? 2 : v._risk.level === "check" ? 1 : 0) * 1e15 + (Date.parse(v.deviceTime || "") || 0) },
        { t: "التاريخ", render: v => esc(fmtShortDate(v.dayKey)), val: v => v.dayKey + (v.deviceTime || "") },
        { t: "الوقت", render: v => fmtTime(v.deviceTime), val: v => v.deviceTime || "" },
        { t: "المندوب", render: v => whoRepT(v.repName), val: v => v.repName },
        { t: "الطبيب", render: v => whoDocT(v.doctorName, v.specialty || ""), val: v => v.doctorName },
        { t: "المنطقة", render: v => esc(v.area), val: v => v.area },
        { t: "الحالة", render: v => `<span class="badge-soft b-navy">${VISIT_KIND[v.kind]}</span>`, val: v => v.kind },
        { t: "فردية/مزدوجة", render: v => v.visitType === "double" ? `<span class="badge-soft b-gold">مزدوجة${v.withManager ? " · " + esc(v.withManager) : ""}</span>` : "فردية", val: v => v.visitType || "single" },
        { t: "الموقع", render: v => locBadge(v) + (riskPill(v._risk) ? `<div class="mt-1">${riskPill(v._risk)}</div>` : "") + (riskShort(v._risk) && v._risk.level !== "unknown" ? `<span class="risk-why">${esc(riskShort(v._risk))}</span>` : "") + (v._risk.level === "unknown" ? `<span class="risk-why" style="color:var(--mut)">مفيش بيانات موقع</span>` : ""), val: v => v._risk.score },
        { t: "دقة GPS", render: v => (v.accuracy ?? "—") + " م", val: v => v.accuracy },
        { t: "المسافة من العيادة", render: v => fmtDist(v.refDistance ?? v.distance), val: v => v.refDistance ?? v.distance ?? -1 },
        { t: "المراجعة", render: v => reviewChip(v), val: v => (v.review && v.review.status) || "" },
        { t: "المنتجات", render: v => esc((v.products || []).join("، ")) || "—" },
        { t: "العينات", render: v => esc((v.samples || []).join("، ")) || "—" },
        { t: "الملاحظات", render: v => `<span title="${esc(v.notes)}">${esc((v.notes || "").slice(0, 40))}${(v.notes || "").length > 40 ? "…" : ""}</span>` },
        { t: "", render: v => `<a class="btn btn-soft btn-sm" target="_blank" rel="noopener" href="${mapsLink(v.lat, v.lng)}"><i class="bi bi-box-arrow-up-right"></i></a>${state.me?.role === "supervisor" ? "" : ` <button class="btn btn-soft btn-sm text-danger" data-del="${v.id}"><i class="bi bi-trash"></i></button>`}` }
      ], rows, {
        onRow: v => visitDetail(v, () => this.render(host)),
        sortIdx: 0, sortDir: -1,
        rowCls: v => v._risk.level === "suspect" ? "risk-row" : v._risk.level === "check" ? "risk-row-check" : "",
        bulk: { noun: "زيارات", confirmNoun: "الزيارات", one: "زيارة واحدة", idOf: v => v.id, warn: "الزيارة بتتشال نهائيًا ومش هترجع.",
          onDelete: async (picked) => { for (const v of picked) await deleteVisit(v.id); },
          reload: () => this.render(host), errText }
      });
      $("#v-tbl", host).onclick = async e => {
        const d = e.target.closest("[data-del]"); if (!d) return;
        const v = rows.find(x => x.id === d.dataset.del); if (!v) return;
        if (await confirmBox(`حذف زيارة ${esc(v.doctorName)} بتاريخ ${esc(fmtShortDate(v.dayKey))} نهائيًا؟`, "حذف", true)) {
          try { await deleteVisit(v.id); rows = rows.filter(x => x.id !== v.id); draw(); toast("تم حذف الزيارة", "ok"); } catch (x) { toast(errText(x), "err"); }
        }
      };
      const flagged = rows.filter(v => v._risk.level === "suspect" || v._risk.level === "check").length;
      $("#v-h", host).innerHTML = `${tr("سجل الزيارات")} (${rows.length})${flagged ? ` — ${tr("منها")} <span style="color:var(--bad)">${flagged} ${tr("مشكوك في موقعها")}</span>` : ""}`;
    };
    draw();
    const vPart = () => ({ name: "الزيارات",
      headers: ["التاريخ", "الوقت", "المندوب", "الطبيب", "المنطقة", "نوع الزيارة", "فردية/مزدوجة", "المدير المرافق", "حالة الموقع", "دقة GPS (م)", "المسافة من العيادة (م)", "الشك في الموقع", "درجة الخطورة", "سبب الشك", "حالة المراجعة", "المنتجات", "العينات", "الملاحظات", "خط العرض", "خط الطول"],
      rows: rows.map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area, VISIT_KIND[v.kind], VISIT_TYPE[v.visitType] || VISIT_TYPE.single, v.withManager || "", LOC_STATUS[v.locationStatus]?.label, v.accuracy, v.refDistance ?? v.distance ?? "", v._risk.label, v._risk.score, (v._risk.flags || []).map(f => f.label).join(" | "), (v.review && REVIEW_STATUS[v.review.status]) || "قيد المراجعة", (v.products || []).join("، "), (v.samples || []).join("، "), v.notes, v.lat, v.lng]) });
    $("#v-exp", host).onclick = () => exportParts({ filename: `سجل-الزيارات-${f.from}-${f.to}.xlsx`, parts: [vPart()] });
    const vPrintPart = () => ({ name: "الزيارات", headers: ["التاريخ", "الوقت", "المندوب", "الطبيب", "المنطقة", "نوع الزيارة", "حالة الموقع", "دقة GPS (م)", "المسافة (م)", "المنتجات", "الملاحظات"],
      rows: rows.map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area, VISIT_KIND[v.kind], LOC_STATUS[v.locationStatus]?.label, v.accuracy, v.refDistance ?? "", (v.products || []).join("، "), v.notes]) });
    $("#v-print", host).onclick = () => printReport({ title: "سجل الزيارات",
      meta: [periodLine(f.from, f.to), f.rep ? (state.reps.get(f.rep)?.name || f.rep) : "", f.area || "", `${rows.length} زيارة`].filter(Boolean), parts: [vPrintPart()], brand: state.branding });
  }
};
