import { state } from "./dash-data.js";
import { summarize, dailySeries, byRep, byArea, dateRange } from "./dash-analytics.js";
import { $, pageHead, kpi, chart, filterBar, bindFilters, skeleton, empty, destroyCharts } from "./dash-ui.js";
import { t as tr } from "./shared-i18n.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { addDays, weekStartOf, fmtShortDate } from "./shared-utils.js";
import { COLORS } from "./shared-constants.js";
import { openKpi } from "./dash-kpidetail.js";
import { printReport, exportParts } from "./shared-reportkit.js";

const f = newFilters("today");
export default {
  title: "الرئيسية",
  render(host) {
    if (!isReady("reps", "doctors", "plans", "visits")) { host.innerHTML = skeleton(8); return; }
    const t = today(), single = f.from === f.to;
    const lbl = single && f.from === t ? "اليوم" : "في الفترة";
    const S = summarize(state.plans, state.visits, f.from, f.to, t, f);
    const reps = repsList();
    host.innerHTML = pageHead("ملخص الأداء", "نظرة عامة على المناديب والزيارات " + (single && f.from === t ? "اليوم" : "في الفترة المحددة"), `<div class="d-flex gap-2 no-print"><button class="btn btn-soft px-3" id="ov-print"><i class="bi bi-printer ms-1"></i> طباعة التقرير</button><button class="btn btn-navy px-3" id="ov-xls"><i class="bi bi-file-earmark-excel ms-1"></i> تصدير Excel</button></div>`) + filterBar({ reps, areas: areasList(), f }) + `
      <div class="row g-3 mb-3">
        ${kpi("bi-people", reps.filter(r => !f.rep || r.id === f.rep).length, "إجمالي المناديب", "", "reps")}
        ${kpi("bi-person-check", S.activeReps, `المناديب النشطون ${lbl}`, "ok", "activeReps")}
        ${kpi("bi-person-vcard", [...state.doctors.values()].filter(d => (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area)).length, "إجمالي الأطباء المسجلين", "", "doctors")}
        ${kpi("bi-calendar-check", S.planned, `الزيارات المخططة ${lbl}`, "", "planned")}
        ${kpi("bi-check2-circle", S.visitsCount, `الزيارات المنفذة ${lbl}`, "ok", "executed")}
        ${kpi("bi-alarm", S.overdue.length, "الزيارات المتأخرة", "bad", "overdue")}
        ${kpi("bi-speedometer2", S.rate + "%", "نسبة تنفيذ الخطة", "gd", "rate")}
        ${kpi("bi-geo-alt", S.mismatch, "زيارات غير مطابقة للموقع", "bad", "mismatch")}
      </div>
      <div class="row g-3">
        <div class="col-lg-8"><div class="card-x"><h6>معدل تنفيذ الزيارات يوميًا</h6><div class="chartbox"><canvas id="c1"></canvas></div></div></div>
        <div class="col-lg-4"><div class="card-x"><h6>المطابقة وغير المطابقة</h6><div class="chartbox"><canvas id="c4"></canvas></div></div></div>
        <div class="col-lg-6"><div class="card-x"><h6>مقارنة أداء المناديب (المخطط والمنفذ)</h6><div class="chartbox"><canvas id="c2"></canvas></div></div></div>
        <div class="col-lg-6"><div class="card-x"><h6>الزيارات حسب المناطق</h6><div class="chartbox"><canvas id="c3"></canvas></div></div></div>
        <div class="col-12"><div class="card-x"><h6>أداء كل مندوب: الأسبوع الحالي والشهر الحالي (عدد الزيارات)</h6><div class="chartbox"><canvas id="c5"></canvas></div></div></div>
      </div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    // الضغط على أي بطاقة ملخص يفتح نافذة تفاصيل بنفس أسلوب نافذة الموقع
    host.querySelectorAll("[data-kpi]").forEach(el => {
      el.onclick = () => openKpi(el.dataset.kpi, { S, f, reps, t });
      el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openKpi(el.dataset.kpi, { S, f, reps, t }); } };
    });
    // نطاق الرسم اليومي: الفترة المختارة، أو آخر 14 يومًا إن كان اليوم فقط
    let days = single ? dateRange(addDays(f.to, -13), f.to) : dateRange(f.from, f.to);
    if (days.length > 62) days = days.slice(-62);
    const ds = dailySeries(state.plans, state.visits, days, t, f);
    const lab = days.map(fmtShortDate);
    chart("c1", { type: "line", data: { labels: lab, datasets: [
      { label: tr("نسبة التنفيذ %"), data: ds.map(x => x.rate), borderColor: COLORS.gold, backgroundColor: "rgba(201,162,75,.18)", fill: true, tension: .35, yAxisID: "y" },
      { label: tr("منفذة"), data: ds.map(x => x.executed), type: "bar", backgroundColor: COLORS.navy2, yAxisID: "y1" },
      { label: tr("مخططة"), data: ds.map(x => x.planned), type: "bar", backgroundColor: COLORS.gold2, yAxisID: "y1" }] },
      options: { scales: { y: { min: 0, max: 100, position: "right" }, y1: { position: "left", grid: { display: false }, beginAtZero: true } } } });
    chart("c4", { type: "doughnut", data: { labels: [tr("مطابقة"), tr("موقع مرجعي"), tr("غير مطابقة")], datasets: [{ data: [S.matched, S.reference, S.mismatch], backgroundColor: [COLORS.success, COLORS.gold, COLORS.danger] }] }, options: { plugins: { legend: { position: "bottom" } } } });
    const R = byRep(reps, state.plans, state.visits, f.from, f.to, t, f);
    chart("c2", { type: "bar", data: { labels: R.map(x => x.rep.name), datasets: [
      { label: "مخطط", data: R.map(x => x.planned), backgroundColor: COLORS.gold2 }, { label: "منفذ", data: R.map(x => x.executed), backgroundColor: COLORS.navy2 }] }, options: { indexAxis: "y" } });
    const A = byArea(S.visits);
    chart("c3", { type: "bar", data: { labels: A.map(x => x[0]), datasets: [{ label: "عدد الزيارات", data: A.map(x => x[1]), backgroundColor: COLORS.gold }] } });
    const wk = weekStartOf(t), mo = t.slice(0, 8) + "01";
    const W = reps.filter(r => !f.rep || r.id === f.rep).map(r => ({ n: r.name, w: state.visits.filter(v => v.repId === r.id && v.dayKey >= wk).length, m: state.visits.filter(v => v.repId === r.id && v.dayKey >= mo).length }));
    chart("c5", { type: "bar", data: { labels: W.map(x => x.n), datasets: [{ label: "الأسبوع", data: W.map(x => x.w), backgroundColor: COLORS.navy2 }, { label: "الشهر", data: W.map(x => x.m), backgroundColor: COLORS.gold }] } });

    // طباعة / تصدير ملخص الأداء كامل
    const parts = () => [
      { name: "ملخص البطاقات", headers: ["البند", "القيمة"], rows: [
        ["إجمالي المناديب", reps.filter(r => !f.rep || r.id === f.rep).length],
        ["المناديب النشطون", S.activeReps],
        ["إجمالي الأطباء المسجلين", [...state.doctors.values()].filter(d => (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area)).length],
        ["الزيارات المخططة", S.planned],
        ["الزيارات المنفذة", S.visitsCount],
        ["منها من بنود الخطط", S.plannedDone],
        ["البنود المستحقة", S.due],
        ["الزيارات المتأخرة", S.overdue.length],
        ["نسبة تنفيذ الخطة", S.rate + "%"],
        ["زيارات غير مطابقة للموقع", S.mismatch]
      ] },
      { name: "الأداء اليومي", headers: ["اليوم", "مخطط", "منفذ", "نسبة التنفيذ %", "إجمالي الزيارات"], rows: ds.map(x => [x.day, x.planned, x.executed, x.rate, x.visits]) },
      { name: "أداء المناديب", headers: ["المندوب", "مخطط", "مستحق", "منفذ", "نسبة التنفيذ %", "إجمالي الزيارات", "متأخرة", "غير مطابقة"], rows: R.map(x => [x.rep.name, x.planned, x.due, x.executed, x.rate, x.visits, x.overdue, x.mismatch]) },
      { name: "الزيارات حسب المناطق", headers: ["المنطقة", "عدد الزيارات"], rows: A.map(a => [a[0], a[1]]) }
    ];
    const meta = [f.from + " — " + f.to, f.rep ? (state.reps.get(f.rep)?.name || f.rep) : "كل المناديب", f.area || "كل المناطق"];
    host.querySelector("#ov-print").onclick = () => printReport({ title: "ملخص الأداء", sub: "نظرة عامة على المناديب والزيارات", meta, parts: parts(), brand: state.branding });
    host.querySelector("#ov-xls").onclick = () => exportParts({ filename: `ملخص-الأداء-${f.from}.xlsx`, parts: parts() });
  },
  destroy: destroyCharts
};
