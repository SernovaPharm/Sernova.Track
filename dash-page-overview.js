import { state } from "./dash-data.js";
import { summarize, dailySeries, byRep, byArea, dateRange } from "./dash-analytics.js";
import { $, pageHead, kpi, chart, filterBar, bindFilters, skeleton, empty, destroyCharts } from "./dash-ui.js";
import { t as tr } from "./shared-i18n.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { addDays, weekStartOf, fmtShortDate, fmtTime, esc, S } from "./shared-utils.js";
import { COLORS } from "./shared-constants.js";
import { openKpi } from "./dash-kpidetail.js";
import { printReport, exportParts, periodLine } from "./shared-reportkit.js";

const f = newFilters("today");
const needDays = () => { const v = parseInt(localStorage.getItem("pt-need-days") || "14", 10); return v >= 1 && v <= 60 ? v : 14; };
const dayDiff = (a, b) => Math.round((Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) - Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) / 864e5);
const ini = (n) => (n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
const dayWord = (n) => n === 1 ? "منذ يوم" : n === 2 ? "منذ يومين" : n <= 10 ? `منذ ${n} أيام` : `منذ ${n} يومًا`;

// أطباء لم تتم زيارتهم أكثر من N يوم (الأقدم أولًا)
function drawNeed(host, t) {
  const N = needDays(), last = new Map();
  state.visits.forEach((v) => { if (v.doctorId && (!last.has(v.doctorId) || v.dayKey > last.get(v.doctorId))) last.set(v.doctorId, v.dayKey); });
  const list = [...state.doctors.values()].filter((d) => (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area)).map((d) => {
    const lv = last.get(d.id) || "", days = lv ? dayDiff(t, lv) : null;
    return { d, lv, days };
  }).filter((x) => x.days === null || x.days > N).sort((a, b) => (b.days === null ? 1e6 : b.days) - (a.days === null ? 1e6 : a.days));
  host.querySelector("#nd-cnt").textContent = list.length;
  const box = host.querySelector("#nd-list");
  box.innerHTML = list.length ? list.map((x) => {
    const rep = state.reps.get(x.d.repId), nm = rep ? rep.name : "غير مسند";
    const sev = x.days === null || x.days >= N * 2 ? "bad" : "warn";
    const sub = [x.d.specialty, x.d.area].filter(Boolean).join(" · ");
    return `<div class="ow-row ow-${sev}"><span class="ow-av">${esc(ini(x.d.name))}</span>
      <div class="ow-main"><b>${esc(x.d.name)}</b><small>${esc(sub)}</small></div>
      <div class="ow-rep"><i class="bi bi-person-badge"></i>${esc(nm)}</div>
      <div class="ow-end"><span class="ow-pill ow-p-${sev}">${x.days === null ? "لم يُزَر" : dayWord(x.days)}</span><small>${x.lv ? esc(fmtShortDate(x.lv)) : "مفيش زيارة مسجّلة"}</small></div></div>`;
  }).join("") : `<div class="empty"><i class="bi bi-check2-circle"></i>كل الأطباء اتزاروا خلال آخر ${N} يوم</div>`;
}

// نشاط اليوم لكل مندوب: بدأ؟ آخر زيارة؟ ومن لم يسجل شيئًا وعنده خطة
function drawActive(host, t) {
  const rows = repsList().filter((r) => r.status === "active" && (!f.rep || r.id === f.rep)).map((r) => {
    const s = summarize(state.plans, state.visits, t, t, t, { rep: r.id, area: f.area });
    const vs = state.visits.filter((v) => v.repId === r.id && v.dayKey === t);
    const lastV = vs.map((v) => v.deviceTime || "").sort().pop() || "";
    const st = vs.length ? "on" : s.planned ? "off" : "none";
    return { r, planned: s.planned, done: vs.length, lastV, st };
  });
  const cnt = (k) => rows.filter((x) => x.st === k).length;
  host.querySelector("#ac-sum").innerHTML = `<span class="ow-pill ow-p-ok">بدأوا ${cnt("on")}</span><span class="ow-pill ow-p-bad">لم يبدأوا ${cnt("off")}</span><span class="ow-pill ow-p-mute">بدون خطة ${cnt("none")}</span>`;
  const ord = { off: 0, on: 1, none: 2 };
  rows.sort((a, b) => ord[a.st] - ord[b.st] || (b.lastV || "").localeCompare(a.lastV || "") || S(a.r.name).localeCompare(S(b.r.name), "ar"));
  host.querySelector("#ac-list").innerHTML = rows.length ? rows.map((x) => {
    const pct = x.planned ? Math.min(100, Math.round(x.done * 100 / x.planned)) : (x.done ? 100 : 0);
    const sub = x.st === "on" ? `آخر زيارة ${fmtTime(x.lastV)}` : x.st === "off" ? "لم يسجّل أي زيارة بعد" : "لا توجد خطة اليوم";
    const label = x.st === "on" ? "بدأ" : x.st === "off" ? "لم يبدأ" : "بدون خطة";
    return `<div class="ow-row ow-${x.st}"><span class="ow-av">${esc(ini(x.r.name))}</span>
      <div class="ow-main"><b>${esc(x.r.name)}</b><small>${esc(sub)}</small></div>
      <div class="ow-prog"><div class="ow-bar"><i style="width:${pct}%"></i></div><small>${x.done}${x.planned ? " / " + x.planned : ""} زيارة</small></div>
      <div class="ow-end"><span class="ow-pill ow-p-${x.st === "on" ? "ok" : x.st === "off" ? "bad" : "mute"}">${label}</span></div></div>`;
  }).join("") : `<div class="empty"><i class="bi bi-people"></i>لا يوجد مناديب نشطون</div>`;
}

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
        <div class="col-lg-7"><div class="card-x"><h6>معدل تنفيذ الزيارات يوميًا</h6><div class="chartbox"><canvas id="c1"></canvas></div></div></div>
        <div class="col-lg-5"><div class="card-x"><h6>الزيارات حسب المناطق</h6><div class="chartbox"><canvas id="c3"></canvas></div></div></div>
        <div class="col-lg-6"><div class="card-x ow"><div class="ow-h"><h6>أطباء محتاجين زيارة <span class="badge-soft b-gold" id="nd-cnt">0</span></h6>
          <div class="ow-ctl"><span>بدون زيارة أكتر من</span><input type="number" id="nd-n" min="1" max="60" value="${needDays()}" class="form-control"><span>يوم</span>
            <button type="button" class="ow-chip" data-d="7">7</button><button type="button" class="ow-chip" data-d="14">14</button><button type="button" class="ow-chip" data-d="30">30</button></div></div>
          <div id="nd-list" class="ow-list"></div></div></div>
        <div class="col-lg-6"><div class="card-x ow"><div class="ow-h"><h6>نشاط النهارده لحظي</h6><div class="ow-sum" id="ac-sum"></div></div>
          <div id="ac-list" class="ow-list"></div></div></div>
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
    const R = byRep(reps, state.plans, state.visits, f.from, f.to, t, f);
    const A = byArea(S.visits);
    chart("c3", { type: "bar", data: { labels: A.map(x => x[0]), datasets: [{ label: "عدد الزيارات", data: A.map(x => x[1]), backgroundColor: COLORS.gold }] } });
    const wk = weekStartOf(t), mo = t.slice(0, 8) + "01";
    const W = reps.filter(r => !f.rep || r.id === f.rep).map(r => ({ n: r.name, w: state.visits.filter(v => v.repId === r.id && v.dayKey >= wk).length, m: state.visits.filter(v => v.repId === r.id && v.dayKey >= mo).length }));

    drawNeed(host, t); drawActive(host, t);
    const ndIn = host.querySelector("#nd-n");
    const setN = (n) => { n = Math.max(1, Math.min(60, parseInt(n, 10) || 14)); localStorage.setItem("pt-need-days", String(n)); ndIn.value = n; drawNeed(host, t); };
    ndIn.onchange = () => setN(ndIn.value); ndIn.oninput = () => { if (ndIn.value) setN(ndIn.value); };
    host.querySelectorAll(".ow-chip").forEach((b) => b.onclick = () => setN(b.dataset.d));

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
    const meta = [periodLine(f.from, f.to), f.rep ? (state.reps.get(f.rep)?.name || f.rep) : "", f.area || ""].filter(Boolean);
    host.querySelector("#ov-print").onclick = () => printReport({ title: "ملخص الأداء", sub: "نظرة عامة على المناديب والزيارات", meta, parts: parts(), brand: state.branding });
    host.querySelector("#ov-xls").onclick = () => exportParts({ filename: `ملخص-الأداء-${f.from}.xlsx`, parts: parts() });
  },
  destroy: destroyCharts
};
