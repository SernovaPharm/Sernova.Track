// الترجمة الثنائية (عربي/إنجليزي): المفتاح هو النص العربي الأصلي، والقيمة هي الإنجليزية.
// الافتراضي عربي. الاختيار يُحفظ في localStorage ويغيّر الاتجاه وملف Bootstrap تلقائيًا.
import { translateData, addPhrases } from "./shared-i18n-data.js";
const KEY = "pt-lang";
let lang = localStorage.getItem(KEY) || "ar";
export const getLang = () => lang;
const listeners = new Set();

export const dateLoc = () => (lang === "en" ? "en-GB" : "ar-EG-u-nu-latn");
export const isEn = () => lang === "en";
export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// النسخة الإنجليزية لكل نص عربي في الواجهة. أي نص غير موجود هنا يبقى عربيًا كما هو.
const EN = {
  "الحساب boles@pharmatrack.local له مستند profiles لكن حقل role قيمته \"rep\" وليس manager أو supervisor. صحّح القيمة.": "The account boles@pharmatrack.local has a profiles document but its role field is \"rep\", not manager or supervisor. Correct the value.",
  "لإزالة الشعار: احفظ بدون اختيار صورة مع ترك حقل الملف فارغًا لن يغيّر الشعار — للإزالة اضغط «إزالة الشعار».": "To remove the logo press \"Remove logo\". Saving with an empty file field will not change the logo.",
  "كود المندوب": "Rep code",
  "كود المندوب *": "Rep code *",
  "الرقم السري": "PIN",
  "عربي": "Arabic",
  "الصلاحيات": "Permissions",
  "المتابعة": "Follow-up",
  "الإدارة": "Administration",
  "تصغير القائمة": "Collapse menu",
  "توسيع القائمة": "Expand menu",
  "مثال: R001": "Example: R001",
  "مثال: أحمد عبد الله": "Example: Ahmed Abdullah",
  "مثال: سرنوفا فارما": "Example: Sernova Pharma",
  "نسخة تجريبية · الرئيسية": "Demo version · Home",
  "تسجيل زيارة غير مخططة": "Log an unplanned visit",
  "زيارات اليوم": "Today's visits",
  "اضغط على أي مندوب لفتح ملفه الكامل": "Tap any rep to open his full profile",
  "🔍 ابحث بأي جزء من الاسم أو الكود أو الهاتف · Search": "🔍 Search by any part of the name, code or phone",
  "لا توجد زيارات مخططة اليوم": "No planned visits today",
  "هذا الأسبوع": "This week",
  "الأسبوع القادم": "Next week",
  "(الجمعة إجازة)": "(Friday is off)",
  "معتمدة من المدير": "Approved by the manager",
  "خطتك معتمدة من المدير. نفّذها كما هي، واطلب منه إعادة الفتح إذا احتجت تعديلًا.": "Your plan is approved by the manager. Carry it out as is, and ask him to reopen it if you need changes.",
  "مكرر في الأسبوع": "Duplicate in the week",
  "مرات": "times",
  "مرجعي": "Reference",
  "بحث بالاسم أو المنطقة...": "Search by name or area...",
  "استيراد من إكسل": "Import from Excel",
  "بحث بالاسم...": "Search by name...",
  "موقعك الحالي": "Your current location",
  "اضغط الزرار عشان يتحدد موقعك. بيتحدد لحظة الضغط بس.": "Press the button to get your location. It is taken only at the moment you press.",
  "تحديد موقعي": "Get my location",
  "مزدوجة (مع مدير)": "Double (with a manager)",
  "المدير الذي كان معك": "The manager who was with you",
  "المنتجات التي تم عرضها": "Products presented",
  "العينات المقدمة": "Samples given",
  "ملاحظات الزيارة": "Visit notes",
  "تمت الزيارة": "Visit done",
  "موقعك بيتحدد لحظة الضغط على تحديد الموقع أو تمت الزيارة فقط، ولا يتم تتبعك بعد ذلك. لا يمكن تعديل الزيارة بعد حفظها.": "Your location is taken only when you press Get my location or Visit done, and you are not tracked after that. A visit cannot be edited after it is saved.",
  "اكتب ملخص الزيارة (إجباري)": "Write a visit summary (required)",
  "كود:": "Code:",
  "السابق": "Previous",
  "التالي": "Next",
  "إضافة مندوب جديد": "Add a new rep",
  "املأ البيانات الأساسية، وسيدخل المندوب بالكود والرقم السري": "Fill in the basic details; the rep will log in with the code and PIN",
  "البيانات الأساسية": "Basic details",
  "الاسم بالكامل *": "Full name *",
  "المنطقة المسؤول عنها": "Area responsible for",
  "البريد الإلكتروني (اختياري)": "Email (optional)",
  "بيانات الدخول": "Login details",
  "PIN مبدئي * (6 أرقام)": "Initial PIN * (6 digits)",
  "PIN مبدئي * (8 أرقام)": "Initial PIN * (8 digits)",
  "PIN جديد (8 أرقام)": "New PIN (8 digits)",
  "الرقم الجديد (8 أرقام)": "New PIN (8 digits)",
  "الرقم السري المبدئي يجب أن يكون 8 أرقام": "The initial PIN must be 8 digits",
  "الرقم السري يجب أن يكون 8 أرقام": "The PIN must be 8 digits",
  "الرقم الجديد يجب أن يكون 8 أرقام": "The new PIN must be 8 digits",
  "محاولات كثيرة غلط. جرّب تاني بعد 1 دقيقة": "Too many wrong attempts. Try again in 1 minute",
  "محاولات كثيرة غلط. جرّب تاني بعد 5 دقايق": "Too many wrong attempts. Try again in 5 minutes",
  "محاولات كثيرة غلط. جرّب تاني بعد 15 دقايق": "Too many wrong attempts. Try again in 15 minutes",
  "حفظ وإنشاء الحساب": "Save and create account",
  "مندوب جديد": "New rep",
  "بعد الحفظ تسلّم المندوب الكود والـ PIN. يستطيع إضافة صورته بنفسه من التطبيق.": "After saving, give the rep the code and PIN. He can add his own photo from the app.",
  "البريد الإلكتروني للدخول *": "Login email *",
  "كلمة المرور * (6 أحرف على الأقل)": "Password * (at least 6 characters)",
  "يدخل المشرف لوحة التحكم بهذا البريد وكلمة المرور، ويرى فريقه فقط. اسمه سيظهر تلقائيًا للمناديب في اختيار «مع المدير» للزيارة المزدوجة.": "The supervisor logs in to the dashboard with this email and password and sees his team only. His name will automatically appear to reps when choosing \"with manager\" for a double visit.",
  "إنشاء الحساب": "Create account",
  "بحث بالاسم": "Search by name",
  "تصدير Excel": "Export Excel",
  "نموذج Excel جاهز": "Ready Excel template",
  "اسم الطبيب...": "Doctor name...",
  "أسبوع": "Week",
  "فردية / مزدوجة": "Single / Double",
  "بحث (طبيب / ملاحظات / منتج)": "Search (doctor / notes / product)",
  "سجل الزيارات": "Visits log",
  "التاريخ ▼": "Date ▼",
  "زيارة في الفترة": "visits in period",
  "داخل المنطقة": "Inside the area",
  "تحتاج مراجعة": "Needs review",
  "مندوب نشط": "Active rep",
  "لا توجد زيارات في هذه الفترة.": "No visits in this period.",
  "خارج المنطقة": "Outside the area",
  "بدون موقع مرجعي": "No reference location",
  "مخططة لم تُنفذ": "Planned, not done",
  "موقع العميل": "Client location",
  "اضغط على اسم مندوب بالأعلى للتركيز على مساره وزياراته": "Tap a rep name above to focus on his route and visits",
  "خريطة": "Map",
  "قمر صناعي": "Satellite",
  "هجين (قمر + أسماء)": "Hybrid (satellite + labels)",
  "نوع التقرير": "Report type",
  "عرض التقرير": "View report",
  "الفترة:": "Period:",
  "اختر نوع التقرير ثم اضغط عرض التقرير": "Choose a report type then press View report",
  "طباعة A4": "Print A4",
  "فحص الصلاحيات": "Permissions check",
  "تنظيف البيانات": "Data cleanup",
  "يمسح نهائيًا من قاعدة البيانات كل الخطط والزيارات والإشعارات والسجل القديم التي لا تتبع مندوبًا أو طبيبًا موجودًا الآن. لا يمسّ حسابك ولا الشعار ولا المنتجات ولا المناديب والأطباء الحاليين.": "Permanently deletes from the database all plans, visits, notifications and old logs that do not belong to a rep or doctor that exists now. It does not touch your account, the logo, the products, or the current reps and doctors.",
  "تنظيف البيانات القديمة": "Clean up old data",
  "هوية الشركة (تظهر في شاشات الدخول وأعلى التطبيق وعلى التقارير المطبوعة)": "Company identity (shown on login screens, the top of the app and printed reports)",
  "اسم الشركة / التطبيق": "Company / app name",
  "الشعار (PNG أو JPG — يُضغط تلقائيًا)": "Logo (PNG or JPG, compressed automatically)",
  "حفظ الهوية": "Save identity",
  "لا يوجد شعار محفوظ": "No saved logo",
  "إزالة الشعار": "Remove logo",
  "المنتجات التي يعرضها المناديب": "Products the reps present",
  "تظهر هذه المنتجات للمندوب كاقتراحات جاهزة أثناء تسجيل الزيارة.": "These products appear to the rep as ready suggestions while logging a visit.",
  "المديرون (لزيارة Double)": "Managers (for Double visits)",
  "عند تسجيل زيارة مزدوجة يختار المندوب اسم المدير الذي كان معه من هذه القائمة، وتظهر الزيارة في السجل والتقارير باسمه.": "When logging a double visit, the rep picks the name of the manager who was with him from this list, and the visit appears in the log and reports under his name.",
  "زيارات السبت": "Saturday visits",
  "زيارات الأحد": "Sunday visits",
  "زيارات الاثنين": "Monday visits",
  "زيارات الثلاثاء": "Tuesday visits",
  "زيارات الأربعاء": "Wednesday visits",
  "زيارات الخميس": "Thursday visits",
  "ابحث بأي حرف من اسم المدير ثم اختر الاسم...": "Type any letters of the manager's name, then pick", "القائمة فارغة": "The list is empty", "لا نتائج. اكتب الاسم واضغط +": "No results. Type the name and press +",
  // ==== عناصر مشتركة ====
  "تسجيل الخروج": "Sign out", "دخول": "Sign in", "حفظ": "Save", "إلغاء": "Cancel", "حذف": "Delete",
  "تأكيد": "Confirm", "عرض": "View", "اعتماد": "Approve", "إعادة فتح": "Reopen", "إغلاق": "Close",
  "جاري التحميل...": "Loading...", "جاري الحفظ...": "Saving...", "جاري الفحص...": "Checking...", "جاري المسح...": "Cleaning...",
  "بحث": "Search", "الكل": "All", "اليوم": "Today", "الأسبوع الحالي": "This week", "إضافة": "Add", "تعيين": "Assign", "تحديث": "Update",
  "تم الحفظ": "Saved", "تم الحذف": "Deleted", "تم": "Done", "لم تتم": "Not done", "أو": "Or", "ثم": "Then",
  "حدث خطأ غير متوقع": "Unexpected error", "إعادة المحاولة": "Retry", "لا نتائج": "No results", "لا توجد بيانات": "No data",
  "غير متصل": "Offline", "متصل": "Online", "بانتظار المزامنة": "Pending sync", "عاد الاتصال. جاري مزامنة الزيارات": "Connection restored. Syncing visits",
  "- ستتم المزامنة عند توفر الإنترنت": "- will sync when internet is back",
  "لا يوجد اتصال بالإنترنت": "No internet connection",
  "البريد الإلكتروني": "Email", "كلمة المرور": "Password", "كلمة المرور 6 أحرف على الأقل": "Password, at least 6 characters",
  "البريد أو كلمة المرور غير صحيحة": "Incorrect email or password", "محاولات كثيرة. انتظر قليلًا": "Too many attempts. Wait a bit",
  "محاولات كثيرة خاطئة. انتظر قليلًا ثم أعد المحاولة": "Too many wrong attempts. Wait a bit and try again",
  "كل دبوس = موقع سجّله المندوب (بصورته واسمه). اضغط على اسم مندوب بالأعلى للتركيز على مساره.": "Each pin is a location the rep recorded (with their photo and name). Tap a rep above to focus on their route.", "إشعارات الهاتف": "Phone notifications", "تشغيل إشعارات الهاتف": "Turn on phone notifications", "الإشعارات تعمل على هذا الجهاز": "Notifications are on for this device", "اسمح بالإشعارات ليصلك تنبيه عند وصول رسالة أو اعتماد خطة": "Allow notifications to get an alert when a message or a plan approval arrives", "رمز الجهاز": "Device token", "نسخ": "Copy", "تم نسخ رمز الجهاز": "Device token copied", "الإشعارات غير مفعّلة في هذا الإصدار بعد (مفتاح الإشعارات لم يُضف)": "Notifications are not enabled in this build yet (the notifications key has not been added)", "هذا المتصفح لا يدعم إشعارات الهاتف. افتح الموقع في Chrome، لا داخل تطبيق WebView": "This browser does not support phone notifications. Open the site in Chrome, not inside a WebView app", "لم يُسمح بالإشعارات. افتح إعدادات الموقع في المتصفح واسمح بالإشعارات ثم أعد المحاولة": "Notifications were not allowed. Open the site settings in the browser, allow notifications, then try again", "تعذر الحصول على رمز الجهاز من جوجل": "Could not get the device token from Google", "أرسل هذا الرمز للاختبار من Firebase Console": "Send this token to test from the Firebase Console", "تفاصيل الموقع": "Location details", "آخر زيارة": "Last visit", "المنتجات": "Products", "العينات": "Samples", "زيارة مزدوجة": "Double visit", "زيارة فردية": "Single visit", "مخططة": "Planned", "متأخرة": "Late", "غير مخططة": "Unplanned", "نشط": "Active", "موقوف": "Suspended", "تمت": "Done", "قادمة": "Upcoming", "منفذة من المستحق": "executed of due", "مخطط": "Planned", "النسبة": "Percent", "الإجمالي": "Total", "كل المناديب": "All reps", "كل المناطق": "All areas", "لا توجد بيانات في الفترة": "No data in this period", "لا يوجد أطباء": "No doctors", "لا توجد زيارات مخططة في الفترة": "No planned visits in this period", "لا توجد زيارات منفذة في الفترة": "No executed visits in this period", "لا توجد زيارات متأخرة": "No late visits", "لا توجد خطط في الفترة": "No plans in this period", "لا توجد زيارات غير مطابقة": "No mismatched visits", "اسم المندوب": "Rep name", "المندوب غير موجود": "Rep not found", "اسم المندوب غير موجود في المناديب": "Rep name is not in the reps list", "التطبيق مثبّت بالفعل على الشاشة الرئيسية": "The app is already installed on the home screen", "التثبيت بيشتغل من Chrome بس، مش من جوه تطبيق الـAPK": "Installing works from Chrome only, not inside the APK app", "تثبيت التطبيق على الشاشة الرئيسية": "Install the app on the home screen", "مندوب غير موجود": "Rep not found", "الاسم": "Name", "زار": "Visited", "تفاصيل الزيارة": "Visit details", "زيارة": "Visit", "الحالة": "Status", "التاريخ": "Date", "الوقت": "Time", "الهاتف": "Phone", "النوع": "Type", "المصدر": "Source",
  "الكود": "Code", "المنطقة": "Area", "المناطق": "Areas", "التخصص": "Specialty", "الملاحظات": "Notes", "ملاحظات": "Notes",
  "نشط": "Active", "موقوف": "Suspended", "بدون اسم": "No name", "غير مسند": "Unassigned", "غير محدد": "Not set",
  "تأكد من الإنترنت ثم أعد تحميل الصفحة.": "Check your internet and reload the page.",
  "البيانات لم تصل بعد. تأكد من الإنترنت ومن نشر قواعد Firestore. إن استمرت المشكلة أرسل لقطة شاشة لهذه الصفحة.": "Data has not arrived yet. Check the internet and that Firestore rules are published. If it persists, send a screenshot of this page.",
  // ==== أيام وفترات ====
  "السبت": "Saturday", "الأحد": "Sunday", "الاثنين": "Monday", "الثلاثاء": "Tuesday", "الأربعاء": "Wednesday", "الخميس": "Thursday",
  "الأسبوع": "Week", "الشهر": "Month", "في الفترة": "In period", "في الفترة المحددة": "In selected period", "مضاف في الأسبوع": "Added this week",
  // ==== لوحة التحكم ====
  "لوحة تحكم المدير": "Manager dashboard", "الرئيسية": "Overview", "المناديب": "Reps", "الأطباء": "Doctors",
  "الخطط الأسبوعية": "Weekly plans", "الخطة الأسبوعية": "Weekly plan", "الزيارات": "Visits", "الخريطة": "Map", "خريطة المتابعة": "Tracking map",
  "سليم": "Clean", "مفيش بيانات موقع": "No location data", "تطبيق أندرويد": "Android app", "متصفح آيفون": "iPhone browser", "متصفح أندرويد": "Android browser", "متصفح": "Browser",
  "موبايل المندوب أبلغ إن الموقع متزوّر (mock location)": "The rep's phone reported a mocked location",
  "إذن الموقع المزوّر مفعّل على الموبايل": "Mock location is enabled on the phone",
  "تطبيقات تغيير موقع مثبتة": "Location-changer apps installed",
  "الموبايل معمول له روت": "The phone is rooted",
  "تحديد": "Select", "تحديد الكل": "Select all", "إلغاء التحديد": "Clear selection", "خروج من التحديد": "Exit select mode",
  "علّم على أكثر من عنصر عشان تحذفهم مرة واحدة": "Tick more than one row to delete them together",
  "علّم على اللي عايز تحذفه": "Tick what you want to delete", "محدد": "selected", "حذف": "Delete", "تأكيد": "Confirm", "إلغاء": "Cancel",
  "نهائيًا؟": "permanently?", "تم حذف": "Deleted", "تعذر الحذف. حاول تاني.": "Could not delete. Try again.",
  "أطباء": "doctors", "طبيب واحد": "one doctor", "زيارات": "visits", "زيارة واحدة": "one visit",
  "بيانات الطبيب بتتشال من القايمة، وسجل زياراته السابقة يبقى محفوظًا.": "The doctor is removed from the list; past visits stay saved.",
  "الزيارة بتتشال نهائيًا ومش هترجع.": "The visit is deleted permanently and cannot be undone.",
  "سجل الزيارات": "Visits log", "منها": "of which", "مشكوك في موقعها": "have a suspected location",
  "كل المناديب": "All reps", "الكل": "All", "دقة مستحيلة: 0 متر": "Impossible accuracy: 0 m",
  "نفس إحداثيات زيارة سابقة بالظبط": "Exactly the same coordinates as an earlier visit",
  "نفس الإحداثيات في": "Same coordinates across", "سرعة مستحيلة:": "Impossible speed:", "سرعة غير منطقية:": "Unrealistic speed:",
  "كم/س بين زيارتين": "km/h between two visits",
  "التاريخ والوقت": "Date & time", "وقت السيرفر": "Server time", "فتح الموقع في الخريطة": "Open location in Maps",
  "المنتجات": "Products", "العينات": "Samples", "ملاحظات": "Notes", "كود المندوب": "Rep code", "حالة الزيارة": "Visit status", "العنوان": "Address",
  "موقع الزيارة مشكوك فيه": "The visit location is suspected", "موقع الزيارة يحتاج مراجعة": "The visit location needs review",
  "درجة الخطورة": "Risk score", "من 100": "out of 100",
  "دي مؤشرات احتمالية مش دليل قاطع. راجع مع المندوب قبل ما تعتمد أو ترفض.": "These are likelihood signals, not proof. Check with the rep before approving or rejecting.",
  "مفيش بيانات موقع مفصّلة للزيارة دي": "No detailed location data for this visit",
  "الزيارة اتسجلت قبل ما يتفعّل كاشف الفيك لوكيشن، فمفيش قراءة كاملة (ارتفاع/سرعة/وقت القراءة) نحكم منها. المسافة عن العيادة لسه متاحة تحت.": "This visit was recorded before the fake-location detector was enabled, so there is no full reading (altitude/speed/reading time) to judge by. Distance from the clinic is still available below.",
  "المسافة عن العيادة": "Distance from clinic", "مصدر التسجيل": "Recorded by", "تطبيقات تغيير الموقع": "Location-changer apps",
  "مفيش": "None", "دقة ضعيفة": "Low accuracy", "الحد": "limit", "م": "m", "المراجعة": "Review",
  "الشك": "Risk", "المراجعة": "Review", "الشك في الموقع": "Location risk", "حالة الموقع": "Location status", "نوع الزيارة": "Visit type",
  "برّه الحدود": "Outside zone", "جوّه الحدود": "Inside zone", "موقع مرجعي": "Reference point", "بانتظار المزامنة": "Pending sync", "مفيش بيانات موقع": "No location data",
  "مشكوك فيه": "Suspected", "يحتاج مراجعة": "Needs review", "قيد المراجعة": "Under review", "تم تأكيد الموقع": "Location confirmed", "تم اعتماد الزيارة": "Visit approved", "مرفوضة": "Rejected",
  "داخل المنطقة": "Inside zone", "تحتاج مراجعة": "Needs review", "المسافة": "Distance", "المصدر": "Source", "دقة GPS (م)": "GPS accuracy (m)",
  "فردية/مزدوجة": "Single/Double", "المسافة عن العيادة": "Distance from clinic", "المسافة من العيادة": "Distance from clinic", "درجة": "Score",
  "التقارير": "Reports", "مركز التقارير": "Reports center", "المديرون": "Managers", "الإعدادات": "Settings", "المنتجات": "Products",
  "إضافة مندوب": "Add rep", "تعديل مندوب": "Edit rep", "إنشاء مندوب": "Create rep", "حذف مندوب": "Delete rep",
  "إضافة مشرف": "Add manager", "إضافة مشرف جديد": "Add new manager", "إضافة مدير": "Add manager", "تعديل اسم المشرف": "Edit manager name",
  "إضافة طبيب": "Add doctor", "تعديل طبيب": "Edit doctor", "حذف طبيب": "Delete doctor", "إضافة منتج": "Add product", "حذف منتج": "Delete product", "حفظ منتج": "Save product",
  "استيراد Excel": "Import Excel", "استيراد أطباء": "Import doctors", "استيراد الأطباء من Excel": "Import doctors from Excel",
  "المندوب": "Rep", "عدد المناديب": "Reps count", "ملف المندوب": "Rep profile", "نظرة عامة على المناديب والزيارات": "Overview of reps and visits",
  "زيارات الشهر": "Visits this month", "إجمالي الزيارات": "Total visits", "عدد الزيارات": "Visits count", "الإنجاز (الشهر)": "Achievement (month)",
  "نسبة التنفيذ": "Completion rate", "نسبة التنفيذ %": "Completion %", "الأداء اليومي": "Daily performance", "ملخص الأداء": "Performance summary", "ملخص المناديب": "Reps summary",
  "المخطط": "Planned", "المنفذ": "Done", "مخطط": "Planned", "منفذ": "Done", "المخطط والمنفذ": "Planned vs done",
  "الزيارات...": "Visits...", "الخطط...": "Plans...", "الإشعارات والسجل...": "Notifications and log...", "قراءة المناديب والأطباء...": "Reading reps and doctors...",
  "الطبيب": "Doctor", "آخر زيارة": "Last visit", "تاريخ الإضافة": "Date added", "تاريخ الخطة": "Plan date", "وقت الإرسال": "Submitted at", "وقت التنفيذ": "Done at",
  "حذف نهائي": "Permanent delete", "مسح نهائي": "Wipe permanently", "جاري تحديد الموقع...": "Locating...",
  "الموقع": "Location", "حالة الموقع": "Location status", "مطابقة الموقع": "Location match", "المسافة": "Distance", "المسافة (م)": "Distance (m)",
  "المسافة عن العيادة": "Distance from clinic", "دقة GPS": "GPS accuracy", "دقة GPS (م)": "GPS accuracy (m)", "خط العرض": "Latitude", "خط الطول": "Longitude",
  "طباعة / PDF": "Print / PDF", "طباعة التقرير": "Print report", "طباعة الخطة": "Print plan", "طباعة": "Print",
  "الدكتور": "Doctor", "البند": "Field", "القيمة": "Value", "أطبائي": "My doctors", "زياراتي": "My visits", "خطة الأسبوع": "Week plan",
  "محاولة": "attempt", "محاولات": "attempts",
  "دقة ضعيفة": "Low accuracy", "دقة GPS ضعيفة": "Weak GPS accuracy",
  "دقة الموقع ضعيفة، سيظهر التنبيه للمدير": "Location accuracy is weak. The manager will see a low-accuracy flag.",
  "تم تسجيل الزيارة. دقة الموقع ضعيفة وسيراها المدير": "Visit saved. Location accuracy was weak and the manager will see it.",
  "موقع مرجعي": "Reference location", "مرجعي مسجل": "Reference set", "إعادة تعيين موقع مرجعي": "Reset reference location",
  "تمت إعادة تعيين الموقع المرجعي": "Reference location reset", "لم يُسجل": "Not recorded", "لم يُسجل بعد (يُسجل عند أول زيارة ناجحة)": "Not recorded yet (recorded on first successful visit)",
  "مطابقة": "Matched", "غير مطابقة": "Mismatch", "غير المطابقة": "Mismatch", "نسبة عدم المطابقة": "Mismatch rate", "مقبولة": "Acceptable", "جيدة": "Good", "ممتازة": "Excellent",
  "مسودة": "Draft", "مسودة عند المندوب": "Draft with rep", "بانتظار اعتمادك": "Waiting your approval", "بانتظار الاعتماد": "Pending approval", "معتمدة": "Approved", "لم يرسل خطة": "No plan sent",
  "اعتماد خطة": "Approve plan", "إعادة فتح خطة": "Reopen plan", "حذف خطة": "Delete plan", "حذف زيارة": "Delete visit",
  "تم اعتماد الخطة وإشعار المندوب": "Plan approved and rep notified", "تمت إعادة فتح الخطة": "Plan reopened", "تم حذف الخطة": "Plan deleted", "تم حذف الزيارة": "Visit deleted",
  "أعاد المدير فتح خطتك للتعديل. راجعها وأعد إرسالها.": "The manager reopened your plan for editing. Review and resend it.",
  "مخططة": "Planned", "منفذة": "Done", "متأخرة": "Late", "غير مخططة": "Unplanned", "قادمة": "Upcoming", "المتأخرة": "Late", "أيام التأخير": "Days late",
  "نُفذت": "Done", "نُفذت متأخرة": "Done late", "زيارات نُفذت متأخرة": "Visits done late", "لم تنفذ (متأخرة)": "Not done (late)", "زيارات فائتة لم تنفذ": "Missed visits not done",
  "تمت زيارتهم": "Visited", "لم تتم زيارتهم": "Not visited", "أطباء تمت زيارتهم": "Doctors visited",
  "تقرير يومي": "Daily report", "تقرير أسبوعي": "Weekly report", "تقرير شهري": "Monthly report",
  "تقرير أداء مندوب": "Rep performance report", "تقرير أداء منطقة": "Area performance report", "تقرير مقارنة المخطط والمنفذ": "Planned vs done report",
  "تقرير الأطباء الذين تمت زيارتهم": "Visited doctors report", "تقرير الزيارات المتأخرة": "Late visits report", "تقرير الزيارات غير المطابقة": "Mismatch visits report",
  "تفاصيل الزيارة": "Visit details", "سجل الزيارات": "Visits log", "تسجيل زيارة": "Log visit",
  "إشعار": "Notification", "إشعار من المدير": "Manager notice", "رسالة من المدير": "Message from manager", "إرسال ملاحظة": "Send note", "اكتب نص الملاحظة": "Write the note text",
  "تم إرسال الملاحظة للمندوب": "Note sent to rep",
  "تغيير PIN": "Change PIN", "إعادة تعيين PIN": "Reset PIN", "تم تعيين الرقم السري الجديد": "New PIN set", "تغيير حالة مندوب": "Change rep status",
  "تفعيل الحساب؟": "Activate the account?", "إيقاف هذا الحساب؟ لن يستطيع المندوب استخدام التطبيق.": "Suspend this account? The rep won't be able to use the app.",
  "تم إنشاء المندوب. أعطه الكود والـ PIN": "Rep created. Give him the code and PIN", "تم تحديث المندوب": "Rep updated", "تم حذف المندوب": "Rep deleted", "تم تحديث الحالة": "Status updated",
  "كود المندوب مستخدم بالفعل": "Rep code already in use", "هذا الكود مستخدم بالفعل في حساب دخول": "This code is already used by a sign-in account",
  "الاسم والكود مطلوبان": "Name and code are required", "اكتب الاسم": "Type the name",
  "تحميل بيانات تجريبية": "Load demo data", "إضافة المنتجات التجريبية": "Adding demo products", "تم تنظيف البيانات": "Data cleaned",
  "سيتم مسح كل الخطط والزيارات والإشعارات والسجل القديم التي لا تتبع مندوبًا أو طبيبًا موجودًا. لا يمكن التراجع. متابعة؟": "All orphaned plans, visits, notifications and old logs will be wiped. This cannot be undone. Continue?",
  "حذف هذا الطبيب نهائيًا؟ سجل زياراته السابقة يبقى محفوظًا.": "Delete this doctor permanently? His past visit history stays saved.", "حذف هذا المنتج؟": "Delete this product?",
  "تم حذف المنتج": "Product deleted", "تم حفظ المنتج": "Product saved", "اسم المنتج *": "Product name *", "اسم المنتج ثم Enter": "Product name then Enter",
  "اسم المنتج مطلوب (حتى 80 حرفًا)": "Product name required (up to 80 chars)", "لا توجد منتجات بعد. أضف أول منتج.": "No products yet. Add the first one.",
  "حفظ هوية الشركة": "Save company identity", "تم حفظ هوية الشركة": "Company identity saved", "سيُزال الشعار عند الحفظ": "The logo will be removed on save",
  "الشعار كبير جدًا بعد الضغط، جرّب صورة أصغر": "Logo still too large after compression, try a smaller image", "الصورة غير صالحة": "Invalid image", "تعذر قراءة الصورة": "Could not read image",
  "قراءة هوية الشركة: تعمل": "Branding read: works", "كتابة هوية الشركة: تعمل": "Branding write: works", "قراءة هوية الشركة مرفوضة:": "Branding read denied:", "كتابة هوية الشركة مرفوضة:": "Branding write denied:",
  "قراءة ملف المدير فشلت:": "Manager profile read failed:", "ملف المدير غير موجود في profiles بالمعرّف:": "Manager profile missing in profiles with id:",
  "قيمة role في ملف المدير: [": "role value in manager profile: [", "(يجب أن تكون manager)": "(must be manager)", "(يجب أن يكون اسم المستند هو uid بالظبط)": "(document id must be exactly the uid)",
  "(انشر ملف firestore.rules الجديد وتأكد من ملف المدير)": "(publish the new firestore.rules and check the manager profile)",
  "(قواعد Firestore المنشورة قديمة. انشر ملف firestore.rules الجديد)": "(Published Firestore rules are outdated. Publish the new firestore.rules)",
  "لا تملك صلاحية (تحقق من نشر قواعد Firestore ومن ملف المدير profiles)": "No permission (check Firestore rules are published and the manager profile in profiles)",
  // صفحة المديرون
  "كل مشرف يدخل بحسابه ويرى فريقه فقط، وأنت تبقى المدير العام فوق الجميع": "Every manager signs in with his own account and sees only his team; you stay the top admin",
  "لا يوجد مشرفون بعد. أضف أول مشرف من الزر بالأعلى.": "No managers yet. Add the first one from the button above.",
  "لا يوجد مناديب بعد": "No reps yet", "الفريق": "Team", "تابع لمشرف آخر": "Belongs to another manager", "حفظ الفريق": "Save team", "تم حفظ الفريق": "Team saved",
  "تم إنشاء حساب المشرف": "Manager account created", "تم حذف المشرف": "Manager deleted", "تم حفظ الاسم": "Name saved", "اسم المشرف مطلوب": "Manager name required",
  "البريد الإلكتروني مطلوب": "Email required", "هذا المشرف له مناديب. انقلهم لمشرف آخر أولًا من زر الفريق.": "This manager still has reps. Move them to another manager first from the Team button.",
  // ==== تطبيق المندوب ====
  "أطبائي": "My doctors", "السجل": "History", "خطة اليوم": "Today's plan", "إرسال للاعتماد": "Send for approval", "حفظ مسودة": "Save draft", "تم حفظ المسودة": "Draft saved",
  "تم إرسال الخطة للمدير للاعتماد": "Plan sent to manager for approval", "إلغاء إرسال": "Cancel submission", "إلغاءحفظ": "CancelSave",
  "أدخل كود المندوب": "Enter rep code", "كود المندوب غير صحيح": "Invalid rep code", "كود المندوب أو الرقم السري غير صحيح": "Rep code or PIN incorrect",
  "لا يوجد اتصال بالإنترنت. الدخول الأول يحتاج إنترنت": "No internet. First sign-in needs internet",
  "ليس لديك صلاحية. تواصل مع المدير": "No permission. Contact your manager", "حسابك موقوف. تواصل مع المدير.": "Your account is suspended. Contact your manager.",
  "بيانات المندوب غير موجودة.": "Rep data not found.", "هذا الحساب غير مفعّل. تواصل مع المدير.": "This account is not activated. Contact your manager.",
  "هذا حساب مدير. استخدم لوحة التحكم.": "This is a manager account. Use the dashboard.", "تم حذف حسابك من المدير، وتم تسجيل خروجك": "Your account was deleted by the manager, you were signed out",
  "لا يوجد إنترنت. يمكنك تسجيل الزيارات وستتم مزامنتها لاحقًا": "No internet. You can log visits and they will sync later",
  "تنبيه": "Alert", "تنبيه: يوجد زيارة فائتة": "Alert: there is a missed visit",
  "زيارة فردية": "Single visit", "زيارة مزدوجة": "Double visit", "فردية": "Single", "مزدوجة": "Double", "فردية/مزدوجة": "Single/Double",
  "مع المدير": "With manager", "المدير المرافق": "Accompanying manager", "اختر المدير الذي كان معك في الزيارة": "Choose the manager who was with you", "اسم المدير *": "Manager name *",
  "نوع الزيارة": "Visit type", "العينات": "Samples", "العينة وعددها، مثال: أموكسيسيللين × 3": "Sample and count, e.g. Amoxicillin × 3",
  "المنتجات المعروضة": "Products shown", "حفظ الزيارة": "Save visit", "ملاحظات الزيارة مطلوبة": "Visit notes are required",
  "اختر الطبيب": "Choose doctor", "إضافة طبيب إلى الخطة": "Add doctor to plan", "الطبيب غير موجود في قائمتك": "Doctor is not in your list",
  "اسم الطبيب والمنطقة مطلوبان": "Doctor name and area are required", "الطبيب موجود بالفعل في نفس المنطقة": "Doctor already exists in this area", "هذا الطبيب مسجل بالفعل في نفس المنطقة": "This doctor is already registered in this area",
  "لا يوجد أطباء. أضف طبيبك الأول": "No doctors. Add your first doctor", "أضف أطباء من تبويب الأطباء أولًا": "Add doctors from the Doctors tab first",
  "لا توجد خطة لهذا الأسبوع بعد.": "No plan for this week yet.", "أضف زيارة واحدة على الأقل قبل الإرسال": "Add at least one visit before submitting",
  "الخطة معتمدة ولا يمكن تعديلها. اطلب من المدير إعادة فتحها.": "The plan is approved and cannot be edited. Ask the manager to reopen it.",
  "خطة هذا الأسبوع مسودة ولم تُرسل للمدير بعد.": "This week's plan is a draft, not sent to the manager yet.", "خطتك مرسلة وبانتظار اعتماد المدير.": "Your plan is sent and waiting for the manager's approval.",
  "ستُرسل الخطة للمدير ليعتمدها، ولن تستطيع تعديلها حتى يعتمدها أو يعيد فتحها. متابعة؟": "The plan will be sent to the manager for approval, and you cannot edit it until he approves or reopens it. Continue?",
  "لديك تعديلات غير محفوظة. تجاهلها؟": "You have unsaved changes. Discard them?",
  "تم تحديد موقعك": "Location acquired", "تم تسجيل الزيارة وحفظ موقع العيادة المرجعي": "Visit logged and clinic reference location saved",
  "تعذر حفظ الزيارة:": "Could not save the visit:", "تعذر تحديد الموقع": "Could not determine location",
  "تعذر تحديد موقعك. تأكد من تشغيل GPS والخروج لمكان مفتوح ثم أعد المحاولة.": "Could not locate you. Turn on GPS, move to an open area and try again.",
  "انتهت مهلة تحديد الموقع. تأكد من تشغيل GPS وأعد المحاولة.": "Location timed out. Make sure GPS is on and try again.",
  "تم رفض إذن الموقع. فعّل إذن الموقع للمتصفح من إعدادات الهاتف ثم أعد المحاولة. لا يمكن تسجيل الزيارة بدون موقع.": "Location permission denied. Enable it for the browser in phone settings and try again. A visit cannot be logged without location.",
  "هذا المتصفح لا يدعم تحديد الموقع.": "This browser does not support geolocation.",
  "الموقع الجغرافي يعمل فقط عند فتح التطبيق من رابط آمن (HTTPS). افتح التطبيق من الرابط الرسمي.": "Geolocation works only when the app is opened from a secure (HTTPS) link. Open the app from the official link.",
  "تعذر تحميل القائمة": "Could not load the list", "تعذر قراءة الملف": "Could not read the file", "ناقص": "Incomplete", "جاهز": "Ready", "مكرر في الملف": "Duplicate in file", "موجود مسبقًا": "Already exists",
  "الصورة كبيرة. جرب صورة أخرى": "Image too large. Try another one",
  "لا توجد أسماء بعد. أضف اسم كل مدير يمكن أن يرافق المندوب في زيارة.": "No names yet. Add the name of every manager who may accompany a rep on a visit.",
  "حذف هذا الاسم من القائمة؟": "Remove this name from the list?", "تم حذف الاسم": "Name removed",
  "داكن": "Dark", "فاتح": "Light", "تلقائي": "Auto",
  "ثبّت التطبيق على موبايلك": "Install the app on your phone",
  "يفتح بسرعة من الشاشة الرئيسية زي أي تطبيق": "Opens fast from your home screen like any app",
  "من زرار المشاركة في المتصفح اختار «إضافة إلى الشاشة الرئيسية»": "From the browser share button choose \"Add to Home Screen\"",
  "تثبيت": "Install",
  "نظرة عامة على المناديب والزيارات اليوم": "Overview of reps and visits today",
  "نظرة عامة على المناديب والزيارات في الفترة المحددة": "Overview of reps and visits in the selected period",
  "إجمالي المناديب": "Total reps", "إجمالي الأطباء المسجلين": "Total registered doctors",
  "المناديب النشطون اليوم": "Active reps today", "المناديب النشطون في الفترة المحددة": "Active reps in period",
  "الزيارات المخططة اليوم": "Planned visits today", "الزيارات المخططة في الفترة المحددة": "Planned visits in period",
  "الزيارات المنفذة اليوم": "Done visits today", "الزيارات المنفذة في الفترة المحددة": "Done visits in period",
  "الزيارات المتأخرة": "Late visits", "نسبة تنفيذ الخطة": "Plan completion rate", "زيارات غير مطابقة للموقع": "Location-mismatch visits",
  "كل المناديب": "All reps", "كل المناطق": "All areas", "من تاريخ": "From date", "إلى تاريخ": "To date", "فترة سريعة": "Quick range",
  "معدل تنفيذ الزيارات يوميًا": "Daily visit completion", "المطابقة وغير المطابقة": "Match vs mismatch",
  "مقارنة أداء المناديب (المخطط والمنفذ)": "Reps performance (planned vs done)", "الزيارات حسب المناطق": "Visits by area",
  "أداء كل مندوب: الأسبوع الحالي والشهر الحالي (عدد الزيارات)": "Each rep: this week and this month (visits)",
  "الخطة": "Plan", "تطبيق المندوب": "Rep app", "المظهر": "Theme", "اللغة": "Language",
  "تثبيت التطبيق على الشاشة الرئيسية": "Install app on home screen", "تثبيت التطبيق": "Install app",
  "تغيير الرقم السري": "Change PIN", "إضافة صورة شخصية": "Add profile photo", "تغيير الصورة الشخصية": "Change profile photo",
  "تم حفظ صورتك": "Photo saved", "كود:": "Code:", "إشعارات المدير": "Manager notifications", "لا توجد إشعارات بعد": "No notifications yet",
  "فهمت": "Got it", "أندرويد (كروم)": "Android (Chrome)", "آيفون (سفاري)": "iPhone (Safari)", "كمبيوتر": "Computer",
  "اضغط قائمة النقاط ⋮ أعلى المتصفح ثم \"تثبيت التطبيق\" أو \"إضافة إلى الشاشة الرئيسية\".": "Tap the ⋮ menu at the top of the browser then \"Install app\" or \"Add to home screen\".",
  "اضغط زرار المشاركة (مربع بسهم لأعلى) ثم \"إضافة إلى الشاشة الرئيسية\" ثم \"إضافة\".": "Tap the share button (square with arrow up) then \"Add to Home Screen\" then \"Add\".",
  "من شريط العنوان اضغط أيقونة التثبيت، أو من قائمة المتصفح \"تثبيت سيرنوفا تراك\".": "From the address bar tap the install icon, or from the browser menu \"Install Sernova Track\".",
  "اسم الطبيب *": "Doctor name *", "المنطقة *": "Area *", "رقم الهاتف": "Phone", "العنوان": "Address", "المندوب المسؤول": "Assigned rep",
  "غير مسند": "Unassigned", "الموقع المرجعي:": "Reference location:",
};

