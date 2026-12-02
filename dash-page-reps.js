import { state, createRep, updateRep, setRepStatus, resetPin, deleteRep, sendNote, errText } from "./dash-data.js";
import { summarize } from "./dash-analytics.js";
import { $, $$, modal, toast, confirmBox, dataTable, skeleton, locBadge } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, planItems, weekStartOf, addDays, dayKeyOf } from "./shared-utils.js";
import { DAYS, VISIT_KIND, PIN_LENGTH } from "./shared-constants.js";
import { repsList, today, isReady } from "./dash-common.js";

export default {
  title: "المناديب",
  render(host) {
    if (!isReady("reps", "plans", "visits")) { host.innerHTML = skeleton(4); return; }
    const t = today(), mo = t.slice(0, 8) + "01";
    host.innerHTML = `<div class="card-x"><div class="d-flex justify-content-between align-items-center mb-3"><h6 class="mb-0">قائمة المناديب</h6>
      <button class="btn btn-gold px-3" id="r-add"><i class="bi bi-person-plus ms-1"></i> إضافة مندوب</button></div><div id="r-tbl"></div></div>`;
    const rows = repsList().map(r => { const s = summarize(state.plans, state.visits, mo, t, t, { rep: r.id }); return { r, rate: s.rate, visits: s.visits.length }; });
    dataTable($("#r-tbl", host), [
      { t: "المندوب", render: x => `<b>${esc(x.r.name)}</b><br><small class="text-secondary">${esc(x.r.phone || "")}</small>`, val: x => x.r.name },
      { t: "الكود", render: x => `<code>${esc(x.r.code)}</code>`, val: x => x.r.code },
      { t: "المنطقة", render: x => esc(x.r.area || "—"), val: x => x.r.area || "" },
      { t: "الحالة", render: x => x.r.status === "active" ? '<span class="badge-soft b-success">نشط</span>' : '<span class="badge-soft b-danger">موقوف</span>', val: x => x.r.status },
      { t: "زيارات الشهر", render: x => x.visits, val: x => x.visits },
      { t: "الإنجاز (الشهر)", render: x => `<div class="progress" style="height:8px;min-width:90px"><div class="progress-bar bg-warning" style="width:${x.rate}%"></div></div><small>${x.rate}%</small>`, val: x => x.rate },
      { t: "", render: () => `<i class="bi bi-chevron-left text-secondary"></i>` }
    ], rows, { onRow: x => repDetail(x.r.id) });
    $("#r-add", host).onclick = () => repForm(null);
  }
};

