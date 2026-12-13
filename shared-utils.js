import { DAYS, LOGIN_DOMAIN } from "./shared-constants.js";
import { dateLoc, isEn } from "./shared-i18n.js";

/* ---------- نصوص ---------- */
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩", FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function latinDigits(s) {
  return String(s ?? "").replace(/[٠-٩۰-۹]/g, ch => {
    const i = AR_DIGITS.indexOf(ch); return String(i >= 0 ? i : FA_DIGITS.indexOf(ch));
  });
}
export function normText(s) {
  return latinDigits(s).toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/^(د\.?|dr\.?|دكتور|الدكتور)\s+/i, "")
    .replace(/\s+/g, " ").trim();
}
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function normPhone(s) { return latinDigits(s).replace(/[^\d+]/g, ""); }
export function normCode(s) { return latinDigits(s).toLowerCase().replace(/[^a-z0-9_-]/g, ""); }
export function repEmail(code, suffix = "") {
  return `${normCode(code)}${suffix ? "." + suffix : ""}@${LOGIN_DOMAIN}`;
}

/* ---------- معرّف الطبيب (يمنع التكرار في نفس المنطقة) ---------- */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}
export function doctorId(name, area) { return "d_" + cyrb53(normText(name) + "|" + normText(area)); }

/* ---------- المسافة (Haversine) ---------- */
export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// يرجع { status, distance } — status: reference | matched | mismatch
export function evalLocation(pos, ref, radius) {
  if (!ref || typeof ref.lat !== "number" || typeof ref.lng !== "number") return { status: "reference", distance: null };
  const d = haversine(pos.lat, pos.lng, ref.lat, ref.lng);
  return { status: d <= radius ? "matched" : "mismatch", distance: Math.round(d) };
}

