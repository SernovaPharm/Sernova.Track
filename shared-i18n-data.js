// ترجمة محتوى البيانات (أسماء أطباء ومناديب ومناطق وتخصصات ومنتجات وملاحظات) للإنجليزية.
// الطريقة: قاموس كلمات وعبارات معروفة أولًا، وما لا يوجد فيه يُكتب بحروف لاتينية (نقل صوتي) بقواعد بسيطة.
// لا شيء من هذا يُخزَّن أو يغيّر البيانات الأصلية: هو عرض فقط في وضع الإنجليزية.

const W = {
  // ألقاب وكلمات شائعة
  "الطبيب": "Doctor", "طبيب": "Doctor", "أطباء": "Doctors", "مندوب": "Rep", "مناديب": "Reps", "الدكتور": "Dr.", "الدكتورة": "Dr.", "دكتور": "Dr.", "دكتورة": "Dr.", "المدير": "Manager", "مدير": "Manager",
  "شارع": "Street", "ميدان": "Square", "حي": "District", "مدينة": "City", "كورنيش": "Corniche", "عمارة": "Building", "برج": "Tower", "مستشفى": "Hospital",
  "عيادة": "Clinic", "صيدلية": "Pharmacy", "مركز": "Center", "الرئيسي": "Main", "الرئيسية": "Main", "الجديد": "New", "الجديدة": "New", "القديم": "Old",
  "أمام": "Opposite", "بجوار": "Next to", "خلف": "Behind", "فوق": "Above", "بعد": "After", "قبل": "Before", "عند": "At", "ناصية": "Corner of", "تقاطع": "Intersection of",
  "الأول": "First", "الثاني": "Second", "الثالث": "Third", "الدور": "Floor", "شقة": "Apartment", "رقم": "No.", "مهتم": "interested in", "بالمنتج": "in the product",
  "يفضل": "prefers", "الزيارة": "the visit", "صباحًا": "in the morning", "صباحا": "in the morning", "مساءً": "in the evening", "مساء": "in the evening",
  "طلب": "requested", "عينات": "samples", "إضافية": "additional", "تمت": "done", "المتابعة": "follow-up", "وتجديد": "and renewal", "الطلب": "the order",
  "زيارة": "visit", "فائتة": "missed", "واحدة": "one", "منفذة": "done", "والباقي": "and the rest", "معلق": "pending", "تجريبية": "demo", "بيانات": "data", "عرض": "display",
  "للنسخة": "for the", "الوهمية": "demo version", "ملاحظات": "notes", "ملاحظة": "note", "عينة": "sample", "اليوم": "Today", "غدًا": "Tomorrow", "أمس": "Yesterday",
  "لإيمان": "for Iman", "لإعادتها": "to return it", "أضف": "Add", "عبد": "Abd", "الله": "Allah", "ابن": "Ibn", "أبو": "Abu", "أم": "Um", "بنت": "Bint", "السيد": "Mr.", "السيدة": "Mrs.",
  "تُنشأ": "created", "مرة": "time", "في": "in", "من": "from", "إلى": "to", "مع": "with", "و": "and", "على": "on", "عن": "about", "لـ": "for",
  // شهور
  "يناير": "January", "فبراير": "February", "مارس": "March", "أبريل": "April", "إبريل": "April", "مايو": "May", "يونيو": "June", "يوليو": "July", "أغسطس": "August", "سبتمبر": "September", "أكتوبر": "October", "نوفمبر": "November", "ديسمبر": "December",
  // أيام الأسبوع
  "السبت": "Saturday", "الأحد": "Sunday", "الاثنين": "Monday", "الإثنين": "Monday", "الثلاثاء": "Tuesday", "الأربعاء": "Wednesday", "الخميس": "Thursday", "الجمعة": "Friday",
  // تخصصات
  "أسنان": "Dentistry", "أطفال": "Pediatrics", "باطنة": "Internal Medicine", "باطنة وقلب": "Internal Medicine & Cardiology", "جلدية": "Dermatology", "عظام": "Orthopedics",
  "ممارس عام": "General Practitioner", "نساء وتوليد": "Obstetrics & Gynecology", "نساء": "Gynecology", "توليد": "Obstetrics", "قلب": "Cardiology", "عيون": "Ophthalmology",
  "أنف وأذن وحنجرة": "ENT", "مخ وأعصاب": "Neurology", "أعصاب": "Neurology", "مسالك بولية": "Urology", "كلى": "Nephrology", "صدر": "Chest", "جراحة": "Surgery", "جراحة عامة": "General Surgery",
  "نفسية": "Psychiatry", "أورام": "Oncology", "سكر": "Diabetes", "غدد صماء": "Endocrinology", "مخ": "Neurosurgery", "علاج طبيعي": "Physiotherapy", "أشعة": "Radiology", "تحاليل": "Laboratory",
  "تجميل": "Plastic Surgery", "حساسية": "Allergy", "كبد": "Hepatology", "جهاز هضمي": "Gastroenterology", "روماتيزم": "Rheumatology", "أوعية دموية": "Vascular Surgery", "تخدير": "Anesthesia", "طوارئ": "Emergency",
  // مناطق (الغردقة وما حولها) وأحياء
  "الدهار": "Dahar", "السقالة": "Sakkala", "الكوثر": "El Kawther", "الغردقة": "Hurghada", "الأحياء": "Al Ahyaa", "الممشى": "El Mamsha", "الميناء": "Port", "سيجا": "Sigala", "سيزر": "Caesar",
  "الشيراتون": "Sheraton", "الكورنيش": "Corniche", "الجامعة": "University", "الصفا": "El Safa", "الريف": "El Reef", "الأمل": "El Amal", "الحلمية": "El Helmia", "الجونة": "El Gouna",
  "سفاجا": "Safaga", "القصير": "Quseir", "مرسى علم": "Marsa Alam", "رأس غارب": "Ras Gharib", "الشلاتين": "Shalateen", "القاهرة": "Cairo", "الجيزة": "Giza", "الإسكندرية": "Alexandria",
  "الأقصر": "Luxor", "أسوان": "Aswan", "أسيوط": "Assiut", "المنيا": "Minya", "سوهاج": "Sohag", "قنا": "Qena", "بني سويف": "Beni Suef", "الفيوم": "Fayoum", "السويس": "Suez", "بورسعيد": "Port Said",
  "الإسماعيلية": "Ismailia", "الشرقية": "Sharqia", "الدقهلية": "Dakahlia", "المنصورة": "Mansoura", "طنطا": "Tanta", "الزقازيق": "Zagazig", "دمياط": "Damietta", "مصر": "Egypt",
  // أدوية ومنتجات
  "أموكسيسيلين": "Amoxicillin", "أموكسيسيللين": "Amoxicillin", "أوميبرازول": "Omeprazole", "باراسيتامول": "Paracetamol", "فورت": "Forte", "فيتامين": "Vitamin", "مضاد": "Antibiotic",
  "حيوي": "", "سيرنو": "Serno", "سيرنوفا": "Sernova", "إيبوبروفين": "Ibuprofen", "ايبوبروفين": "Ibuprofen", "ديكلوفيناك": "Diclofenac", "ميتفورمين": "Metformin", "أتورفاستاتين": "Atorvastatin",
  "كالسيوم": "Calcium", "حديد": "Iron", "زنك": "Zinc", "أوميجا": "Omega", "اوميجا": "Omega", "بروبيوتيك": "Probiotic", "شراب": "Syrup", "أقراص": "Tablets", "كبسولات": "Capsules",
  "كريم": "Cream", "مرهم": "Ointment", "نقط": "Drops", "حقن": "Injection", "بخاخ": "Spray", "أمبولات": "Ampoules", "فوار": "Effervescent", "لبوس": "Suppositories", "جل": "Gel", "محلول": "Solution",
  "مج": "mg", "ملجم": "mg", "جم": "g", "مل": "ml", "قرص": "tablet", "علبة": "box", "شريط": "strip", "زجاجة": "bottle",
  "د3": "D3", "د": "D", "ب12": "B12", "ج": "C",
  // أسماء شائعة
  "أحمد": "Ahmed", "محمد": "Mohamed", "محمود": "Mahmoud", "مصطفى": "Mostafa", "علي": "Ali", "عمر": "Omar", "عثمان": "Osman", "حسن": "Hassan", "حسين": "Hussein", "إبراهيم": "Ibrahim", "ابراهيم": "Ibrahim",
  "إسماعيل": "Ismail", "اسماعيل": "Ismail", "يوسف": "Youssef", "يوحنا": "Youhanna", "بولس": "Boles", "بطرس": "Botros", "مينا": "Mina", "مارك": "Mark", "جورج": "George", "كيرلس": "Kyrillos", "مايكل": "Michael",
  "ميخائيل": "Mikhail", "مرقس": "Morcos", "سمير": "Samir", "سامح": "Sameh", "سامي": "Sami", "سامر": "Samer", "وائل": "Wael", "عادل": "Adel", "كريم": "Karim", "كارم": "Karem", "خالد": "Khaled", "طارق": "Tarek",
  "هشام": "Hisham", "هاني": "Hany", "ياسر": "Yasser", "ياسين": "Yassin", "أيمن": "Ayman", "ايمن": "Ayman", "أسامة": "Osama", "اسامة": "Osama", "رامي": "Ramy", "رامز": "Ramez", "رضا": "Reda", "رمضان": "Ramadan",
  "ماجد": "Maged", "مجدي": "Magdy", "ماهر": "Maher", "مدحت": "Medhat", "محسن": "Mohsen", "مراد": "Mourad", "منير": "Mounir", "منصور": "Mansour", "نبيل": "Nabil", "نادر": "Nader", "ناصر": "Nasser",
  "نصر": "Nasr", "عصام": "Essam", "عاطف": "Atef", "عماد": "Emad", "عزت": "Ezzat", "عبده": "Abdou", "عوض": "Awad", "فؤاد": "Fouad", "فاروق": "Farouk", "فتحي": "Fathy", "فريد": "Farid", "فادي": "Fady",
  "حمدي": "Hamdy", "حازم": "Hazem", "حاتم": "Hatem", "جمال": "Gamal", "جلال": "Galal", "جميل": "Gamil", "زياد": "Ziad", "زكريا": "Zakaria", "سعد": "Saad", "سعيد": "Said", "سيد": "Sayed", "شريف": "Sherif",
  "شادي": "Shady", "صلاح": "Salah", "صبحي": "Sobhy", "طه": "Taha", "عبدالله": "Abdullah", "عبدالرحمن": "Abdelrahman", "عبدالعزيز": "Abdelaziz", "أشرف": "Ashraf", "اشرف": "Ashraf", "أمير": "Amir", "امير": "Amir",
  "باسم": "Bassem", "بهاء": "Bahaa", "تامر": "Tamer", "توفيق": "Tawfik", "ثروت": "Tharwat", "وليد": "Walid", "وسام": "Wesam", "يحيى": "Yahya", "يونس": "Younis", "ممدوح": "Mamdouh", "مؤمن": "Moamen", "مؤنس": "Moanes",
  "أسماء": "Asmaa", "اسماء": "Asmaa", "رانيا": "Rania", "نادية": "Nadia", "هالة": "Hala", "إيمان": "Iman", "ايمان": "Iman", "إخلاص": "Ikhlas", "اخلاص": "Ikhlas", "مي": "Mai", "منى": "Mona", "مني": "Mona",
  "فاطمة": "Fatma", "عائشة": "Aisha", "مريم": "Mariam", "سارة": "Sara", "ساره": "Sara", "نورا": "Nora", "نور": "Nour", "هبة": "Heba", "هدى": "Hoda", "هند": "Hind", "دينا": "Dina", "داليا": "Dalia",
  "ريهام": "Reham", "رشا": "Rasha", "سلمى": "Salma", "سمر": "Samar", "سناء": "Sanaa", "شيماء": "Shaimaa", "شهد": "Shahd", "صفاء": "Safaa", "أماني": "Amany", "اماني": "Amany", "آية": "Aya", "ايه": "Aya",
  "أميرة": "Amira", "اميرة": "Amira", "إسراء": "Esraa", "اسراء": "Esraa", "إيناس": "Enas", "ايناس": "Enas", "ميرفت": "Mervat", "مروة": "Marwa", "منال": "Manal", "نجلاء": "Naglaa", "نهى": "Noha", "نيفين": "Nevine",
  "وفاء": "Wafaa", "ياسمين": "Yasmin", "يسرا": "Yosra", "إلهام": "Elham", "ماريا": "Maria", "مارتا": "Marta", "ماجدة": "Magda", "لمياء": "Lamiaa", "لبنى": "Lobna", "ليلى": "Laila", "كريمة": "Karima",
  "جيهان": "Gihan", "جيلان": "Gilan", "حنان": "Hanan", "حياة": "Hayat", "خديجة": "Khadiga", "دعاء": "Doaa", "رحاب": "Rehab", "رضوى": "Radwa", "زينب": "Zeinab", "سهير": "Soheir", "عزة": "Azza",
  // ألقاب عائلة
  "عبد": "Abd", "النبي": "El Nabi", "الرحمن": "El Rahman", "العزيز": "El Aziz", "الحميد": "El Hamid", "الفتاح": "El Fattah", "الرازق": "El Razek", "السلام": "El Salam", "المجيد": "El Magid",
  "السيد": "El Sayed", "النجار": "El Naggar", "الشريف": "El Sherif", "الجمل": "El Gamal", "الشاذلي": "El Shazly", "البنا": "El Banna", "الأسمر": "El Asmar", "الدسوقي": "El Desouky",
  "عثمان": "Osman", "عطية": "Attia", "عطا": "Atta", "غنيم": "Ghoneim", "غالي": "Ghaly", "فرج": "Farag", "قاسم": "Kassem", "لطفي": "Lotfy", "مرسي": "Morsy", "مبارك": "Mubarak", "موسى": "Mousa",
  "نجيب": "Naguib", "هلال": "Helal", "همام": "Hammam", "وهبة": "Wahba", "يعقوب": "Yacoub", "منير": "Mounir", "رزق": "Rizk", "حنا": "Hanna", "جرجس": "Garas", "غبريال": "Gabriel", "صموئيل": "Samuel",
  "مسعد": "Mosaad", "سلامة": "Salama", "سليمان": "Soliman", "سليم": "Salim", "حافظ": "Hafez", "حمزة": "Hamza", "حجازي": "Hegazy", "خليل": "Khalil", "دياب": "Diab", "زكي": "Zaki", "زيدان": "Zidan",
  "شحاتة": "Shehata", "شعبان": "Shaaban", "صالح": "Saleh", "طلعت": "Talaat", "عامر": "Amer", "عباس": "Abbas", "عسكر": "Askar", "عوف": "Awf", "كامل": "Kamel", "كمال": "Kamal", "لبيب": "Labib",
  "ماهر": "Maher", "متولي": "Metwally", "مختار": "Mokhtar", "مدبولي": "Madbouly", "ناجي": "Nagy", "نصار": "Nassar", "نعيم": "Naim", "هاشم": "Hashem", "وهدان": "Wahdan"
};