addPhrases(EN);

/* ---------- أسماء الأطباء والمناديب: تفضل عربي في الوضع الإنجليزي ---------- */
const NAMES = new Set();
let nameRe = null;
const normName = (s) => String(s || "").replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/\s+/g, " ").trim();
const NAME_PREFIX = /^(د\.?|دكتور|دكتورة|الدكتور|الدكتورة|dr\.?)\s*/i;
export function registerNames(list) {
  let changed = false;
  (list || []).forEach((n) => {
    const v = normName(n);
    if (v && v.length >= 3 && !NAMES.has(v)) { NAMES.add(v); changed = true; }
  });
  if (changed) {
    const keys = [...NAMES].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    nameRe = keys.length ? new RegExp("(?<![\u0621-\u06D3])(" + keys.join("|") + ")(?![\u0621-\u06D3])") : null;
  }
}
// هل النص ده اسم طبيب/مندوب؟ لو آه: مايتترجمش ومايتكتبش بحروف لاتينية أبدًا
export function isNameText(s) {
  if (!nameRe || typeof s !== "string" || !s) return false;
  const v = normName(s);
  if (nameRe.test(v)) return true;
  const w = v.replace(NAME_PREFIX, "");
  return w !== v && nameRe.test(w);
}

// ترجمة نص واحد (لا تغيّر شيئًا في الوضع العربي)
export function t(s) {
  if (lang === "ar" || typeof s !== "string") return s;
  if (isNameText(s)) return s;
  return EN[s.trim()] ?? translateData(s);
}

