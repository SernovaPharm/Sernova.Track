import { state, areaAllowed } from "./dash-data.js";
import { dayKeyOf, weekStartOf, S } from "./shared-utils.js";
import { isEn } from "./shared-i18n.js";
// نص حسب لغة الواجهة: (عربي، إنجليزي) — الأدمن إنجليزي، المشرف عربي
export const L = (ar, en) => (isEn() ? en : ar);
export const today = () => dayKeyOf();
// قايمة المناديب = سجلات الموظفين في Field Force، ومربوطة بحساب الدخول لو موجود.
// أي حساب دخول مالوش سجل موظف (حساب قديم/تجريبي) مش بيظهر هنا.
export const repsList = () => {
  const norm = (v) => String(v || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
  const accounts = [...state.reps.values()];
  const emps = (typeof window !== "undefined" && window.__ptFF && window.__ptFF.employees) || [];
  const list = (emps.length ? emps : accounts.map((r) => ({ id: r.id, name: r.name, code: r.code, area: r.area, __acct: r.id })))
    .map((e) => {
      const acc = e.__acct ? accounts.find((a) => a.id === e.__acct) : accounts.find((a) => norm(a.code) === norm(e.code) || norm(a.name) === norm(e.name));
      return {
        id: acc ? acc.id : "emp:" + e.id, accountId: acc ? acc.id : "", empId: e.id,
        name: S(e.name || (acc && acc.name) || ""), code: String(e.code || (acc && acc.code) || "").toUpperCase(),
        area: S(e.area || (acc && acc.area) || ""), team: S(e.team || ""),
        status: acc ? (acc.status || "") : "no login", hasLogin: !!acc
      };
    });
  return list.sort((a, b) => a.name.localeCompare(b.name, "ar"));
};
// مطابقة عنصر (زيارة/بند خطة) بمندوب مختار: بالحساب أو بالكود أو بالاسم
export const repMatches = (sel, o) => {
  if (!sel) return true;
  if (sel.accountId && o.repId === sel.accountId) return true;
  const norm = (v) => String(v || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
  if (sel.code && o.repCode && norm(o.repCode) === norm(sel.code)) return true;
  if (sel.name && o.repName && norm(o.repName) === norm(sel.name)) return true;
  return false;
};
export const findRep = (id) => repsList().find((r) => r.id === id || r.accountId === id) || null;
// فلتر المندوب: يقبل زيارة أو دكتور (repId / repName / repCode)
export const repOk = (f, obj) => {
  if (!f || !f.rep) return true;
  const sel = findRep(f.rep);
  return sel ? repMatches(sel, obj || {}) : true;
};
// المناطق المتاحة للفلترة: لو المستخدم مقيّد بمناطق معينة من شاشة الصلاحيات، تظهر هي فقط
export const areasList = () => [...new Set([...state.doctors.values()].map(d => S(d.area)).concat([...state.reps.values()].map(r => S(r.area))).filter(Boolean))].filter(a => areaAllowed(a)).sort((a, b) => a.localeCompare(b, "ar"));
export function newFilters(preset = "today") {
  const t = today();
  return { rep: "", area: "", from: preset === "week" ? weekStartOf(t) : preset === "month" ? t.slice(0, 8) + "01" : t, to: t };
}
export const repName = id => state.reps.get(id)?.name || "—";
export const isReady = (...k) => k.every(x => state.ready[x]);