// عبارات كاملة (تُطابق قبل تقسيم النص لكلمات)
const P = {
  "مضاد حيوي": "Antibiotic", "مضاد حيوي سيرنو": "Serno Antibiotic", "فيتامين د3": "Vitamin D3", "ممارس عام": "General Practitioner",
  "ميدان الدهار": "Dahar Square", "الدهار - ميدان الدهار": "Dahar - Dahar Square", "حي الكوثر": "El Kawther District", "عبد الله": "Abdullah", "أحمد عبد الله": "Ahmed Abdullah",
  "رأس غارب": "Ras Gharib", "مرسى علم": "Marsa Alam", "بني سويف": "Beni Suef", "بور سعيد": "Port Said", "علاج طبيعي": "Physiotherapy"
};

const AR_RE = /[\u0600-\u06FF]/;
const AR_WORD = /[\u0621-\u065F\u0670-\u06D3\u0750-\u077F]+/g;
const LET = "\\u0621-\\u065F\\u0670-\\u06D3\\u0750-\\u077F";
const DIAC = /[\u064B-\u065F\u0670\u0640]/g;
const ARDIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

const CONS = { "ب": "b", "ت": "t", "ث": "th", "ج": "g", "ح": "h", "خ": "kh", "د": "d", "ذ": "z", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "غ": "gh", "ف": "f", "ق": "q", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "پ": "p", "چ": "ch", "گ": "g", "ڤ": "v" };

