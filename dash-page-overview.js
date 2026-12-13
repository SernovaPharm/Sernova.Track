import { state, visitsRange, plansRange } from "./dash-data.js";
import { summarize, dailySeries, byRep, byArea, dateRange } from "./dash-analytics.js";
import { $, pageHead, kpi, chart, filterBar, bindFilters, skeleton, empty, destroyCharts } from "./dash-ui.js";
import { t as tr, isEn } from "./shared-i18n.js";
import { L, repsList, areasList, newFilters, today, isReady, repOk, repMatches } from "./dash-common.js";
import { addDays, weekStartOf, fmtShortDate, fmtTime, esc, S } from "./shared-utils.js";
import { COLORS, VISIT_KIND, LOC_STATUS } from "./shared-constants.js";
import { openKpi } from "./dash-kpidetail.js";
import { printReport, exportParts, periodLine } from "./shared-reportkit.js";

const f = newFilters("today");
// نافذة التحميل الافتراضية 62 يوم؛ أي فترة أقدم بتتجاب من السيرفر مرة واحدة وتتحفظ هنا
let rangeKey = "", rangeVisits = null, rangePlans = null, rangeBusy = false, rangeErr = false;
const needDays = () => { const v = parseInt(localStorage.getItem("pt-need-days") || "14", 10); return v >= 1 && v <= 60 ? v : 14; };
const dayDiff = (a, b) => Math.round((Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) - Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) / 864e5);
const ini = (n) => (n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
const dayWord = (n) => isEn()
  ? (n === 1 ? "1 day ago" : `${n} days ago`)
  : (n === 1 ? "1 day ago" : n === 2 ? "2 days ago" : n <= 10 ? `${n} days ago` : `${n} days ago`);

// أطباء لم تتم زيارتهم أكثر من N يوم (الأقدم أولًا)
function drawNeed(host, t, visitsSrc) {
  const N = needDays(), last = new Map();
  (visitsSrc || state.visits).forEach((v) => { if (v.doctorId && (!last.has(v.doctorId) || v.dayKey > last.get(v.doctorId))) last.set(v.doctorId, v.dayKey); });
  const list = [...state.doctors.values()].filter((d) => repOk(f, d) && (!f.area || d.area === f.area)).map((d) => {
    const lv = last.get(d.id) || "", days = lv ? dayDiff(t, lv) : null;
    return { d, lv, days };
  }).filter((x) => x.days === null || x.days > N).sort((a, b) => (b.days === null ? 1e6 : b.days) - (a.days === null ? 1e6 : a.days));
  host.querySelector("#nd-cnt").textContent = list.length;
  const box = host.querySelector("#nd-list");
  box.innerHTML = list.length ? list.map((x) => {
    const rep = state.reps.get(x.d.repId), nm = rep ? rep.name : "Unassigned";
    const sev = x.days === null || x.days >= N * 2 ? "bad" : "warn";
    const sub = [x.d.specialty, x.d.area].filter(Boolean).join(" · ");
    return `<div class="ow-row ow-${sev}"><span class="ow-av" data-nt>${esc(ini(x.d.name))}</span>
      <div class="ow-main"><b>${esc(x.d.name)}</b><small>${esc(sub)}</small></div>
      <div class="ow-rep"><i class="bi bi-person-badge"></i>${esc(nm)}</div>
      <div class="ow-end"><span class="ow-pill ow-p-${sev}">${x.days === null ? "Never visited" : dayWord(x.days)}</span><small>${x.lv ? esc(fmtShortDate(x.lv)) : "No visit recorded"}</small></div></div>`;
  }).join("") : `<div class="empty"><i class="bi bi-check2-circle"></i>${isEn() ? `All doctors were visited in the last ${N} days` : `All doctors were visited in the last ${N} days`}</div>`;
}

// زيارات اليوم اللي تمت فعلًا لكل المناديب (الأحدث أولًا)
function drawToday(host, t, visitsSrc) {
  const rows = (visitsSrc || state.visits)
    .filter((v) => v.dayKey >= f.from && v.dayKey <= f.to && repOk(f, v) && (!f.area || v.area === f.area))
    .sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
  host.querySelector("#ac-cnt").textContent = rows.length;
  const box = host.querySelector("#ac-list");
  box.innerHTML = rows.length ? rows.map((v) => {
    const ls = LOC_STATUS[v.locationStatus] || LOC_STATUS.pending;
    const sev = v.locationStatus === "matched" ? "on" : v.locationStatus === "mismatch" ? "bad" : "none";
    const kind = VISIT_KIND[v.kind] || VISIT_KIND.planned;
    const kc = v.kind === "unplanned" ? "warn" : v.kind === "late" ? "bad" : "mute";
    const lc = ls.cls === "success" ? "ok" : ls.cls === "danger" ? "bad" : ls.cls === "gold" ? "warn" : "mute";
    return `<div class="ow-row ow-${sev}"><span class="ow-av ow-av-rep" data-nt>${esc(ini(v.repName))}</span>
      <div class="ow-main"><b><span class="kd-tag kd-tag-doc kd-tag-xs"><i class="bi bi-person-vcard"></i>${esc(tr("Doctor"))}</span>${esc(v.doctorName || "—")}</b><small><span class="kd-tag kd-tag-rep kd-tag-xs"><i class="bi bi-person-badge"></i>${esc(tr("Rep"))}</span>${esc(v.repName || "")} · ${esc(v.area || "")}</small></div>
      <div class="ow-time"><i class="bi bi-clock"></i>${esc(fmtTime(v.deviceTime))}</div>
      <div class="ow-chips"><span class="ow-pill ow-p-${kc} sm">${esc(kind)}</span>${ls.label ? `<span class="ow-pill ow-p-${lc} sm">${esc(ls.label)}</span>` : ""}</div></div>`;
  }).join("") : `<div class="empty"><i class="bi bi-calendar-check"></i>No visits recorded today</div>`;
}

export default {
  title: "Overview",
  render(host) {
    const self = this;
    if (!isReady("reps", "doctors", "plans", "visits")) { host.innerHTML = skeleton(8); return; }
    const rk = f.from + "|" + f.to;
    if (f.from < state.cacheFrom && rangeKey !== rk) {
      host.innerHTML = pageHead("Performance summary", "") + `<div class="card-x"><div class="text-secondary">Loading history for ${esc(f.from)} to ${esc(f.to)}…</div></div>`;
      if (!rangeBusy) {
        rangeBusy = true;
        Promise.all([visitsRange(f.from, f.to), plansRange(f.from, f.to)])
          .then(([vs, ps]) => { rangeVisits = vs || []; rangePlans = ps || []; rangeKey = rk; rangeErr = false; })
          .catch(() => { rangeErr = true; rangeKey = rk; })
          .then(() => { rangeBusy = false; try { self.render(host); } catch (e) {} });
      }
      return;
    }
    const visitsSrc = (rangeKey === rk && rangeVisits) ? rangeVisits : state.visits;
    const plansSrc = (rangeKey === rk && rangePlans) ? rangePlans : state.plans;
    const t = today(), single = f.from === f.to;
    const lbl = single && f.from === t ? "Today" : "In period";
    const ttl = single && f.from === t ? "Today" : "Period";
    const S = summarize(plansSrc, visitsSrc, f.from, f.to, t, f);
    const reps = repsList();
    host.innerHTML = pageHead("Performance summary", "Overview of reps and visits · " + (single && f.from === t ? "Today" : "In selected period"), `<div class="d-flex gap-2 no-print"><button class="btn btn-soft px-3" id="ov-print"><i class="bi bi-printer me-1"></i> Print report</button><button class="btn btn-navy px-3" id="ov-xls"><i class="bi bi-file-earmark-excel me-1"></i> Export Excel</button></div>`) + filterBar({ reps, areas: areasList(), f }) + `
      <div class="row g-3 mb-3">
        ${kpi("bi-people", reps.filter(r => !f.rep || r.id === f.rep).length, "Total reps", "", "reps")}
        ${kpi("bi-person-check", S.activeReps, `Active reps · ${lbl}`, "ok", "activeReps")}
        ${kpi("bi-person-vcard", [...state.doctors.values()].filter(d => repOk(f, d) && (!f.area || d.area === f.area)).length, "Total registered doctors", "", "doctors")}
        ${kpi("bi-calendar-check", S.planned, `Planned visits · ${lbl}`, "", "planned")}
        ${kpi("bi-file-earmark-text", S.drafts, "Draft plan items", "gd", "planned")}
        ${kpi("bi-check2-circle", S.visitsCount, `Completed visits · ${lbl}`, "ok", "executed")}
        ${kpi("bi-alarm", S.overdue.length, "Late visits", "bad", "overdue")}
        ${kpi("bi-speedometer2", S.rate + "%", "Plan completion rate", "gd", "rate")}
        ${kpi("bi-geo-alt", S.mismatch, "Location-mismatch visits", "bad", "mismatch")}
      </div>
      <div class="row g-3">
        <div class="col-lg-7"><div class="card-x"><h6>Daily visit completion rate</h6><div class="chartbox"><canvas id="c1"></canvas></div></div></div>
        <div class="col-lg-5"><div class="card-x"><h6>Visits by area</h6><div class="chartbox"><canvas id="c3"></canvas></div></div></div>
        <div class="col-lg-6"><div class="card-x ow"><div class="ow-h"><h6>Doctors needing a visit <span class="badge-soft b-gold" id="nd-cnt">0</span></h6>
          <div class="ow-ctl"><span>No visit for more than</span><input type="number" id="nd-n" min="1" max="60" value="${needDays()}" class="form-control"><span>days</span>
            <button type="button" class="ow-chip" data-d="7">7</button><button type="button" class="ow-chip" data-d="14">14</button><button type="button" class="ow-chip" data-d="30">30</button></div></div>
          <div id="nd-list" class="ow-list"></div></div></div>
        <div class="col-lg-6"><div class="card-x ow"><div class="ow-h"><h6>${ttl} visits for reps <span class="badge-soft b-gold" id="ac-cnt">0</span></h6><div class="ow-sum"><span class="ow-sort"><i class="bi bi-sort-down"></i>Newest first</span></div></div>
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
    const ds = dailySeries(plansSrc, visitsSrc, days, t, f);
    const lab = days.map(fmtShortDate);
    chart("c1", { type: "line", data: { labels: lab, datasets: [
      { label: tr("Completion %"), data: ds.map(x => x.rate), borderColor: COLORS.gold, backgroundColor: "rgba(201,162,75,.18)", fill: true, tension: .35, yAxisID: "y" },
      { label: tr("Done"), data: ds.map(x => x.executed), type: "bar", backgroundColor: COLORS.navy2, yAxisID: "y1" },
      { label: tr("Planned"), data: ds.map(x => x.planned), type: "bar", backgroundColor: COLORS.gold2, yAxisID: "y1" }] },
      options: { scales: { y: { min: 0, max: 100, position: "right" }, y1: { position: "left", grid: { display: false }, beginAtZero: true } } } });
    const R = byRep(reps, plansSrc, visitsSrc, f.from, f.to, t, f);
    const A = byArea(S.visits);
    chart("c3", { type: "bar", data: { labels: A.map(x => x[0]), datasets: [{ label: "Visits count", data: A.map(x => x[1]), backgroundColor: COLORS.gold }] } });
    const wk = weekStartOf(t), mo = t.slice(0, 8) + "01";
    const W = reps.filter(r => !f.rep || r.id === f.rep).map(r => ({ n: r.name, w: state.visits.filter(v => repMatches(r, v) && v.dayKey >= wk).length, m: state.visits.filter(v => repMatches(r, v) && v.dayKey >= mo).length }));

    drawNeed(host, t, visitsSrc); drawToday(host, t, visitsSrc);
    const ndIn = host.querySelector("#nd-n");
    const setN = (n) => { n = Math.max(1, Math.min(60, parseInt(n, 10) || 14)); localStorage.setItem("pt-need-days", String(n)); ndIn.value = n; drawNeed(host, t); };
    ndIn.onchange = () => setN(ndIn.value); ndIn.oninput = () => { if (ndIn.value) setN(ndIn.value); };
    host.querySelectorAll(".ow-chip").forEach((b) => b.onclick = () => setN(b.dataset.d));

    // طباعة / تصدير ملخص الأداء كامل
    const parts = () => [
      { name: "Card summary", headers: ["Item", "Value"], rows: [
        ["Total reps", reps.filter(r => !f.rep || r.id === f.rep).length],
        ["Active reps", S.activeReps],
        ["Total registered doctors", [...state.doctors.values()].filter(d => (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area)).length],
        ["Planned visits", S.planned],
        ["Draft plan items", S.drafts],
        ["Completed visits", S.visitsCount],
        ["of them from plan items", S.plannedDone],
        ["Due items", S.due],
        ["Late visits", S.overdue.length],
        ["Plan completion rate", S.rate + "%"],
        ["Location-mismatch visits", S.mismatch]
      ] },
      { name: "Daily performance", headers: ["Today", "Planned", "Done", "Completion %", "Total visits"], rows: ds.map(x => [x.day, x.planned, x.executed, x.rate, x.visits]) },
      { name: "Rep performance", headers: ["Rep", "Planned", "Due", "Done", "Completion %", "Total visits", "Late", "Mismatch"], rows: R.map(x => [x.rep.name, x.planned, x.due, x.executed, x.rate, x.visits, x.overdue, x.mismatch]) },
      { name: "Visits by area", headers: ["Area", "Visits count"], rows: A.map(a => [a[0], a[1]]) }
    ];
    const meta = [periodLine(f.from, f.to), f.rep ? (state.reps.get(f.rep)?.name || f.rep) : "", f.area || ""].filter(Boolean);
    host.querySelector("#ov-print").onclick = () => printReport({ title: "Performance summary", sub: L("Overview of reps and visits", "Overview of reps and visits"), meta, parts: parts(), brand: state.branding });
    host.querySelector("#ov-xls").onclick = () => exportParts({ filename: `${L("performance-summary","performance-summary")}-${f.from}.xlsx`, parts: parts() });
  },
  destroy: destroyCharts
};
