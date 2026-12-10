import { state, saveDoctor, deleteDoctor, resetRefLocation, importDoctors, errText, findRepByName } from "./dash-data.js";
import { $, $$, modal, toast, confirmBox, dataTable, skeleton, exportXlsx, picker, bindPicker, whoRep, whoDoc, whoRepT, whoDocT } from "./dash-ui.js";
import { stripDr, esc, normText, fmtShortDate, toDate, parseDoctorRows, DOCTOR_TEMPLATE_HEADERS, dayKeyOf, S } from "./shared-utils.js";
import { repsList, areasList, isReady } from "./dash-common.js";
import { printReport, exportParts } from "./shared-reportkit.js";

const q = { text: "", area: "", rep: "" };
export default {
  title: "الأطباء",
  render(host) {
    if (!isReady("reps", "doctors")) { host.innerHTML = skeleton(4); return; }
    const reps = repsList();
    host.innerHTML = `<div class="card-x"><div class="filters mb-3">
      <div style="flex:2"><label>بحث بالاسم</label><input id="q-t" class="form-control" value="${esc(q.text)}" placeholder="اسم الطبيب..."></div>
      <div><label>المنطقة</label><select id="q-a" class="form-select"><option value="">كل المناطق</option>${areasList().map(a => `<option ${q.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></div>
      <div><label>المندوب</label>${picker({ id: "q-r", allLabel: "الكل", value: q.rep || "", placeholder: "اكتب اسم المندوب", items: [{ v: "_none", label: "غير مسند", sub: "" }, ...reps.map(r => ({ v: r.id, label: r.name, sub: [r.code, r.area].filter(Boolean).join(" · ") }))] })}</div></div>
      <div class="d-flex flex-wrap gap-2 mb-3"><button class="btn btn-gold px-3" id="d-add"><i class="bi bi-plus-lg ms-1"></i> إضافة طبيب</button>
      <button class="btn btn-navy" id="d-imp"><i class="bi bi-file-earmark-arrow-up ms-1"></i> استيراد Excel</button>
      <button class="btn btn-soft" id="d-exp"><i class="bi bi-file-earmark-arrow-down ms-1"></i> تصدير Excel</button>
      <button class="btn btn-soft" id="d-tpl"><i class="bi bi-download ms-1"></i> نموذج Excel جاهز</button><button class="btn btn-soft no-print" id="d-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button></div><div id="d-tbl"></div></div>`;
    const draw = () => {
      const t = normText(q.text);
      const rows = [...state.doctors.values()].filter(d => (!t || normText(d.name).includes(t)) && (!q.area || d.area === q.area) &&
        (!q.rep || (q.rep === "_none" ? !d.repId : d.repId === q.rep))).sort((a, b) => S(a.name).localeCompare(S(b.name), "ar"));
      dataTable($("#d-tbl", host), [
        { t: "الطبيب", render: d => whoDocT(d.name, d.specialty || ""), val: d => d.name },
        { t: "التخصص", render: d => esc(d.specialty || "—"), val: d => d.specialty || "" },
        { t: "المنطقة", render: d => esc(d.area), val: d => d.area },
        { t: "المندوب", render: d => d.repId ? whoRepT(state.reps.get(d.repId)?.name || d.repName || "—") : '<span class="text-secondary">غير مسند</span>', val: d => d.repName || "" },
        { t: "الهاتف", render: d => esc(d.phone || "—") },
        { t: "الموقع", render: d => d.refLocation ? '<span class="badge-soft b-gold">مرجعي مسجل</span>' : '<span class="badge-soft b-secondary">لم يُسجل</span>', val: d => d.refLocation ? 1 : 0 },
        { t: "المصدر", render: d => esc(d.source || "—"), val: d => d.source || "" },
        { t: "تاريخ الإضافة", render: d => d.createdAt ? esc(fmtShortDate(dayKeyOf(toDate(d.createdAt)))) : "—", val: d => toDate(d.createdAt)?.getTime() || 0 }
      ], rows, { onRow: d => doctorForm(d), pageSize: 30,
        bulk: { noun: "أطباء", confirmNoun: "الأطباء", one: "طبيب واحد", idOf: d => d.id, warn: "بيانات الطبيب بتتشال من القايمة، وسجل زياراته السابقة يبقى محفوظًا.",
          onDelete: async (picked) => { for (const d of picked) await deleteDoctor(d.id); },
          reload: () => this.render(host), errText } });
      host._rows = rows;
    };
    draw();
    $("#q-t", host).oninput = e => { q.text = e.target.value; draw(); };
    $("#q-a", host).onchange = e => { q.area = e.target.value; draw(); };
    bindPicker(host, "q-r", v => { q.rep = v; draw(); });
    $("#d-add", host).onclick = () => doctorForm(null);
    $("#d-imp", host).onclick = importModal;
    $("#d-tpl", host).onclick = () => exportXlsx("نموذج-الأطباء.xlsx", [{ name: "الأطباء", headers: DOCTOR_TEMPLATE_HEADERS, rows: [["د. أحمد علي", "باطنة", "الغردقة", "شارع سيد قراعة", "01000000000", repsList()[0]?.name || "اسم المندوب كما هو في شاشة المناديب"], ["د. منى حسن", "أطفال", "القاهرة", "مدينة نصر", "01100000000", repsList()[1]?.name || repsList()[0]?.name || ""]] }]);
    const dPart = () => ({ name: "الأطباء", headers: [...DOCTOR_TEMPLATE_HEADERS, "المصدر", "الموقع المرجعي"],
      rows: host._rows.map(d => [d.name, d.specialty || "", d.area, d.address || "", d.phone || "", state.reps.get(d.repId)?.name || "", d.source || "", d.refLocation ? "مسجل" : "لم يُسجل"]) });
    $("#d-exp", host).onclick = () => exportParts({ filename: `الأطباء-${dayKeyOf()}.xlsx`, parts: [dPart()] });
    $("#d-print", host).onclick = () => printReport({ title: "قائمة الأطباء", sub: `${host._rows.length} طبيب`, meta: [q.area || "كل المناطق", q.rep ? (state.reps.get(q.rep)?.name || "غير مسند") : "كل المناديب"], parts: [dPart()], brand: state.branding });
  }
};

function doctorForm(d) {
  const reps = repsList();
  modal(d ? "تعديل طبيب" : "إضافة طبيب", `<div class="row g-3">
    <div class="col-md-6"><label class="form-label">اسم الطبيب *</label><input id="df-name" class="form-control" value="${esc(stripDr(d?.name || ""))}"></div>
    <div class="col-md-6"><label class="form-label">التخصص</label><input id="df-spec" class="form-control" value="${esc(d?.specialty || "")}"></div>
    <div class="col-md-6"><label class="form-label">المنطقة *</label><input id="df-area" class="form-control" value="${esc(d?.area || "")}"></div>
    <div class="col-md-6"><label class="form-label">رقم الهاتف</label><input id="df-phone" class="form-control" value="${esc(d?.phone || "")}"></div>
    <div class="col-md-8"><label class="form-label">العنوان</label><input id="df-addr" class="form-control" value="${esc(d?.address || "")}"></div>
    <div class="col-md-4"><label class="form-label">المندوب المسؤول</label>${picker({ id: "df-rep", value: d?.repId || "", allLabel: "غير مسند", placeholder: "اكتب اسم المندوب للبحث", items: reps.map(r => ({ v: r.id, label: r.name, sub: [r.code, r.area].filter(Boolean).join(" · ") })) })}</div>
    </div>${d ? `<div class="mt-3 small">الموقع المرجعي: ${d.refLocation ? `${d.refLocation.lat.toFixed(5)}, ${d.refLocation.lng.toFixed(5)} <button class="btn btn-soft btn-sm me-2" id="df-ref">إعادة تعيين الموقع المرجعي</button>` : "لم يُسجل بعد (يُسجل عند أول زيارة ناجحة)"}</div>` : ""}
    <div id="df-msg" class="mt-3"></div>`,
    { footer: `${d ? '<button class="btn btn-soft text-danger me-auto" id="df-del"><i class="bi bi-trash"></i> حذف</button>' : ""}<button class="btn btn-gold px-4" id="df-ok">حفظ</button>`,
      onMount: (w, api) => {
        bindPicker(w, "df-rep");
        $("#df-ok", w).onclick = async () => {
          const v = id => $("#" + id, w).value, b = $("#df-ok", w); b.disabled = true;
          try { await saveDoctor({ name: v("df-name"), specialty: v("df-spec"), area: v("df-area"), phone: v("df-phone"), address: v("df-addr"), repId: v("df-rep") }, d?.id); api.close(); toast("تم الحفظ", "ok"); }
          catch (e) { $("#df-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
        };
        const del = $("#df-del", w); if (del) del.onclick = async () => { if (await confirmBox("حذف هذا الطبيب نهائيًا؟ سجل زياراته السابقة يبقى محفوظًا.", "حذف", true)) { try { await deleteDoctor(d.id); api.close(); toast("تم الحذف", "ok"); } catch (e) { toast(errText(e), "err"); } } };
        const rf = $("#df-ref", w); if (rf) rf.onclick = async () => { if (await confirmBox("سيُسجَّل الموقع المرجعي من جديد عند أول زيارة قادمة. متابعة؟")) { try { await resetRefLocation(d.id); api.close(); toast("تمت إعادة تعيين الموقع المرجعي", "ok"); } catch (e) { toast(errText(e), "err"); } } };
      } });
}

const STATE_UI = { ok: ["جاهز", "success"], incomplete: ["ناقص", "danger"], dupfile: ["مكرر في الملف", "secondary"], dupdb: ["موجود مسبقًا", "secondary"], badrep: ["المندوب غير موجود", "danger"] };
function importModal() {
  let parsed = null;
  modal("استيراد الأطباء من Excel", `
    <p class="small text-secondary">ارفع ملف Excel (xlsx/xls/csv). يتم التعرف على الأعمدة العربية والإنجليزية تلقائيًا. الأعمدة المطلوبة: اسم الطبيب والمنطقة. حمّل النموذج الجاهز من الصفحة السابقة إن احتجت.</p>
    <input type="file" id="im-file" class="form-control mb-3" accept=".xlsx,.xls,.csv">
    <div id="im-prev"></div>`,
    { size: "modal-xl", footer: `<div class="me-auto d-flex align-items-center gap-2"><label class="small mb-0">المندوب الافتراضي:</label><div style="width:220px">${picker({ id: "im-rep", allLabel: "بدون", placeholder: "المندوب الافتراضي", items: repsList().map(r => ({ v: r.id, label: r.name, sub: r.code || "" })) })}</div></div><button class="btn btn-gold px-4" id="im-ok" disabled>حفظ</button>`,
      onMount: (w, api) => {
        $("#im-file", w).onchange = async e => {
          const file = e.target.files[0]; if (!file) return;
          try {
            const wb = /\.csv$/i.test(file.name) ? XLSX.read(await file.text(), { type: "string" }) : XLSX.read(await file.arrayBuffer(), { type: "array" });
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: false });
            parsed = parseDoctorRows(rows, new Set([...state.doctors.values()].map(d => d.key || d.id)));
            // ربط كل صف بمندوب حسب الاسم (أو الكود القديم) قبل الحفظ
            parsed.items.forEach(i => {
              const r = i.repName ? findRepByName(i.repName) : null;
              i.repId = r?.id || "";
              if (i.repName && !r && i.state === "ok") { i.state = "badrep"; i.reason = "اسم المندوب غير موجود في المناديب"; }
              if (r) i.repName = r.name;
            });
          } catch (x) { $("#im-prev", w).innerHTML = `<div class="alert alert-danger">تعذر قراءة الملف</div>`; return; }
          if (parsed.error) { $("#im-prev", w).innerHTML = `<div class="alert alert-danger">${esc(parsed.error)}</div>`; $("#im-ok", w).disabled = true; return; }
          const c = s => parsed.items.filter(i => i.state === s).length, ok = c("ok");
          $("#im-prev", w).innerHTML = `<div class="d-flex flex-wrap gap-2 mb-2"><span class="badge-soft b-success">جاهز ${ok}</span><span class="badge-soft b-danger">ناقص ${c("incomplete")}</span><span class="badge-soft b-danger">مندوب غير موجود ${c("badrep")}</span><span class="badge-soft b-secondary">مكرر ${c("dupfile") + c("dupdb")}</span></div>
            <div class="tbl-wrap" style="max-height:340px"><table class="dt"><thead><tr><th>سطر</th><th>الاسم</th><th>التخصص</th><th>المنطقة</th><th>الهاتف</th><th>المندوب</th><th>الحالة</th></tr></thead><tbody>
            ${parsed.items.slice(0, 300).map(i => `<tr><td>${i.line}</td><td>${esc(i.name)}</td><td>${esc(i.specialty)}</td><td>${esc(i.area)}</td><td>${esc(i.phone)}</td><td>${esc(i.repName || "—")}${i.repId ? ` <span class="badge-soft b-success">${esc(state.reps.get(i.repId)?.code || "")}</span>` : ""}</td><td><span class="badge-soft b-${STATE_UI[i.state][1]}">${STATE_UI[i.state][0]}${i.reason && i.state !== "ok" ? " - " + i.reason : ""}</span></td></tr>`).join("")}</tbody></table></div>
            ${parsed.items.length > 300 ? `<small class="text-secondary">المعاينة تعرض أول 300 صف من ${parsed.items.length}</small>` : ""}`;
          $("#im-ok", w).disabled = !ok; $("#im-ok", w).textContent = `حفظ ${ok} طبيب`;
        };
        $("#im-ok", w).onclick = async () => {
          const b = $("#im-ok", w); b.disabled = true;
          try { const n = await importDoctors(parsed.items, $("#im-rep", w).value, (d, t) => b.textContent = `جاري الحفظ ${d}/${t}`); api.close(); toast(`تم استيراد ${n} طبيب`, "ok"); }
          catch (e) { toast(errText(e), "err"); b.disabled = false; }
        };
      } });
}
