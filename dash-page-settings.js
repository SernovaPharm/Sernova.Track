import { state, seedDemo, recentLogs, saveProduct, deleteProduct, subscribe as stateSub, errText, updateBranding } from "./dash-data.js";
import { $, $$, toast, confirmBox, dataTable, skeleton, modal } from "./dash-ui.js";
import { esc, toDate } from "./shared-utils.js";
import { compressLogo } from "./shared-branding.js";
import { firebaseConfig, auth, db } from "./shared-firebase-config.js";
import { doc, getDoc, setDoc } from "./shared-fb.js";
import { MATCH_RADIUS_M, MAX_ACCURACY_M, GPS_ATTEMPTS } from "./shared-constants.js";

const ACTIONS = { create_rep: "إنشاء مندوب", update_rep: "تعديل مندوب", rep_status: "تغيير حالة مندوب", reset_pin: "إعادة تعيين PIN", add_doctor: "إضافة طبيب", edit_doctor: "تعديل طبيب", delete_doctor: "حذف طبيب", import_doctors: "استيراد أطباء", reset_ref: "إعادة تعيين موقع مرجعي", reopen_plan: "إعادة فتح خطة", approve_plan: "اعتماد خطة", delete_plan: "حذف خطة", delete_visit: "حذف زيارة", delete_rep: "حذف مندوب", send_note: "إرسال ملاحظة", save_product: "حفظ منتج", save_branding: "حفظ هوية الشركة", delete_product: "حذف منتج", seed_demo: "تحميل بيانات تجريبية", visit: "تسجيل زيارة", submit_plan: "اعتماد خطة", save_draft: "حفظ مسودة", add_doctor_rep: "إضافة طبيب", change_pin: "تغيير PIN" };
export default {
  title: "الإعدادات",
  async render(host) {
    if (host.dataset.built === "1" && host.querySelector("#st-logs")) return;
    host.dataset.built = "1";
    host.innerHTML = `<div class="row g-3"><div class="col-lg-6"><div class="card-x"><h6>معلومات النظام</h6>
      <table class="table table-sm mb-0"><tbody><tr><th>المستخدم</th><td>${esc(state.me.email)}</td></tr><tr><th>مشروع Firebase</th><td>${esc(firebaseConfig.projectId)}</td></tr>
      <tr><th>نصف قطر المطابقة</th><td>${MATCH_RADIUS_M} متر</td></tr><tr><th>أقصى دقة GPS مقبولة</th><td>${MAX_ACCURACY_M} متر (${GPS_ATTEMPTS} محاولات)</td></tr>
      <tr><th>الأسبوع</th><td>السبت إلى الخميس، والجمعة إجازة</td></tr></tbody></table>
      <button class="btn btn-soft btn-sm mt-3" id="st-diag"><i class="bi bi-shield-check ms-1"></i> فحص الصلاحيات</button><div id="st-diag-out" class="small mt-2"></div></div></div>
      <div class="col-12"><div class="card-x"><h6>هوية الشركة (تظهر في شاشات الدخول وأعلى التطبيق وعلى التقارير المطبوعة)</h6>
      <div class="row g-3 align-items-end">
        <div class="col-md-5"><label class="form-label">اسم الشركة / التطبيق</label><input id="br-name" class="form-control" maxlength="60" value="${esc(state.branding.name)}" placeholder="مثال: سرنوفا فارما"></div>
        <div class="col-md-4"><label class="form-label">الشعار (PNG أو JPG — يُضغط تلقائيًا)</label><input type="file" id="br-file" accept="image/*" class="form-control"></div>
        <div class="col-md-3"><button class="btn btn-gold w-100" id="br-save"><i class="bi bi-check2 ms-1"></i> حفظ الهوية</button></div></div>
      <div class="d-flex align-items-center gap-3 mt-3"><span id="br-prev">${state.branding.logo ? `<img src="${state.branding.logo}" alt="" style="max-height:56px;max-width:110px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:4px">` : '<span class="text-secondary small">لا يوجد شعار محفوظ</span>'}</span>
      <small class="text-secondary">لإزالة الشعار: احفظ بدون اختيار صورة مع ترك حقل الملف فارغًا لن يغيّر الشعار — للإزالة اضغط <a href="#" id="br-clear">إزالة الشعار</a>.</small></div></div></div>
      <div class="col-lg-6"><div class="card-x"><h6>بيانات تجريبية</h6><p class="small text-secondary">ينشئ مندوبين تجريبيين (الكود demo1 وdemo2 والـ PIN 123456) مع أطباء وخطة الأسبوع الحالي وبعض الزيارات، لتجربة النظام. يمكن إيقاف حساباتهم لاحقًا من صفحة المناديب.</p>
      <button class="btn btn-gold" id="st-demo"><i class="bi bi-database-add ms-1"></i> تحميل البيانات التجريبية</button><div id="st-msg" class="small mt-2"></div></div></div></div>
      <div class="card-x"><div class="d-flex justify-content-between align-items-center mb-2"><h6 class="mb-0">المنتجات التي يعرضها المناديب</h6>
      <button class="btn btn-gold btn-sm" id="pr-add"><i class="bi bi-plus-lg ms-1"></i> إضافة منتج</button></div>
      <p class="small text-secondary">تظهر هذه المنتجات للمندوب كاقتراحات جاهزة أثناء تسجيل الزيارة.</p><div id="pr-list"></div></div>
      <div class="card-x"><h6>آخر العمليات</h6><div id="st-logs">${skeleton(1)}</div></div>`;
    const drawProducts = () => {
      if (!$("#pr-list", host)) { if (unsub) unsub(); return; } // غادرنا الصفحة: أوقف الاشتراك
      const L = [...state.products.values()].sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
      $("#pr-list", host).innerHTML = L.length ? `<div class="d-flex flex-wrap gap-2">${L.map(x => `<span class="chip-x"><i class="bi bi-box-seam ms-1"></i>${esc(x.name)}<button class="chip-del" data-pd="${x.id}" title="حذف"><i class="bi bi-x-lg"></i></button></span>`).join("")}</div>` : '<div class="text-secondary small">لا توجد منتجات بعد. أضف أول منتج.</div>';
      $$("[data-pd]", host).forEach(b => b.onclick = async () => { if (await confirmBox("حذف هذا المنتج؟", "حذف", true)) { try { await deleteProduct(b.dataset.pd); drawProducts(); toast("تم حذف المنتج", "ok"); } catch (e) { toast(errText(e), "err"); } } });
    };
    const unsub = stateSub(drawProducts);
    drawProducts();
    $("#pr-add", host).onclick = () => modal("إضافة منتج", `<label class="form-label">اسم المنتج *</label><input id="pn" class="form-control" maxlength="80"><div id="pn-msg" class="mt-2"></div>`,
      { footer: `<button class="btn btn-soft" data-bs-dismiss="modal">إلغاء</button><button class="btn btn-gold px-4" id="pn-ok">حفظ</button>`,
        onMount: (w, api) => $("#pn-ok", w).onclick = async () => {
          const b = $("#pn-ok", w); b.disabled = true;
          try { await saveProduct($("#pn", w).value); api.close(); drawProducts(); toast("تم حفظ المنتج", "ok"); }
          catch (e) { $("#pn-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
        } });
    let brLogo = state.branding.logo;
    $("#br-file", host).onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try { brLogo = await compressLogo(f); $("#br-prev", host).innerHTML = `<img src="${brLogo}" alt="" style="max-height:56px;max-width:110px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:4px">`; }
      catch (x) { toast("تعذر قراءة الصورة", "err"); }
    };
    $("#br-clear", host).onclick = e => { e.preventDefault(); brLogo = ""; $("#br-prev", host).innerHTML = '<span class="text-secondary small">سيُزال الشعار عند الحفظ</span>'; };
    $("#br-save", host).onclick = async () => {
      const b = $("#br-save", host); b.disabled = true;
      try {
        await updateBranding({ name: $("#br-name", host).value, logo: brLogo });
        document.title = state.branding.name + " | لوحة التحكم";
        window.dispatchEvent(new Event("pt-brand"));
        toast("تم حفظ هوية الشركة", "ok");
      } catch (x) { toast(errText(x), "err"); }
      b.disabled = false;
    };
    $("#st-diag", host).onclick = async () => {
      const out = $("#st-diag-out", host), rows = [], row = (ok, t) => rows.push(`<div class="${ok ? "text-success" : "text-danger"}"><i class="bi bi-${ok ? "check-circle" : "x-circle"} ms-1"></i>${esc(t)}</div>`);
      out.innerHTML = "جاري الفحص...";
      const u = auth.currentUser; row(!!u, "حساب الدخول: " + (u ? u.email + " (uid: " + u.uid + ")" : "غير مسجل"));
      try {
        const pr = await getDoc(doc(db, "profiles", u.uid));
        if (!pr.exists()) row(false, "ملف المدير غير موجود في profiles بالمعرّف: " + u.uid + " (يجب أن يكون اسم المستند هو uid بالظبط)");
        else { const r = pr.data().role; row(String(r).trim().toLowerCase() === "manager", "قيمة role في ملف المدير: [" + r + "] " + (String(r).trim().toLowerCase() === "manager" ? "" : "(يجب أن تكون manager)")); }
      } catch (e) { row(false, "قراءة ملف المدير فشلت: " + (e.code || e.message)); }
      try { await getDoc(doc(db, "settings", "branding")); row(true, "قراءة هوية الشركة: تعمل"); } catch (e) { row(false, "قراءة هوية الشركة مرفوضة: " + (e.code || e.message) + " (قواعد Firestore المنشورة قديمة. انشر ملف firestore.rules الجديد)"); }
      try { await setDoc(doc(db, "settings", "branding"), { name: state.branding.name || "PharmaTrack" }, { merge: true }); row(true, "كتابة هوية الشركة: تعمل"); } catch (e) { row(false, "كتابة هوية الشركة مرفوضة: " + (e.code || e.message) + " (انشر ملف firestore.rules الجديد وتأكد من ملف المدير)"); }
      out.innerHTML = rows.join("");
    };
    $("#st-demo", host).onclick = async () => {
      if (!(await confirmBox("سيتم إنشاء حسابات مندوبين تجريبيين وبيانات تجريبية. متابعة؟"))) return;
      const b = $("#st-demo", host); b.disabled = true;
      try { await seedDemo(m => $("#st-msg", host).textContent = m); $("#st-msg", host).textContent = ""; toast("تم تحميل البيانات التجريبية", "ok"); }
      catch (e) { $("#st-msg", host).innerHTML = `<span class="text-danger">${esc(errText(e))}</span>`; } finally { b.disabled = false; }
    };
    try {
      const logs = await recentLogs(60);
      dataTable($("#st-logs", host), [
        { t: "الوقت", render: l => l.serverTime ? toDate(l.serverTime).toLocaleString("ar-EG-u-nu-latn") : "—", val: l => toDate(l.serverTime)?.getTime() || 0 },
        { t: "المستخدم", render: l => esc(l.name || l.repId || "—") },
        { t: "العملية", render: l => esc(ACTIONS[l.action] || l.action) }
      ], logs, { sortIdx: 0, sortDir: -1 });
    } catch (e) { $("#st-logs", host).innerHTML = `<div class="text-danger small">${esc(errText(e))}</div>`; }
  }
};