function repForm(r) {
  modal(r ? "تعديل بيانات المندوب" : "إضافة مندوب جديد", `
    <div class="row g-3">
      <div class="col-md-6"><label class="form-label">الاسم بالكامل *</label><input id="rf-name" class="form-control" value="${esc(r?.name || "")}"></div>
      <div class="col-md-6"><label class="form-label">كود المندوب * ${r ? "(لا يتغير)" : ""}</label><input id="rf-code" class="form-control" ${r ? "disabled" : ""} value="${esc(r?.code || "")}" placeholder="مثال: R001"></div>
      <div class="col-md-6"><label class="form-label">رقم الهاتف</label><input id="rf-phone" type="tel" class="form-control" value="${esc(r?.phone || "")}"></div>
      <div class="col-md-6"><label class="form-label">المنطقة المسؤول عنها</label><input id="rf-area" class="form-control" value="${esc(r?.area || "")}"></div>
      <div class="col-md-6"><label class="form-label">البريد الإلكتروني (اختياري)</label><input id="rf-email" type="email" class="form-control" value="${esc(r?.email || "")}"></div>
      ${r ? "" : `<div class="col-md-6"><label class="form-label">PIN مبدئي * (${PIN_LENGTH} أرقام)</label><input id="rf-pin" class="form-control" inputmode="numeric" maxlength="${PIN_LENGTH}"></div>`}
    </div><div id="rf-msg" class="mt-3"></div>`,
    { footer: `<button class="btn btn-soft" data-bs-dismiss="modal">إلغاء</button><button class="btn btn-gold px-4" id="rf-ok">حفظ</button>`,
      onMount: (w, api) => $("#rf-ok", w).onclick = async () => {
        const b = $("#rf-ok", w), v = id => $("#" + id, w)?.value || ""; b.disabled = true;
        try {
          const form = { name: v("rf-name"), code: v("rf-code"), phone: v("rf-phone"), area: v("rf-area"), email: v("rf-email"), pin: v("rf-pin") };
          if (r) await updateRep(r.id, form); else await createRep(form);
          api.close(); toast(r ? "تم تحديث المندوب" : "تم إنشاء المندوب. أعطه الكود والـ PIN", "ok");
        } catch (e) { $("#rf-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
      } });
}

function repDetail(id) {
  const r = state.reps.get(id); if (!r) return;
  const t = today(), cur = weekStartOf(t), nxt = addDays(cur, 7);
  const mo = t.slice(0, 8) + "01", s = summarize(state.plans, state.visits, mo, t, t, { rep: id });
  const planHtml = ws => {
    const p = state.plans.get(`${id}_${ws}`);
    if (!p) return `<div class="text-secondary small">لا توجد خطة</div>`;
    return `<div class="mb-2">${p.status === "approved" ? '<span class="badge-soft b-success">معتمدة</span>' : p.status === "submitted" ? '<span class="badge-soft b-gold">بانتظار الاعتماد</span>' : '<span class="badge-soft b-secondary">مسودة</span>'}</div>` +
      DAYS.map(d => (p.days?.[d.key] || []).length ? `<div class="small mb-1"><b>${d.name}:</b> ${p.days[d.key].map(x => esc(x.doctorName)).join("، ")}</div>` : "").join("");
  };
  const vs = state.visits.filter(v => v.repId === id).slice(0, 40);
  modal(esc(r.name), `
    <div class="d-flex flex-wrap gap-2 mb-3"><span class="badge-soft b-navy">كود: ${esc(r.code)}</span><span class="badge-soft b-navy">${esc(r.phone || "بدون هاتف")}</span>
      <span class="badge-soft b-navy">${esc(r.area || "—")}</span>${r.status === "active" ? '<span class="badge-soft b-success">نشط</span>' : '<span class="badge-soft b-danger">موقوف</span>'}
      <span class="badge-soft b-gold">إنجاز الشهر ${s.rate}% (${s.executed}/${s.due})</span></div>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <button class="btn btn-soft" id="d-edit"><i class="bi bi-pencil ms-1"></i> تعديل</button>
      <button class="btn btn-soft" id="d-pin"><i class="bi bi-key ms-1"></i> إعادة تعيين PIN</button>
      <button class="btn ${r.status === "active" ? "btn-soft text-danger" : "btn-navy"}" id="d-stat">${r.status === "active" ? "إيقاف الحساب" : "تفعيل الحساب"}</button>
      <button class="btn btn-soft" id="d-note"><i class="bi bi-bell ms-1"></i> إرسال ملاحظة</button>
      <button class="btn btn-soft text-danger" id="d-del"><i class="bi bi-trash ms-1"></i> حذف</button></div>
    <div class="row g-3"><div class="col-md-6"><h6>خطة الأسبوع الحالي</h6>${planHtml(cur)}</div><div class="col-md-6"><h6>خطة الأسبوع القادم</h6>${planHtml(nxt)}</div></div>
    <h6 class="mt-3">سجل الزيارات (آخر ${vs.length})</h6>
    ${vs.length ? `<div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>التاريخ</th><th>الطبيب</th><th>النوع</th><th>الموقع</th></tr></thead><tbody>
      ${vs.map(v => `<tr><td>${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}</td><td>${esc(v.doctorName)}</td><td>${VISIT_KIND[v.kind]}</td><td>${locBadge(v)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="text-secondary small">لا توجد زيارات</div>'}`,
    { size: "modal-lg", onMount: (w, api) => {
      $("#d-edit", w).onclick = () => { api.close(); setTimeout(() => repForm(r), 300); };
      $("#d-stat", w).onclick = async () => { const to = r.status === "active" ? "suspended" : "active"; if (await confirmBox(to === "suspended" ? "إيقاف هذا الحساب؟ لن يستطيع المندوب استخدام التطبيق." : "تفعيل الحساب؟")) { try { await setRepStatus(id, to); api.close(); toast("تم تحديث الحالة", "ok"); } catch (e) { toast(errText(e), "err"); } } };
      $("#d-note", w).onclick = () => { api.close(); setTimeout(() => modal(`إرسال ملاحظة إلى ${esc(r.name)}`, `
        <p class="small text-secondary">ستصل الملاحظة إشعارًا فوريًا داخل تطبيق المندوب.</p>
        <textarea id="nt-t" class="form-control" rows="3" maxlength="500" placeholder="اكتب الملاحظة..."></textarea><div id="nt-msg" class="mt-2"></div>`,
        { footer: `<button class="btn btn-soft" data-bs-dismiss="modal">إلغاء</button><button class="btn btn-gold px-4" id="nt-ok"><i class="bi bi-send ms-1"></i> إرسال</button>`,
          onMount: (w3, a3) => $("#nt-ok", w3).onclick = async () => {
            const b = $("#nt-ok", w3); b.disabled = true;
            try { await sendNote(r.id, $("#nt-t", w3).value); a3.close(); toast("تم إرسال الملاحظة للمندوب", "ok"); }
            catch (e) { $("#nt-msg", w3).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
          } }), 300); };
      $("#d-del", w).onclick = async () => {
        if (!(await confirmBox(`حذف المندوب ${esc(r.name)} نهائيًا؟ سيفقد الدخول فورًا وتبقى زياراته في السجلات. لا يمكن التراجع.`, "حذف نهائي", true))) return;
        try { await deleteRep(r); api.close(); toast("تم حذف المندوب", "ok"); } catch (e) { toast(errText(e), "err"); }
      };
      $("#d-pin", w).onclick = () => { api.close(); setTimeout(() => modal("إعادة تعيين PIN", `<p class="small text-secondary">سيتم إنشاء رقم سري جديد، ويتوقف الرقم القديم فورًا.</p>
        <input id="np" class="form-control pin" inputmode="numeric" maxlength="${PIN_LENGTH}" placeholder="PIN جديد (${PIN_LENGTH} أرقام)"><div id="np-msg" class="mt-2"></div>`,
        { footer: `<button class="btn btn-gold" id="np-ok">تعيين</button>`, onMount: (w2, a2) => $("#np-ok", w2).onclick = async () => {
          try { await resetPin(r, $("#np", w2).value); a2.close(); toast("تم تعيين الرقم السري الجديد", "ok"); } catch (e) { $("#np-msg", w2).innerHTML = `<div class="alert alert-danger py-2">${esc(errText(e))}</div>`; } } }), 300); };
    } });
}
