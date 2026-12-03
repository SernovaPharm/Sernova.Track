import { state, createRep, updateRep, errText } from "./dash-data.js";
import { $, toast, skeleton, repAvatar } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { PIN_LENGTH } from "./shared-constants.js";
import { isReady } from "./dash-common.js";

export default {
  title: "المناديب",
  noLive: true,
  render(host, id) {
    if (!isReady("reps")) { host.innerHTML = skeleton(2); return; }
    const r = id ? state.reps.get(id) : null;
    if (id && !r) { host.innerHTML = `<a href="#/reps" class="back-link"><i class="bi bi-arrow-right"></i> كل المناديب</a><div class="card-x"><div class="empty"><i class="bi bi-person-x"></i>لم يتم العثور على هذا المندوب</div></div>`; return; }
    const back = r ? "#/rep/" + r.id : "#/reps";
    host.innerHTML = `<a href="${back}" class="back-link"><i class="bi bi-arrow-right"></i> ${r ? "العودة لملف المندوب" : "كل المناديب"}</a>
      <div class="ph"><div><h2>${r ? "تعديل بيانات المندوب" : "إضافة مندوب جديد"}</h2><div class="ph-sub">${r ? "عدّل البيانات ثم اضغط حفظ" : "املأ البيانات الأساسية، وسيدخل المندوب بالكود والرقم السري"}</div></div></div>
      <div class="row g-3"><div class="col-lg-8"><div class="card-x"><div class="form-sec">البيانات الأساسية</div><div class="row g-3">
        <div class="col-md-6"><label class="form-label">الاسم بالكامل *</label><input id="rf-name" class="form-control" value="${esc(r?.name || "")}"></div>
        <div class="col-md-6"><label class="form-label">كود المندوب * ${r ? "(لا يتغير)" : ""}</label><input id="rf-code" class="form-control" ${r ? "disabled" : ""} value="${esc(r?.code || "")}" placeholder="مثال: R001"></div>
        <div class="col-md-6"><label class="form-label">رقم الهاتف</label><input id="rf-phone" type="tel" class="form-control" value="${esc(r?.phone || "")}"></div>
        <div class="col-md-6"><label class="form-label">المنطقة المسؤول عنها</label><input id="rf-area" class="form-control" value="${esc(r?.area || "")}"></div>
        <div class="col-md-6"><label class="form-label">البريد الإلكتروني (اختياري)</label><input id="rf-email" type="email" class="form-control" value="${esc(r?.email || "")}"></div></div>
        ${r ? "" : `<div class="form-sec mt-4">بيانات الدخول</div><div class="row g-3"><div class="col-md-6"><label class="form-label">PIN مبدئي * (${PIN_LENGTH} أرقام)</label><input id="rf-pin" class="form-control" inputmode="numeric" maxlength="${PIN_LENGTH}"></div></div>`}
        <div id="rf-msg" class="mt-3"></div>
        <div class="d-flex gap-2 mt-4"><button class="btn btn-gold px-4" id="rf-ok"><i class="bi bi-check2 ms-1"></i> ${r ? "حفظ التعديلات" : "حفظ وإنشاء الحساب"}</button><a class="btn btn-soft" href="${back}">إلغاء</a></div></div></div>
      <div class="col-lg-4"><div class="card-x text-center">${r ? repAvatar(r, 84) : '<span class="avatar-fb" style="width:84px;height:84px;font-size:2rem"><i class="bi bi-person-plus"></i></span>'}
        <div class="fw-bold mt-3" style="color:var(--title)">${r ? esc(r.name) : "مندوب جديد"}</div>
        <p class="small text-secondary mt-2 mb-0">${r ? "الصورة الشخصية يضيفها المندوب من قائمته داخل التطبيق." : "بعد الحفظ تسلّم المندوب الكود والـ PIN. يستطيع إضافة صورته بنفسه من التطبيق."}</p></div></div></div>`;
    $("#rf-ok", host).onclick = async () => {
      const b = $("#rf-ok", host), v = k => $("#" + k, host)?.value || ""; b.disabled = true;
      try {
        const form = { name: v("rf-name"), code: v("rf-code"), phone: v("rf-phone"), area: v("rf-area"), email: v("rf-email"), pin: v("rf-pin") };
        if (r) { await updateRep(r.id, form); toast("تم تحديث المندوب", "ok"); location.hash = "#/rep/" + r.id; }
        else { await createRep(form); toast("تم إنشاء المندوب. أعطه الكود والـ PIN", "ok"); location.hash = "#/reps"; }
      } catch (e) { $("#rf-msg", host).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
    };
  }
};
