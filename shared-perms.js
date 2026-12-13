// مصفوفة الصلاحيات: تُحفظ في Firestore في مجموعة perms/{uid}
// القاعدة الآمنة: أي صلاحية غير مكتوبة = مسموحة. الحجب فقط عند وجود false صريحة.
// يعني مستخدم بلا مستند صلاحيات يرى كل شيء كما هو الآن.

export const GROUPS = [
  {
    g: "tabs", l: "Rep app tabs", who: "rep", items: [
      { k: "today", l: "Today tab" },
      { k: "plan", l: "Plan tab" },
      { k: "doctors", l: "Doctors tab" },
      { k: "history", l: "History tab" }
    ]
  },
  {
    g: "pages", l: "Dashboard pages", who: "mgr", items: [
      { k: "overview", l: "Overview" },
      { k: "ff-employees", l: "Employees (Field Force)" },
      { k: "ff-managers", l: "Field Force managers" },
      { k: "ff-teams", l: "Teams" },
      { k: "ff-products", l: "Products" },
      { k: "customers", l: "Customers" },
      { k: "reps", l: "Reps" },
      { k: "managers", l: "Managers" },
      { k: "doctors", l: "Doctors" },
      { k: "plans", l: "Weekly plans" },
      { k: "visits", l: "Visits log" },
      { k: "map", l: "Tracking map" },
      { k: "reports", l: "Reports center" },
      { k: "settings", l: "Settings" }
    ]
  },
  {
    g: "reports", l: "Reports", who: "any", items: [
      { k: "daily", l: "Daily report" },
      { k: "weekly", l: "Weekly report" },
      { k: "monthly", l: "Monthly report" },
      { k: "rep", l: "Rep performance report" },
      { k: "area", l: "Area performance report" },
      { k: "mismatch", l: "Mismatched visits" },
      { k: "late", l: "Late visits" },
      { k: "doctors", l: "Doctors who were visited" },
      { k: "plan", l: "Planned vs done comparison" }
    ]
  },
  {
    g: "actions", l: "Buttons and actions", who: "any", items: [
      { k: "print", l: "Print / PDF" },
      { k: "export", l: "Export Excel" },
      { k: "addDoctor", l: "Add doctor (in the rep app)" },
      { k: "unplanned", l: "Log an unplanned visit" }
    ]
  }
];

export const group = (g) => GROUPS.find((x) => x.g === g);

// تاريخ اليوم بتوقيت الجهاز بصيغة YYYY-MM-DD
export function todayKey(d) {
  const x = d || new Date();
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
}
const DK = /^\d{4}-\d{2}-\d{2}$/;
// مدى التاريخ لصلاحية واحدة: {from,to} (كلاهما اختياري). نص فاضي = بلا حد.
export function rangeOf(perms, g, k) {
  const r = perms && perms.ranges && perms.ranges[g] && perms.ranges[g][k];
  if (!r || typeof r !== "object") return { from: "", to: "" };
  return { from: DK.test(r.from || "") ? r.from : "", to: DK.test(r.to || "") ? r.to : "" };
}
// حالة المدى الآن: none (بلا مدى) | before (لسه ما بدأ) | active (ساري) | expired (انتهى)
export function rangeState(perms, g, k, today) {
  const r = rangeOf(perms, g, k), t = today || todayKey();
  if (!r.from && !r.to) return "none";
  if (r.from && t < r.from) return "before";
  if (r.to && t > r.to) return "expired";
  return "active";
}

// صلاحية واحدة: غير محددة = مسموحة. لو الخانة مفعّلة وليها مدى تاريخ، تسري داخل المدى فقط.
// الخانة الملغاة = محجوبة دائمًا (المدى لا يفتحها).
export function can(perms, g, k, today) {
  if (!perms || !perms[g] || typeof perms[g] !== "object") return true;
  if (perms[g][k] === false) return false;
  const st = rangeState(perms, g, k, today);
  return st === "none" || st === "active";
}

// بصمة الحالة الفعلية الآن (تتغير لما يمر تاريخ مدى حتى لو المستند ما اتغيرش)
export function effSig(perms, today) {
  const t = today || todayKey();
  const o = [];
  GROUPS.forEach((gr) => gr.items.forEach((it) => { if (!can(perms, gr.g, it.k, t)) o.push(gr.g + "." + it.k); }));
  return o.join(",") + "|" + (areaList(perms) || []).join(",");
}

// المناطق المسموحة: null أو مصفوفة فاضية = كل المناطق
export function areaList(perms) {
  const a = perms && perms.areas;
  return Array.isArray(a) && a.length ? a.map((x) => String(x)) : null;
}
export function areaOk(perms, area) {
  const L = areaList(perms);
  if (!L) return true;
  return L.indexOf(String(area || "")) >= 0;
}

// كل الصلاحيات مفتوحة (لإرجاع المستخدم للافتراضي)
export function allOn() {
  const o = {};
  GROUPS.forEach((gr) => { o[gr.g] = {}; gr.items.forEach((it) => { o[gr.g][it.k] = true; }); });
  o.areas = [];
  o.ranges = {};
  return o;
}

// عدد الصلاحيات المقيّدة (للعرض فقط)
export function restrictedCount(perms) {
  if (!perms) return 0;
  let n = 0;
  GROUPS.forEach((gr) => gr.items.forEach((it) => { if (can(perms, gr.g, it.k) === false) n++; }));
  if (areaList(perms)) n++;
  return n;
}
