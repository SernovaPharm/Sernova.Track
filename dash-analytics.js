// دوال تحليل بحتة (بدون واجهة) تعتمد على بيانات الخطط والزيارات
import { planItems, addDays, pct } from "./shared-utils.js";

export function dateRange(from, to) { const o = []; for (let d = from; d <= to; d = addDays(d, 1)) o.push(d); return o; }

// عناصر الخطط المعتمدة داخل فترة
export function plannedIn(plans, from, to, f = {}) {
  const out = [];
  plans.forEach(pl => {
    if (pl.status !== "submitted" && pl.status !== "approved") return;
    if (f.rep && pl.repId !== f.rep) return;
    planItems(pl).forEach(it => {
      if (it.dayKey < from || it.dayKey > to) return;
      if (f.area && it.area !== f.area) return;
      out.push({ ...it, repId: pl.repId, repName: pl.repName });
    });
  });
  return out;
}
export function visitsIn(visits, from, to, f = {}) {
  return visits.filter(v => v.dayKey >= from && v.dayKey <= to && (!f.rep || v.repId === f.rep) && (!f.area || v.area === f.area));
}
export function doneKeySet(visits) {
  const s = new Set(); visits.forEach(v => { if (v.planDate) s.add(v.repId + "|" + v.planDate + "|" + v.doctorId); }); return s;
}
export function isDone(it, doneSet) { return doneSet.has(it.repId + "|" + it.dayKey + "|" + it.doctorId); }

export function summarize(plans, visits, from, to, today, f = {}) {
  const items = plannedIn(plans, from, to, f), vs = visitsIn(visits, from, to, f);
  const done = doneKeySet(visits);
  const dueItems = items.filter(i => i.dayKey <= today);
  const executed = dueItems.filter(i => isDone(i, done)).length;
  const overdue = items.filter(i => i.dayKey < today && !isDone(i, done));
  return {
    items, visits: vs, planned: items.length, due: dueItems.length, executed, overdue,
    visitsCount: vs.length, plannedDone: executed,
    rate: pct(executed, dueItems.length),
    mismatch: vs.filter(v => v.locationStatus === "mismatch").length,
    matched: vs.filter(v => v.locationStatus === "matched").length,
    reference: vs.filter(v => v.locationStatus === "reference").length,
    activeReps: new Set(vs.map(v => v.repId)).size
  };
}
export function dailySeries(plans, visits, days, today, f = {}) {
  const done = doneKeySet(visits);
  return days.map(d => {
    const items = plannedIn(plans, d, d, f), due = d <= today ? items : [];
    const ex = due.filter(i => isDone(i, done)).length;
    return { day: d, planned: items.length, executed: ex, visits: visitsIn(visits, d, d, f).length, rate: pct(ex, due.length) };
  });
}
export function byRep(reps, plans, visits, from, to, today, f = {}) {
  return reps.filter(r => !f.rep || r.id === f.rep).map(r => {
    const s = summarize(plans, visits, from, to, today, { ...f, rep: r.id });
    return { rep: r, planned: s.planned, due: s.due, executed: s.executed, visits: s.visits.length, rate: s.rate, mismatch: s.mismatch, overdue: s.overdue.length };
  });
}
export function byArea(visits) {
  const m = new Map(); visits.forEach(v => m.set(v.area || "غير محدد", (m.get(v.area || "غير محدد") || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
