import { state, saveProduct, deleteProduct, subscribe as stateSub, errText, updateBranding, loadManagers, saveManagers } from "./dash-data.js";
import { $, $$, toast, confirmBox, dataTable, skeleton, modal } from "./dash-ui.js";
import { esc, toDate } from "./shared-utils.js";
import { compressLogo } from "./shared-branding.js";

const ACTIONS = { create_rep: "إنشاء مندوب", update_rep: "تعديل مندوب", rep_status: "تغيير حالة مندوب", reset_pin: "إعادة تعيين PIN", add_doctor: "إضافة طبيب", edit_doctor: "تعديل طبيب", delete_doctor: "حذف طبيب", import_doctors: "استيراد أطباء", reset_ref: "إعادة تعيين موقع مرجعي", reopen_plan: "إعادة فتح خطة", approve_plan: "اعتماد خطة", delete_plan: "حذف خطة", delete_visit: "حذف زيارة", delete_rep: "حذف مندوب", send_note: "إرسال ملاحظة", save_product: "حفظ منتج", save_branding: "حفظ هوية الشركة", delete_product: "حذف منتج", seed_demo: "تحميل بيانات تجريبية", visit: "تسجيل زيارة", submit_plan: "اعتماد خطة", save_draft: "حفظ مسودة", add_doctor_rep: "إضافة طبيب", change_pin: "تغيير PIN" };
export default {
  title: "الإعدادات",
  async render(host) {
    if (host.dataset.built === "1" && host.querySelector("#pr-list")) return;
    host.dataset.built = "1";
    host.innerHTML = `<div class="row g-3"><div class="col-12"><div class="card-x"><h6>هوية الشركة (تظهر في شاشات الدخول وأعلى التطبيق وعلى التقارير المطبوعة)</h6>
      <div class="row g-3 align-items-end">
        <div class="col-md-5"><label class="form-label">اسم الشركة / التطبيق</label><input id="br-name" class="form-control" maxlength="60" value="${esc(state.branding.name)}" placeholder="مثال: سرنوفا فارما"></div>
        <div class="col-md-4"><label class="form-label">الشعار (PNG أو JPG — يُضغط تلقائيًا)</label><input type="file" id="br-file" accept="image/*" class="form-control"></div>
        <div class="col-md-3"><button class="btn btn-gold w-100" id="br-save"><i class="bi bi-check2 ms-1"></i> حفظ الهوية</button></div></div>
      <div class="d-flex align-items-center gap-3 mt-3"><span id="br-prev">${state.branding.logo ? `<img src="${state.branding.logo}" alt="" style="max-height:56px;max-width:110px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:4px">` : '<span class="text-secondary small">لا يوجد شعار محفوظ</span>'}</span>
      <small class="text-secondary">لإزالة الشعار: احفظ بدون اختيار صورة مع ترك حقل الملف فارغًا لن يغيّر الشعار — للإزالة اضغط <a href="#" id="br-clear">إزالة الشعار</a>.</small></div></div></div>
      </div>
      <div class="card-x"><div class="d-flex justify-content-between align-items-center mb-2"><h6 class="mb-0">المنتجات التي يعرضها المناديب</h6>
      <button class="btn btn-gold btn-sm" id="pr-add"><i class="bi bi-plus-lg ms-1"></i> إضافة منتج</button></div>
      <p class="small text-secondary">تظهر هذه المنتجات للمندوب كاقتراحات جاهزة أثناء تسجيل الزيارة.</p><div id="pr-list"></div></div>
      <div class="card-x"><div class="d-flex justify-content-between align-items-center mb-2"><h6 class="mb-0">المديرون (لزيارة Double)</h6>
      <button class="btn btn-gold btn-sm" id="mg-add"><i class="bi bi-plus-lg ms-1"></i> إضافة مدير</button></div>
      <p class="small text-secondary">عند تسجيل زيارة مزدوجة يختار المندوب اسم المدير الذي كان معه من هذه القائمة، وتظهر الزيارة في السجل والتقارير باسمه.</p><div id="mg-list"><div class="text-secondary small">جاري التحميل...</div></div></div>`;
    const drawProducts = () => {
      if (!$("#pr-list", host)) { if (unsub) unsub(); return; } // غادرنا الصفحة: أوقف الاشتراك
      const L = [...state.products.values()].sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
      $("#pr-list", host).innerHTML = L.length ? `<div class="d-flex flex-wrap gap-2">${L.map(x => `<span class="chip-x"><i class="bi bi-box-seam ms-1"></i>${esc(x.name)}<button class="chip-del" data-pd="${x.id}" title="حذف"><i class="bi bi-x-lg"></i></button></span>`).join("")}</div>` : '<div class="text-secondary small">لا توجد منتجات بعد. أضف أول منتج.</div>';
      $$("[data-pd]", host).forEach(b => b.onclick = async () => { if (await confirmBox("حذف هذا المنتج؟", "حذف", true)) { try { await deleteProduct(b.dataset.pd); drawProducts(); toast("تم حذف المنتج", "ok"); } catch (e) { toast(errText(e), "err"); } } });
    };
    const unsub = stateSub(drawProducts);
    drawProducts();
    // قائمة المديرين (أسماء يختار منها المندوب في الزيارة المزدوجة)
    let mgNames = [];
    const drawManagers = () => {
      const box = $("#mg-list", host); if (!box) return;
      box.innerHTML = mgNames.length ? `<div class="d-flex flex-wrap gap-2">${mgNames.map(n => `<span class="chip-x"><i class="bi bi-person-badge ms-1"></i>${esc(n)}<button class="chip-del" data-md="${esc(n)}" title="حذف"><i class="bi bi-x-lg"></i></button></span>`).join("")}</div>` : '<div class="text-secondary small">لا توجد أسماء بعد. أضف اسم كل مدير يمكن أن يرافق المندوب في زيارة.</div>';
      $$("[data-md]", host).forEach(b => b.onclick = async () => {
        if (!(await confirmBox("حذف هذا الاسم من القائمة؟", "حذف", true))) return;
        try { mgNames = await saveManagers(mgNames.filter(n => n !== b.dataset.md)); drawManagers(); toast("تم حذف الاسم", "ok"); }
        catch (e) { toast(errText(e), "err"); }
      });
    };
    loadManagers().then(L => { mgNames = L; drawManagers(); }).catch(() => { const box = $("#mg-list", host); if (box) box.innerHTML = '<div class="text-danger small">تعذر تحميل القائمة</div>'; });
    $("#mg-add", host).onclick = () => modal("إضافة مدير", `<label class="form-label">اسم المدير *</label><input id="mn" class="form-control" maxlength="120"><div id="mn-msg" class="mt-2"></div>`,
      { footer: `<button class="btn btn-soft" data-bs-dismiss="modal">إلغاء</button><button class="btn btn-gold px-4" id="mn-ok">حفظ</button>`,
        onMount: (w, api) => $("#mn-ok", w).onclick = async () => {
          const name = $("#mn", w).value.trim();
          if (!name) { $("#mn-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">اكتب الاسم</div>`; return; }
          const b = $("#mn-ok", w); b.disabled = true;
          try { mgNames = await saveManagers([...mgNames, name]); api.close(); drawManagers(); toast("تم حفظ الاسم", "ok"); }
          catch (e) { $("#mn-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
        } });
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
  }
};
