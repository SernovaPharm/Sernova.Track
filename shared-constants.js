export const APP_NAME = "PharmaTrack";
export const MATCH_RADIUS_M = 150;      // نصف قطر مطابقة موقع العيادة
export const MAX_ACCURACY_M = 100;      // أقصى دقة GPS مقبولة (متر)
export const ACCEPT_ACCURACY_M = 400;   // أقصى دقة تُقبل مع تسجيل «دقة ضعيفة» (تُسجَّل للمدير)
export const GPS_ATTEMPTS = 3;          // عدد محاولات تحديد الموقع
export const GPS_WATCH_MS = 8000;       // مدة المراقبة الأخيرة لالتقاط أفضل قراءة
export const GPS_TIMEOUT_MS = 15000;
export const LOGIN_DOMAIN = "pharmatrack.local";
export const PIN_LENGTH = 8;

// الأسبوع: السبت → الخميس، والجمعة إجازة
export const DAYS = [
  { key: "sat", name: "السبت" },
  { key: "sun", name: "الأحد" },
  { key: "mon", name: "الاثنين" },
  { key: "tue", name: "الثلاثاء" },
  { key: "wed", name: "الأربعاء" },
  { key: "thu", name: "الخميس" }
];

export const LOC_STATUS = {
  matched: { label: "", cls: "success" },   // بطلب من البشمهندس (10 ديسمبر): الشيب الأخضر «جوّه الحدود» ميتعرضش في الواجهة
  mismatch: { label: "برّه الحدود", cls: "danger" },
  reference: { label: "موقع مرجعي", cls: "gold" },
  pending: { label: "بانتظار المزامنة", cls: "secondary" },
  missing: { label: "مفيش بيانات موقع", cls: "secondary" }
};
// حالة مراجعة المدير للزيارة المشكوك في موقعها
export const REVIEW_STATUS = {
  pending: "قيد المراجعة",
  confirmed: "تم تأكيد الموقع",
  approved: "تم اعتماد الزيارة",
  rejected: "مرفوضة"
};
export const VISIT_KIND = { planned: "مخططة", late: "متأخرة", unplanned: "غير مخططة" };
export const VISIT_TYPE = { single: "فردية", double: "مزدوجة" };
export const COLORS = {
  navy: "#0F1B33", navy2: "#1B2C52", gold: "#C9962B", gold2: "#E8D5A3",
  bg: "#F6F7FB", success: "#1E8E5A", danger: "#C62F3E"
};