/* ---------- التواريخ (السبت أول الأسبوع) ---------- */
const p2 = n => String(n).padStart(2, "0");
export function dayKeyOf(d = new Date()) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
// قيمة نصية آمنة من أي نوع (لوثائق قديمة ناقصة الحقول)
export const S = v => (typeof v === "string" ? v : v == null ? "" : String(v));
const DAYKEY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const validDayKey = k => typeof k === "string" && DAYKEY_RE.test(k);
// يوم الزيارة المعتمد: من وقت السيرفر (serverTime) لا من حقل dayKey القابل للتزوير.
// لو الوقت لسه ما وصلش (زيارة لسه في الطابور) نرجع "" ليستخدم المتطبيق التاريخ المحلي مؤقتًا.
export function serverDayKey(x) {
  const t = x && x.serverTime;
  if (!t) return "";
  try {
    const d = typeof t.toDate === "function" ? t.toDate() : (t instanceof Date ? t : (typeof t.seconds === "number" ? new Date(t.seconds * 1000) : null));
    return d && !isNaN(d.getTime()) ? dayKeyOf(d) : "";
  } catch (e) { return ""; }
}
export function parseDayKey(k) { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); }
export function addDays(k, n) { const d = parseDayKey(k); d.setDate(d.getDate() + n); return dayKeyOf(d); }
export function weekStartOf(k = dayKeyOf()) {
  const d = parseDayKey(k); return addDays(k, -((d.getDay() + 1) % 7)); // السبت=6 → 0
}
export function dayIndexInWeek(k) { if (!validDayKey(k)) return 0; return (parseDayKey(k).getDay() + 1) % 7; } // 0..6 (6=الجمعة)
export function planDayKey(weekStart, i) { return addDays(weekStart, i); }
export function fmtDate(k) { if (!validDayKey(k)) return "—"; return parseDayKey(k).toLocaleDateString(dateLoc(), { weekday: "long", day: "numeric", month: "long" }); }
export function fmtShortDate(k) { if (!validDayKey(k)) return "—"; return parseDayKey(k).toLocaleDateString(dateLoc(), { day: "numeric", month: "short" }); }
export function fmtTime(ts) {
  const d = toDate(ts); return d ? d.toLocaleTimeString(dateLoc(), { hour: "2-digit", minute: "2-digit" }) : "—";
}
export function toDate(ts) {
  if (!ts) return null; if (ts.toDate) return ts.toDate(); const d = new Date(ts); return isNaN(d) ? null : d;
}
export function fmtDist(m) { return m == null ? "—" : m >= 1000 ? (m / 1000).toFixed(1) + (isEn() ? " km" : " km") : Math.round(m) + (isEn() ? " m" : " m"); }
export function pct(a, b) { return b > 0 ? Math.round(a * 100 / b) : 0; }
export function chunk(arr, n) { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; }
export function mapsLink(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
export function isoNow() { return new Date().toISOString(); }

/* ---------- الخطط ---------- */
// يحوّل خطة إلى عناصر مسطّحة: [{dayKey, doctorId, doctorName, area, specialty, order}]
export function planItems(plan) {
  if (!plan || !plan.days || !validDayKey(plan.weekStart)) return [];
  const out = [];
  DAYS.forEach((d, i) => {
    (Array.isArray(plan.days[d.key]) ? plan.days[d.key] : []).forEach((it, order) => {
      if (plan.status === "approved" && plan.approvedVisits && !plan.approvedVisits[d.key]?.includes(it.doctorId)) return;
      out.push({ ...it, dayKey: planDayKey(plan.weekStart, i), order, planId: plan.id });
    });
  });
  return out;
}
export function visitKeyFor(item) { return item.dayKey + "|" + item.doctorId; }

/* ---------- استيراد Excel ---------- */
const COLS = {
  name: ["اسم الطبيب", "الاسم", "الطبيب", "اسم الدكتور", "الدكتور", "name", "doctor", "doctor name", "dr name", "dr"],
  specialty: ["التخصص", "تخصص", "specialty", "speciality", "specialization"],
  area: ["المنطقة", "منطقة", "المدينة", "area", "region", "city", "district"],
  address: ["العنوان", "عنوان", "address", "location"],
  phone: ["رقم الهاتف", "الهاتف", "التليفون", "تليفون", "الموبايل", "موبايل", "رقم الموبايل", "phone", "mobile", "tel", "phone number"],
  repName: ["اسم المندوب", "المندوب", "كود المندوب", "اسم المندوب المسؤول", "rep", "rep name", "rep code", "rep_code", "repcode", "medical rep"]
};
export function mapColumns(headers) {
  const map = {}, norm = headers.map(h => normText(h));
  for (const [field, names] of Object.entries(COLS)) {
    const set = names.map(normText);
    const idx = norm.findIndex(h => set.includes(h));
    if (idx >= 0) map[field] = idx;
  }
  return map;
}
// rows: مصفوفة صفوف (الصف الأول عناوين). existingIds: Set. يرجع صفوفًا مع الحالة
export function parseDoctorRows(rows, existingIds = new Set()) {
  if (!rows.length) return { map: {}, items: [], error: "The file is empty" };
  const map = mapColumns(rows[0].map(String));
  if (map.name === undefined) return { map, items: [], error: "No doctor name column found. Use the ready template." };
  const seen = new Set(), items = [];
  rows.slice(1).forEach((r, i) => {
    if (!r || r.every(c => String(c ?? "").trim() === "")) return;
    const g = f => map[f] === undefined ? "" : String(r[map[f]] ?? "").trim();
    const it = {
      line: i + 2, name: g("name"), specialty: g("specialty"), area: g("area"), address: g("address"),
      phone: normPhone(g("phone")), repName: g("repName").replace(/\s+/g, " ")
    };
    if (!it.name || !it.area) { it.state = "incomplete"; it.reason = !it.name ? "Name missing" : "Area missing"; }
    else {
      it.id = doctorId(it.name, it.area);
      if (seen.has(it.id)) { it.state = "dupfile"; it.reason = "Duplicate inside the file"; }
      else if (existingIds.has(it.id)) { it.state = "dupdb"; it.reason = "Already exists"; seen.add(it.id); }
      else { it.state = "ok"; seen.add(it.id); }
    }
    items.push(it);
  });
  return { map, items, error: null };
}
export const DOCTOR_TEMPLATE_HEADERS = ["Doctor name", "Specialty", "Area", "Address", "Phone", "Rep name"];

/* ---------- لقب الدكتور: يُعرض تلقائيًا قبل كل اسم طبيب ولا يتكرر ---------- */
const DR_RE = /^(الدكتور|دكتور|د\.|د\/|د\s|dr[.\s])/i;
export function drName(n) { const s = (typeof n === "string" ? n : n == null ? "" : String(n)).trim(); return !s || DR_RE.test(s) ? s : "Dr. " + s; }
export function stripDr(n) { const s = (typeof n === "string" ? n : n == null ? "" : String(n)).trim(); return s.replace(/^(الدكتور|دكتور|د\.|د\/|د\s|dr[.\s])\s*/i, ""); }
export function drDays(days) { const o = {}; Object.entries(days && typeof days === "object" ? days : {}).forEach(([k, a]) => { o[k] = Array.isArray(a) ? a.map(it => it && typeof it === "object" ? { ...it, doctorName: drName(it.doctorName) } : it) : a; }); return o; }