// تبديل اللغة: الاتجاه، ملف Bootstrap، ثم ترجمة كل النصوص الظاهرة
export function setLang(l) {
  lang = l === "en" ? "en" : "ar";
  try { localStorage.setItem(KEY, lang); } catch (e) {}
  applyDir();
  if (lang === "ar") restoreTree(document.body); else translateTree(document.body);
  listeners.forEach(f => f(lang));
}

export function applyDir() {
  const en = lang === "en";
  document.documentElement.setAttribute("dir", en ? "ltr" : "rtl");
  document.documentElement.setAttribute("lang", en ? "en" : "ar");
  // Bootstrap RTL/LTR حسب اللغة
  const link = [...document.querySelectorAll('link[href*="bootstrap"]')].find(x => /bootstrap(\.rtl)?\.min\.css/.test(x.href));
  if (link) {
    const want = en ? "bootstrap.min.css" : "bootstrap.rtl.min.css";
    if (!link.href.endsWith(want)) link.href = link.href.replace(/bootstrap(\.rtl)?\.min\.css/, want);
  }
}

// نحتفظ بالنص العربي الأصلي لكل عقدة حتى ترجع العربية كما كانت عند التبديل
const origText = new WeakMap(), origAttr = new WeakMap();

// ترجمة كل العقد النصية والخصائص داخل عنصر (يُستدعى بعد كل render)
export function translateTree(root) {
  if (lang === "ar" || !root) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach(n => {
    const v = n.nodeValue;
    if (!v || !v.trim() || n.parentNode?.closest?.("script,style,textarea")) return;
    const k = v.trim();
    if (n.parentNode?.closest?.("[data-nt]")) return;   // حروف أولى للأسماء وأي عنصر محمي: مايتترجمش
    if (isNameText(k)) return;                       // أسماء الأطباء والمناديب: تفضل عربي
    const out = EN[k] ?? translateData(k);
    if (out !== k) { if (!origText.has(n)) origText.set(n, v); n.nodeValue = v.replace(k, out); }
  });
  root.querySelectorAll?.("[placeholder],[title],[aria-label]").forEach(el => {
    ["placeholder", "title", "aria-label"].forEach(a => {
      const v = el.getAttribute(a);
      const out = v ? (EN[v.trim()] ?? translateData(v)) : v;
      if (v && out !== v) {
        if (!origAttr.has(el)) origAttr.set(el, {});
        const m = origAttr.get(el);
        if (!(a in m)) m[a] = v;
        el.setAttribute(a, out);
      }
    });
  });
}