// نقل صوتي تقريبي لكلمة عربية غير موجودة في القاموس
export function translit(word) {
  const w = word.replace(DIAC, "");
  const out = []; // عناصر: {t:'C'|'V', s}
  for (let i = 0; i < w.length; i++) {
    const c = w[i], first = i === 0, last = i === w.length - 1;
    if (CONS[c]) out.push({ t: "C", s: CONS[c] });
    else if (c === "ا" || c === "أ" || c === "آ" || c === "ء" || c === "ع" || c === "ى") out.push({ t: "V", s: "a" });
    else if (c === "إ") out.push({ t: "V", s: "e" });
    else if (c === "ة") out.push({ t: "V", s: "a" });
    else if (c === "و") out.push(first || (out.length && out[out.length - 1].t === "V") ? { t: "C", s: "w" } : { t: "V", s: "o" });
    else if (c === "ي") out.push(first || (out.length && out[out.length - 1].t === "V" && !last) ? { t: "C", s: "y" } : { t: "V", s: "i" });
    else if (c === "ئ") out.push({ t: "V", s: "e" });
    else if (c === "ؤ") out.push({ t: "V", s: "o" });
  }
  let r = "";
  for (let i = 0; i < out.length; i++) {
    r += out[i].s;
    const n = out[i + 1];
    if (n && out[i].t === "C" && n.t === "C") r += (i + 2 === out.length) ? "e" : "a";
  }
  r = r.replace(/aa+/g, "a").replace(/ii+/g, "i").replace(/oo+/g, "o");
  return r ? r[0].toUpperCase() + r.slice(1) : r;
}

