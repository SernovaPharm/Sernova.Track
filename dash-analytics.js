// دوال تحليل بحتة (بدون واجهة) تعتمد على بيانات الخطط والزيارات
import { planItems, addDays, pct } from "./shared-utils.js";
import { findRep, repMatches, repsList } from "./dash-common.js";

export function dateRange(from, to) { const o = []; for (let d = from; d <= to; d = addDays(d, 1)) o.push(d); return o; }

// عناصر الخطط المعتمدة داخل فترة
export function plannedIn(plans, from, to, f = {}, withDrafts = false) {
  const out = [];
  const sel = f.rep ? findRep(f.rep) : null;
  plans.forEach(pl => {
    const okStatus = pl.status === "submitted" || pl.status === "approved" || (withDrafts && pl.status === "draft");
    if (!okStatus) return;
    if (sel && !repMatches(sel, pl)) return;
    planItems(pl).forEach(it => {
      if (it.dayKey < from || it.dayKey > to) return;
      if (f.area && it.area !== f.area) return;
      out.push({ ...it, repId: pl.repId, repName: pl.repName, repCode: pl.repCode || "", status: pl.status });
    });
  });
  return out;
}
export function visitsIn(visits, from, to, f = {}) {
  const sel = f.rep ? findRep(f.rep) : null;
  return visits.filter(v => v.dayKey >= from && v.dayKey <= to && (!sel || repMatches(sel, v)) && (!f.area || v.area === f.area));
}
// بند الخطة يتحسب منفّذ لو فيه زيارة لنفس المندوب ونفس الدكتور في نفس اليوم (حتى لو planDate فاضي)
export function doneKeySet(visits) {
  const s = new Set();
  visits.forEach(v => {
    if (!v.doctorId) return;
    if (v.dayKey) s.add(v.repId + "|" + v.dayKey + "|" + v.doctorId);
    if (v.planDate) s.add(v.repId + "|" + v.planDate + "|" + v.doctorId);
  });
  return s;
}
export function isDone(it, doneSet) { return doneSet.has(it.repId + "|" + it.dayKey + "|" + it.doctorId); }

export function summarize(plans, visits, from, to, today, f = {}) {
  const items = plannedIn(plans, from, to, f), vs = visitsIn(visits, from, to, f);
  const drafts = plannedIn(plans, from, to, f, true).filter(i => i.status === "draft");
  const done = doneKeySet(visits);
  const dueItems = items.filter(i => i.dayKey <= today);
  const executed = dueItems.filter(i => isDone(i, done)).length;
  const overdue = items.filter(i => i.dayKey < today && !isDone(i, done));
  return {
    items, visits: vs, planned: items.length, due: dueItems.length, executed, overdue, drafts: drafts.length,
    visitsCount: vs.length, plannedDone: executed,
    rate: pct(executed, dueItems.length),
    mismatch: vs.filter(v => v.locationStatus === "mismatch").length,
    matched: vs.filter(v => v.locationStatus === "matched").length,
    reference: vs.filter(v => v.locationStatus === "reference").length,
    activeReps: (() => {
      const emps = repsList();
      const acct = new Map(emps.filter(e => e.accountId).map(e => [e.accountId, e.id]));
      const set = new Set();
      vs.forEach(v => { const e = acct.get(v.repId); if (e) set.add(e); });
      return set.size;
    })()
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
  const m = new Map(); visits.forEach(v => m.set(v.area || "Not set", (m.get(v.area || "Not set") || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