// إعادة العربية الأصلية لكل ما تُرجم داخل عنصر
export function restoreTree(root) {
  if (!root) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach(n => { if (origText.has(n)) n.nodeValue = origText.get(n); });
  root.querySelectorAll?.("[placeholder],[title],[aria-label]").forEach(el => {
    const m = origAttr.get(el);
    if (m) Object.entries(m).forEach(([a, v]) => el.setAttribute(a, v));
  });
}

// مفتاح اللغة (نفس شكل مفتاح المظهر)
export function langSegHtml() {
  return `<div class="seg-x" id="lang-seg" role="group" aria-label="Language">
    <button data-lang="ar" class="${lang === "ar" ? "on" : ""}">عربي</button>
    <button data-lang="en" class="${lang === "en" ? "on" : ""}">EN</button></div>`;
}
export function bindLangSeg(root, after) {
  root.querySelectorAll("#lang-seg [data-lang]").forEach(b => b.onclick = () => {
    if (b.dataset.lang === lang) return;
    setLang(b.dataset.lang);
    root.querySelectorAll("#lang-seg [data-lang]").forEach(x => x.classList.toggle("on", x.dataset.lang === lang));
    after && after(lang);
  });
}

// ترجمة تلقائية لأي عنصر يُضاف للصفحة بعد التحميل (شاشة الدخول، نوافذ، إشعارات...) طالما اللغة إنجليزية
(function () {
  if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
  let q = [], busy = false;
  const flush = () => {
    busy = false; const items = q; q = [];
    if (lang === "ar") return;
    items.forEach(n => {
      if (!n.isConnected) return;
      if (n.nodeType === 3) { const p = n.parentNode; if (p) translateText(n); }
      else if (n.nodeType === 1) translateTree(n);
    });
  };
  const start = () => {
    new MutationObserver(ms => {
      if (lang === "ar") return;
      ms.forEach(m => m.addedNodes.forEach(n => q.push(n)));
      if (!busy && q.length) { busy = true; Promise.resolve().then(flush); }
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
function translateText(n) {
  const v = n.nodeValue;
  if (!v || !v.trim() || n.parentNode?.closest?.("script,style,textarea")) return;
  const k = v.trim();
  if (n.parentNode?.closest?.("[data-nt]")) return;   // عنصر محمي من الترجمة
  if (isNameText(k)) return;                         // أسماء الأطباء والمناديب: تفضل عربي
  const out = EN[k] ?? translateData(k);
  if (out !== k) { if (!origText.has(n)) origText.set(n, v); n.nodeValue = v.replace(k, out); }
}
