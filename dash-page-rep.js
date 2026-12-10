import { state, setRepStatus, resetPin, deleteRep, sendNote, errText } from "./dash-data.js";
import { summarize } from "./dash-analytics.js";
import { $, $$, modal, toast, confirmBox, dataTable, skeleton, locBadge, repAvatar, whoDoc, whoDocT } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, weekStartOf, addDays } from "./shared-utils.js";
import { DAYS, VISIT_KIND, VISIT_TYPE, PIN_LENGTH } from "./shared-constants.js";
import { today, isReady } from "./dash-common.js";
import { visitDetail } from "./dash-visitdetail.js";

let tab = "visits", lastId = "";
const statusBadge = r => r.status === "active" ? '<span class="badge-soft b-success">نشط</span>' : '<span class="badge-soft b-danger">موقوف</span>';

export default {
  title: "ملف المندوب",
  render(host, id) {
    if (id !== lastId) { tab = "visits"; lastId = id; }
    if (!isReady("reps", "plans", "visits")) { host.innerHTML = skeleton(4); return; }
    const r = state.reps.get(id);
    if (!r) { host.innerHTML = `<a href="#/reps" class="back-link"><i class="bi bi-arrow-right"></i> المناديب</a><div class="card-x"><div class="empty"><i class="bi bi-person-x"></i>لم يتم العثور على هذا المندوب. ربما تم حذفه.</div></div>`; return; }
    const t = today(), cur = weekStartOf(t), nxt = addDays(cur, 7), mo = t.slice(0, 8) + "01";
    const s = summarize(state.plans, state.visits, mo, t, t, { rep: id }), sLate = summarize(state.plans, state.visits, addDays(t, -35), t, t, { rep: id });
    const vs = state.visits.filter(v => v.repId === id);
    const myDocs = [...state.doctors.values()].filter(d => d.repId === id);
    const planHtml = (ws, label) => {
      const p = state.plans.get(`${id}_${ws}`);
      const st = !p ? "" : p.status === "approved" ? '<span class="badge-soft b-success">معتمدة</span>' : p.status === "submitted" ? '<span class="badge-soft b-gold">بانتظار الاعتماد</span>' : '<span class="badge-soft b-secondary">مسودة</span>';
      const days = p ? DAYS.map(d => (p.days?.[d.key] || []).length ? `<div class="plan-day"><b>${d.name}</b><span>${p.days[d.key].map(x => esc(x.doctorName)).join("، ")}</span></div>` : "").join("") : "";
      return `<div class="card-x"><div class="d-flex justify-content-between align-items-center mb-2"><h6 class="mb-0">${label}</h6>${st}</div>${p ? (days || '<div class="text-secondary small">الخطة فارغة</div>') : '<div class="text-secondary small">لا توجد خطة</div>'}</div>`;
    };
    host.innerHTML = `<a href="#/reps" class="back-link"><i class="bi bi-arrow-right"></i> كل المناديب</a>
      <div class="rep-hero"><div class="rh-av">${repAvatar(r, 84)}</div>
        <div class="rh-info"><div class="rh-name">${esc(r.name)} ${statusBadge(r)}</div>
          <div class="rh-meta"><span><i class="bi bi-hash"></i>كود ${esc(r.code)}</span><span><i class="bi bi-telephone"></i>${esc(r.phone || "بدون هاتف")}</span><span><i class="bi bi-geo-alt"></i>${esc(r.area || "—")}</span>${r.email ? `<span><i class="bi bi-envelope"></i>${esc(r.email)}</span>` : ""}</div>
          <div class="rh-act no-print"><button class="btn btn-gold btn-sm" id="d-edit"><i class="bi bi-pencil ms-1"></i> تعديل البيانات</button><button class="btn btn-light btn-sm" id="d-note"><i class="bi bi-bell ms-1"></i> إرسال ملاحظة</button></div></div>
        <div class="rh-rate"><b>${s.rate}%</b><span>إنجاز هذا الشهر</span><small>${s.executed} من ${s.due}</small></div></div>
      <div class="row g-3 mb-3">
        <div class="col-6 col-lg-3"><div class="kpi"><div><b>${s.visits.length}</b><span>زيارات الشهر</span></div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi ok"><div><b>${s.executed}</b><span>خطط منفذة</span></div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi bad"><div><b>${sLate.overdue.length}</b><span>زيارات فائتة (5 أسابيع)</span></div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi gd"><div><b>${myDocs.length}</b><span>أطباؤه المسجلون</span></div></div></div></div>
      ${sLate.overdue.length ? `<div class="alert alert-danger py-2 px-3 mb-3 small"><i class="bi bi-exclamation-octagon ms-1"></i><b>زيارات فائتة لم تُنفذ (${sLate.overdue.length}):</b> ${sLate.overdue.slice(0, 10).map(o => esc(o.doctorName) + " (" + esc(fmtShortDate(o.dayKey)) + ")").join("، ")}${sLate.overdue.length > 10 ? " …" : ""}</div>` : ""}
      <div class="tabs-x no-print"><button data-t="visits" class="${tab === "visits" ? "on" : ""}">سجل الزيارات <span>${vs.length}</span></button><button data-t="plan" class="${tab === "plan" ? "on" : ""}">الخطة</button><button data-t="docs" class="${tab === "docs" ? "on" : ""}">الأطباء <span>${myDocs.length}</span></button><button data-t="acct" class="${tab === "acct" ? "on" : ""}">إدارة الحساب</button></div>
      <div id="tab-body"></div>`;
    const body = $("#tab-body", host);
    if (tab === "visits") {
      body.innerHTML = `<div class="card-x"><div id="rv-tbl"></div></div>`;
      dataTable($("#rv-tbl", body), [
        { t: "التاريخ", render: v => `${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}`, val: v => v.dayKey },
        { t: "الطبيب", render: v => whoDocT(v.doctorName, v.specialty || ""), val: v => v.doctorName },
        { t: "المنطقة", render: v => esc(v.area || "—") },
        { t: "النوع", render: v => (VISIT_KIND[v.kind] || "") + (v.visitType === "double" ? ` · <span class="badge-soft b-gold">مزدوجة${v.withManager ? " " + esc(v.withManager) : ""}</span>` : "") },
        { t: "الموقع", render: v => locBadge(v) }], vs, { onRow: visitDetail, sortIdx: 0, sortDir: -1, pageSize: 15 });
    } else if (tab === "plan") {
      body.innerHTML = `<div class="row g-3"><div class="col-md-6">${planHtml(cur, "خطة الأسبوع الحالي")}</div><div class="col-md-6">${planHtml(nxt, "خطة الأسبوع القادم")}</div></div>`;
    } else if (tab === "docs") {
      body.innerHTML = `<div class="card-x">${myDocs.length ? `<table class="dt"><thead><tr><th>الطبيب</th><th>التخصص</th><th>المنطقة</th><th>الموقع المرجعي</th></tr></thead><tbody>${myDocs.slice(0, 200).map(d => `<tr><td><b>${esc(d.name)}</b></td><td>${esc(d.specialty || "—")}</td><td>${esc(d.area || "—")}</td><td>${d.refLocation ? '<span class="badge-soft b-gold">محفوظ</span>' : '<span class="badge-soft b-secondary">لم يُحدد</span>'}</td></tr>`).join("")}</tbody></table>` : '<div class="empty"><i class="bi bi-person-vcard"></i>لا يوجد أطباء مسندون لهذا المندوب</div>'}</div>`;
    } else {
      body.innerHTML = `<div class="card-x"><h6>إدارة الحساب</h6><div class="acct-list">
        <div class="acct-row"><div><b>الرقم السري (PIN)</b><small>إنشاء رقم جديد يتوقف معه القديم فورًا</small></div><button class="btn btn-soft" id="d-pin"><i class="bi bi-key ms-1"></i> إعادة تعيين</button></div>
        <div class="acct-row"><div><b>حالة الحساب</b><small>${r.status === "active" ? "الحساب نشط. الإيقاف يمنع المندوب من استخدام التطبيق" : "الحساب موقوف حاليًا"}</small></div><button class="btn ${r.status === "active" ? "btn-soft text-danger" : "btn-navy"}" id="d-stat">${r.status === "active" ? "إيقاف الحساب" : "تفعيل الحساب"}</button></div>
        <div class="acct-row"><div><b>حذف المندوب</b><small>يفقد الدخول فورًا وتبقى زياراته في السجلات. لا يمكن التراجع</small></div><button class="btn btn-soft text-danger" id="d-del"><i class="bi bi-trash ms-1"></i> حذف نهائي</button></div></div></div>`;
    }
    $$("[data-t]", host).forEach(b => b.onclick = () => { tab = b.dataset.t; this.render(host, id); });
    $("#d-edit", host).onclick = () => { location.hash = "#/rep-new/" + id; };
    $("#d-note", host).onclick = () => modal(`إرسال ملاحظة إلى ${esc(r.name)}`, `
        <p class="small text-secondary">ستصل الملاحظة إشعارًا فوريًا داخل تطبيق المندوب.</p>
        <textarea id="nt-t" class="form-control" rows="3" maxlength="500" placeholder="اكتب الملاحظة..."></textarea><div id="nt-msg" class="mt-2"></div>`,
      { footer: `<button class="btn btn-soft" data-bs-dismiss="modal">إلغاء</button><button class="btn btn-gold px-4" id="nt-ok"><i class="bi bi-send ms-1"></i> إرسال</button>`,
        onMount: (w3, a3) => $("#nt-ok", w3).onclick = async () => {
          const b = $("#nt-ok", w3); b.disabled = true;
          try { await sendNote(r.id, $("#nt-t", w3).value); a3.close(); toast("تم إرسال الملاحظة للمندوب", "ok"); }
          catch (e) { $("#nt-msg", w3).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
        } });
    if ($("#d-stat", host)) $("#d-stat", host).onclick = async () => { const to = r.status === "active" ? "suspended" : "active"; if (await confirmBox(to === "suspended" ? "إيقاف هذا الحساب؟ لن يستطيع المندوب استخدام التطبيق." : "تفعيل الحساب؟")) { try { await setRepStatus(id, to); toast("تم تحديث الحالة", "ok"); } catch (e) { toast(errText(e), "err"); } } };
    if ($("#d-del", host)) $("#d-del", host).onclick = async () => {
      if (!(await confirmBox(`حذف المندوب ${esc(r.name)} نهائيًا؟ سيفقد الدخول فورًا وتبقى زياراته في السجلات. لا يمكن التراجع.`, "حذف نهائي", true))) return;
      try { await deleteRep(r); toast("تم حذف المندوب", "ok"); location.hash = "#/reps"; } catch (e) { toast(errText(e), "err"); }
    };
    if ($("#d-pin", host)) $("#d-pin", host).onclick = () => modal("إعادة تعيين PIN", `<p class="small text-secondary">سيتم إنشاء رقم سري جديد، ويتوقف الرقم القديم فورًا.</p>
        <input id="np" class="form-control pin" inputmode="numeric" maxlength="${PIN_LENGTH}" placeholder="PIN جديد (${PIN_LENGTH} أرقام)"><div id="np-msg" class="mt-2"></div>`,
      { footer: `<button class="btn btn-gold" id="np-ok">تعيين</button>`, onMount: (w2, a2) => $("#np-ok", w2).onclick = async () => {
        try { await resetPin(r, $("#np", w2).value); a2.close(); toast("تم تعيين الرقم السري الجديد", "ok"); } catch (e) { $("#np-msg", w2).innerHTML = `<div class="alert alert-danger py-2">${esc(errText(e))}</div>`; } } });
  }
};
