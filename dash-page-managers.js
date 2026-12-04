import { state, listSupervisors, createSupervisor, renameSupervisor, deleteSupervisor, assignTeam, errText, syncManagerNames } from "./dash-data.js";
import { $, modal, toast, confirmBox, skeleton, pageHead } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { isReady } from "./dash-common.js";

// صفحة المديرين (المدير العام فقط): إنشاء حسابات المشرفين وتحديد فريق كل مشرف
export default {
  title: "المديرون",
  render(host) {
    if (!isReady("reps")) { host.innerHTML = skeleton(3); return; }
    host.innerHTML = pageHead("المديرون", "كل مشرف يدخل بحسابه ويرى فريقه فقط، وأنت تبقى المدير العام فوق الجميع", `<button class="btn btn-gold px-3" id="m-add"><i class="bi bi-person-plus ms-1"></i> إضافة مشرف</button>`) + `<div class="card-x" id="m-body"><div class="text-secondary small">جاري التحميل...</div></div>`;
    $("#m-add", host).onclick = () => addModal(() => this.render(host));
    draw($("#m-body", host), () => this.render(host));
  }
};

async function draw(host, refresh) {
  let sups;
  try { sups = await listSupervisors(); } catch (e) { host.innerHTML = `<div class="alert alert-danger">${esc(errText(e))}</div>`; return; }
  syncManagerNames(sups).catch(e => console.warn("sync managers", e));
  if (!sups.length) { host.innerHTML = `<div class="empty"><i class="bi bi-diagram-3"></i>لا يوجد مشرفون بعد. أضف أول مشرف من الزر بالأعلى.</div>`; return; }
  const teamOf = uid => [...state.reps.values()].filter(r => r.managerId === uid);
  host.innerHTML = `<div class="row g-3">${sups.map(s => { const team = teamOf(s.uid);
    return `<div class="col-md-6 col-xl-4"><div class="card-x h-100">
      <div class="d-flex align-items-center gap-2 mb-2"><span class="avatar-fb" style="width:44px;height:44px"><i class="bi bi-person-badge"></i></span>
        <div><b>${esc(s.name || "بدون اسم")}</b><br><small class="text-secondary">${esc(s.email || "")}</small></div></div>
      <div class="small mb-3"><i class="bi bi-people ms-1"></i> ${team.length ? team.map(r => esc(r.name)).join("، ") : '<span class="text-secondary">لا يوجد مناديب بعد</span>'}</div>
      <div class="d-flex gap-2">
        <button class="btn btn-gold btn-sm" data-team="${s.uid}" data-n="${esc(s.name)}"><i class="bi bi-people ms-1"></i> الفريق</button>
        <button class="btn btn-soft btn-sm" data-ren="${s.uid}" data-n="${esc(s.name)}"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-soft btn-sm text-danger me-auto" data-del="${s.uid}" data-n="${esc(s.name)}"><i class="bi bi-trash"></i></button>
      </div></div></div>`; }).join("")}</div>`;
  host.onclick = async e => {
    const t = e.target.closest("[data-team],[data-ren],[data-del]"); if (!t) return;
    const uid = t.dataset.team || t.dataset.ren || t.dataset.del, name = t.dataset.n || "";
    if (t.dataset.team) teamModal(uid, name, refresh);
    if (t.dataset.ren) {
      modal("تعديل اسم المشرف", `<label class="form-label">الاسم</label><input id="rn-name" class="form-control" value="${esc(name)}">`, {
        footer: `<button class="btn btn-gold px-4" id="rn-ok">حفظ</button>`,
        onMount: (w, api) => { $("#rn-ok", w).onclick = async () => {
          try { await renameSupervisor(uid, $("#rn-name", w).value); api.close(); toast("تم حفظ الاسم", "ok"); refresh(); }
          catch (x) { toast(errText(x), "err"); }
        }; }
      });
    }
    if (t.dataset.del) {
      if (await confirmBox(`حذف حساب المشرف ${esc(name)}؟ لن يستطيع الدخول للوحة بعد الآن. (لا يمكن حذفه وهو مسؤول عن مناديب)`, "حذف", true)) {
        try { await deleteSupervisor(uid); toast("تم حذف المشرف", "ok"); refresh(); }
        catch (x) { toast(errText(x), "err"); }
      }
    }
  };
}

function addModal(refresh) {
  modal("إضافة مشرف جديد", `<div class="row g-3">
    <div class="col-12"><label class="form-label">الاسم بالكامل *</label><input id="sm-name" class="form-control" placeholder="مثال: أحمد عبد الله"></div>
    <div class="col-12"><label class="form-label">البريد الإلكتروني للدخول *</label><input id="sm-email" type="email" class="form-control" autocomplete="off" placeholder="name@example.com"></div>
    <div class="col-12"><label class="form-label">كلمة المرور * (6 أحرف على الأقل)</label><input id="sm-pass" type="text" class="form-control" autocomplete="off"></div>
    <div class="small text-secondary">يدخل المشرف لوحة التحكم بهذا البريد وكلمة المرور، ويرى فريقه فقط. اسمه سيظهر تلقائيًا للمناديب في اختيار «مع المدير» للزيارة المزدوجة.</div>
    <div id="sm-msg"></div></div>`, {
    footer: `<button class="btn btn-gold px-4" id="sm-ok">إنشاء الحساب</button>`,
    onMount: (w, api) => { $("#sm-ok", w).onclick = async () => {
      const b = $("#sm-ok", w); b.disabled = true;
      try {
        await createSupervisor({ name: $("#sm-name", w).value, email: $("#sm-email", w).value, password: $("#sm-pass", w).value });
        api.close(); toast("تم إنشاء حساب المشرف", "ok"); refresh();
      } catch (x) { $("#sm-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(x))}</div>`; b.disabled = false; }
    }; }
  });
}

function teamModal(uid, name, refresh) {
  const reps = [...state.reps.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  modal(`فريق المشرف: ${esc(name)}`, `<div class="small text-secondary mb-2">اختر المناديب الذين يتبعون هذا المشرف. اختيار مندوب تابع لمشرف آخر ينقله إليه.</div>
    <div style="max-height:320px;overflow:auto">${reps.map(r => {
      const owner = r.managerId || "", mine = owner === uid;
      return `<label class="d-flex align-items-center gap-2 py-1"><input type="checkbox" class="form-check-input tm-cb" value="${r.id}" ${mine ? "checked" : ""}>
        <span>${esc(r.name)} <small class="text-secondary">${esc(r.code)}</small></span>
        ${owner && !mine ? '<small class="badge-soft b-gold">تابع لمشرف آخر</small>' : ""}</label>`; }).join("") || '<div class="empty"><i class="bi bi-people"></i>لا يوجد مناديب بعد</div>'}</div>
    <div id="tm-msg" class="mt-2"></div>`, {
    footer: `<button class="btn btn-gold px-4" id="tm-ok">حفظ الفريق</button>`,
    onMount: (w, api) => { $("#tm-ok", w).onclick = async () => {
      const b = $("#tm-ok", w); b.disabled = true; b.textContent = "جاري الحفظ...";
      try {
        const ids = [...w.querySelectorAll(".tm-cb:checked")].map(c => c.value);
        await assignTeam(uid, ids);
        api.close(); toast("تم حفظ الفريق", "ok"); refresh();
      } catch (x) { $("#tm-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(x))}</div>`; b.disabled = false; b.textContent = "حفظ الفريق"; }
    }; }
  });
}
