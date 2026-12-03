import { state } from "./dash-data.js";
import { summarize, dailySeries, byRep, byArea, dateRange } from "./dash-analytics.js";
import { $, pageHead, kpi, chart, filterBar, bindFilters, skeleton, empty, destroyCharts } from "./dash-ui.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { addDays, weekStartOf, fmtShortDate } from "./shared-utils.js";
import { COLORS } from "./shared-constants.js";

const f = newFilters("today");
export default {
  title: "الرئيسية",
  render(host) {
    if (!isReady("reps", "doctors", "plans", "visits")) { host.innerHTML = skeleton(8); return; }
    const t = today(), single = f.from === f.to;
    const lbl = single && f.from === t ? "اليوم" : "في الفترة";
    const S = summarize(state.plans, state.visits, f.from, f.to, t, f);
    const reps = repsList();
    host.innerHTML = pageHead("ملخص الأداء", "نظرة عامة على المناديب والزيارات " + (single && f.from === t ? "اليوم" : "في الفترة المحددة")) + filterBar({ reps, areas: areasList(), f }) + `
      <div class="row g-3 mb-3">
        ${kpi("bi-people", reps.length, "إجمالي المناديب")}
        ${kpi("bi-person-check", S.activeReps, `المناديب النشطون ${lbl}`, "ok")}
        ${kpi("bi-person-vcard", state.doctors.size, "إجمالي الأطباء المسجلين")}
        ${kpi("bi-calendar-check", S.planned, `الزيارات المخططة ${lbl}`)}
        ${kpi("bi-check2-circle", S.executed, `الزيارات المنفذة ${lbl}`, "ok")}
        ${kpi("bi-alarm", S.overdue.length, "الزيارات المتأخرة", "bad")}
        ${kpi("bi-speedometer2", S.rate + "%", "نسبة تنفيذ الخطة", "gd")}
        ${kpi("bi-geo-alt", S.mismatch, "زيارات غير مطابقة للموقع", "bad")}
      </div>
      <div class="row g-3">
        <div class="col-lg-8"><div class="card-x"><h6>معدل تنفيذ الزيارات يوميًا</h6><div class="chartbox"><canvas id="c1"></canvas></div></div></div>
        <div class="col-lg-4"><div class="card-x"><h6>المطابقة وغير المطابقة</h6><div class="chartbox"><canvas id="c4"></canvas></div></div></div>
        <div class="col-lg-6"><div class="card-x"><h6>مقارنة أداء المناديب (المخطط والمنفذ)</h6><div class="chartbox"><canvas id="c2"></canvas></div></div></div>
        <div class="col-lg-6"><div class="card-x"><h6>الزيارات حسب المناطق</h6><div class="chartbox"><canvas id="c3"></canvas></div></div></div>
        <div class="col-12"><div class="card-x"><h6>أداء كل مندوب: الأسبوع الحالي والشهر الحالي (عدد الزيارات)</h6><div class="chartbox"><canvas id="c5"></canvas></div></div></div>
      </div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    // نطاق الرسم اليومي: الفترة المختارة، أو آخر 14 يومًا إن كان اليوم فقط
    let days = single ? dateRange(addDays(f.to, -13), f.to) : dateRange(f.from, f.to);
    if (days.length > 62) days = days.slice(-62);
    const ds = dailySeries(state.plans, state.visits, days, t, f);
    const lab = days.map(fmtShortDate);
    chart("c1", { type: "line", data: { labels: lab, datasets: [
      { label: "نسبة التنفيذ %", data: ds.map(x => x.rate), borderColor: COLORS.gold, backgroundColor: "rgba(201,162,75,.18)", fill: true, tension: .35, yAxisID: "y" },
      { label: "منفذة", data: ds.map(x => x.executed), type: "bar", backgroundColor: COLORS.navy2, yAxisID: "y1" },
      { label: "مخططة", data: ds.map(x => x.planned), type: "bar", backgroundColor: COLORS.gold2, yAxisID: "y1" }] },
      options: { scales: { y: { min: 0, max: 100, position: "right" }, y1: { position: "left", grid: { display: false }, beginAtZero: true } } } });
    chart("c4", { type: "doughnut", data: { labels: ["مطابقة", "موقع مرجعي", "غير مطابقة"], datasets: [{ data: [S.matched, S.reference, S.mismatch], backgroundColor: [COLORS.success, COLORS.gold, COLORS.danger] }] }, options: { plugins: { legend: { position: "bottom" } } } });
    const R = byRep(reps, state.plans, state.visits, f.from, f.to, t, f);
    chart("c2", { type: "bar", data: { labels: R.map(x => x.rep.name), datasets: [
      { label: "مخطط", data: R.map(x => x.planned), backgroundColor: COLORS.gold2 }, { label: "منفذ", data: R.map(x => x.executed), backgroundColor: COLORS.navy2 }] }, options: { indexAxis: "y" } });
    const A = byArea(S.visits);
    chart("c3", { type: "bar", data: { labels: A.map(x => x[0]), datasets: [{ label: "عدد الزيارات", data: A.map(x => x[1]), backgroundColor: COLORS.gold }] } });
    const wk = weekStartOf(t), mo = t.slice(0, 8) + "01";
    const W = reps.filter(r => !f.rep || r.id === f.rep).map(r => ({ n: r.name, w: state.visits.filter(v => v.repId === r.id && v.dayKey >= wk).length, m: state.visits.filter(v => v.repId === r.id && v.dayKey >= mo).length }));
    chart("c5", { type: "bar", data: { labels: W.map(x => x.n), datasets: [{ label: "الأسبوع", data: W.map(x => x.w), backgroundColor: COLORS.navy2 }, { label: "الشهر", data: W.map(x => x.m), backgroundColor: COLORS.gold }] } });
  },
  destroy: destroyCharts
};
