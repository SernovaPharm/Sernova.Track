// مصفوفة الصلاحيات: تُحفظ في Firestore في مجموعة perms/{uid}
// القاعدة الآمنة: أي صلاحية غير مكتوبة = مسموحة. الحجب فقط عند وجود false صريحة.
// يعني مستخدم بلا مستند صلاحيات يرى كل شيء كما هو الآن.

export const GROUPS = [
  {
    g: "tabs", l: "تابات تطبيق المندوب", who: "rep", items: [
      { k: "today", l: "تاب اليوم" },
      { k: "plan", l: "تاب الخطة" },
      { k: "doctors", l: "تاب الأطباء" },
      { k: "history", l: "تاب السجل" }
    ]
  },
  {
    g: "pages", l: "صفحات لوحة المدير", who: "mgr", items: [
      { k: "overview", l: "الرئيسية" },
      { k: "reps", l: "المناديب" },
      { k: "managers", l: "المديرون" },
      { k: "doctors", l: "الأطباء" },
      { k: "plans", l: "الخطط الأسبوعية" },
      { k: "visits", l: "سجل الزيارات" },
      { k: "map", l: "خريطة المتابعة" },
      { k: "reports", l: "مركز التقارير" },
      { k: "settings", l: "الإعدادات" }
    ]
  },
  {
    g: "reports", l: "التقارير", who: "any", items: [
      { k: "daily", l: "تقرير يومي" },
      { k: "weekly", l: "تقرير أسبوعي" },
      { k: "monthly", l: "تقرير شهري" },
      { k: "rep", l: "تقرير أداء مندوب" },
      { k: "area", l: "تقرير أداء منطقة" },
      { k: "mismatch", l: "الزيارات غير المطابقة" },
      { k: "late", l: "الزيارات المتأخرة" },
      { k: "doctors", l: "الأطباء الذين تمت زيارتهم" },
      { k: "plan", l: "مقارنة المخطط والمنفذ" }
    ]
  },
  {
    g: "actions", l: "أزرار وعمليات", who: "any", items: [
      { k: "print", l: "الطباعة / PDF" },
      { k: "export", l: "تصدير Excel" },
      { k: "addDoctor", l: "إضافة طبيب (عند المندوب)" },
      { k: "unplanned", l: "تسجيل زيارة غير مخططة" }
    ]
  }
];

export const group = (g) => GROUPS.find((x) => x.g === g);

// صلاحية واحدة: غير محددة = مسموحة
export function can(perms, g, k) {
  if (!perms || !perms[g] || typeof perms[g] !== "object") return true;
  return perms[g][k] !== false;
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