function stripAl(w) { return w.length > 3 && w.startsWith("ال") ? w.slice(2) : null; }
function word(w) {
  const k = w.replace(DIAC, "");
  if (W[k] != null) return W[k];
  const a = stripAl(k);
  if (a && W[a] != null) return W[a];
  if (a) { const tl = translit(a); return "El " + tl; }
  // سوابق: و/ب/ل/ف + كلمة معروفة
  if (k.length > 2 && "وبلفك".includes(k[0]) && W[k.slice(1)] != null) {
    const p = { "و": "and ", "ب": "with ", "ل": "for ", "ف": "in ", "ك": "as " }[k[0]]; return p + W[k.slice(1)];
  }
  return translit(k);
}

let phraseRe = null;
function getPhraseRe() {
  if (!phraseRe) {
    const keys = Object.keys(P).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    phraseRe = new RegExp("(?<![" + LET + "])(" + keys.join("|") + ")(?![" + LET + "])", "g");
  }
  return phraseRe;
}

const cache = new Map();
export function addPhrases(o) { Object.keys(o).forEach(k => { if (AR_RE.test(k) && k.length > 1) P[k] = o[k]; }); phraseRe = null; cache.clear(); }
// يحوّل أي نص يحتوي حروفًا عربية إلى إنجليزي (قاموس ثم نقل صوتي) ويحوّل الأرقام العربية الهندية للاتينية
export function translateData(s) {
  if (typeof s !== "string" || !s) return s;
  const hasAr = AR_RE.test(s), hasDig = /[٠-٩۰-۹]/.test(s);
  if (!hasAr && !hasDig) return s;
  if (cache.has(s)) return cache.get(s);
  let r = s.replace(/[٠-٩۰-۹]/g, d => ARDIGITS[d]);
  if (hasAr) {
    r = r.replace(/(\d{1,2}:\d{2})(:\d{2})?\s*ص(?![\u0621-\u06D3])/g, "$1$2 AM").replace(/(\d{1,2}:\d{2})(:\d{2})?\s*م(?![\u0600-\u06FF])/g, "$1$2 PM");
    r = r.replace(/(\d)\s*كم(?![\u0600-\u06FF])/g, "$1 km").replace(/(\d)\s*م(?![\u0600-\u06FF])/g, "$1 m");
    r = r.replace(/(\d+)\s*(زيارات|زيارة)(?![\u0621-\u06D3])/g, (m, n) => n + (+n === 1 ? " visit" : " visits"))
      .replace(/(\d+)\s*(مناديب|مندوب)(?![\u0621-\u06D3])/g, (m, n) => n + (+n === 1 ? " rep" : " reps"))
      .replace(/(\d+)\s*(أطباء|طبيب)(?![\u0621-\u06D3])/g, (m, n) => n + (+n === 1 ? " doctor" : " doctors"))
      .replace(/(\d+)\s*(سجلات|سجل)(?![\u0621-\u06D3])/g, (m, n) => n + (+n === 1 ? " record" : " records"))
      .replace(/(\d+)\s*(خطط|خطة)(?![\u0621-\u06D3])/g, (m, n) => n + (+n === 1 ? " plan" : " plans"))
      .replace(/(\d+)\s*(أحرف)(?![\u0621-\u06D3])/g, "$1 characters").replace(/(\d+)\s*(أرقام)(?![\u0621-\u06D3])/g, "$1 digits");
    r = r.replace(/(?<![\u0600-\u06FF])د\.\s*/g, "Dr. ").replace(/(?<![\u0600-\u06FF])د\/\s*/g, "Dr. ");
    r = r.replace(getPhraseRe(), (m, k) => "\u0001" + P[k] + "\u0002");
    r = r.replace(AR_WORD, w => word(w)).replace(/\u0001|\u0002/g, "");
    r = r.replace(/[،]/g, ",").replace(/؟/g, "?").replace(/؛/g, ";").replace(/\s{2,}/g, " ");
    r = r.replace(/\s+([,.?;:])/g, "$1");
  }
  if (cache.size > 4000) cache.clear();
  cache.set(s, r);
  return r;
}
