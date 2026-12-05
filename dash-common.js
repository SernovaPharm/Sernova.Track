import { state, areaAllowed } from "./dash-data.js";
import { dayKeyOf, weekStartOf, S } from "./shared-utils.js";
export const today = () => dayKeyOf();
export const repsList = () => [...state.reps.values()].sort((a, b) => S(a.name).localeCompare(S(b.name), "ar"));
// المناطق المتاحة للفلترة: لو المستخدم مقيّد بمناطق معينة من شاشة الصلاحيات، تظهر هي فقط
export const areasList = () => [...new Set([...state.doctors.values()].map(d => S(d.area)).concat([...state.reps.values()].map(r => S(r.area))).filter(Boolean))].filter(a => areaAllowed(a)).sort((a, b) => a.localeCompare(b, "ar"));
export function newFilters(preset = "today") {
  const t = today();
  return { rep: "", area: "", from: preset === "week" ? weekStartOf(t) : preset === "month" ? t.slice(0, 8) + "01" : t, to: t };
}
export const repName = id => state.reps.get(id)?.name || "—";
export const isReady = (...k) => k.every(x => state.ready[x]);
