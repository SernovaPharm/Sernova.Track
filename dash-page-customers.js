// ===== Customers: شاشة العملاء (نفس مجموعة doctors) + استيراد/تصدير Excel ونموذج جاهز وطباعة =====
import { state, subscribe, saveCustomer, importCustomers, deleteDoctorOnly, bulkDeleteDoctors, errText } from "./dash-data.js";
import { $, modal, toast, confirmBox, pageHead, skeleton, exportXlsx, blockedMsg, picker, bindPicker, ini } from "./dash-ui.js";
import { esc, doctorId, stripDr, dayKeyOf, normCode } from "./shared-utils.js";
import { repsList } from "./dash-common.js";
import { SPECS, comboHtml, wireFF, val, pickVal, setPick } from "./shared-ff.js";
import { printReport, exportParts } from "./shared-reportkit.js";
import { ensureXlsx } from "./shared-libs.js";
import { bulkBar, bulkCell, wireBulk } from "./shared-bulk.js";
import { ff, startFF, ffReady, onFF, multiHtml, pickVals } from "./shared-ff.js";

const COLS = ["Name", "Type", "Specialty", "Area", "Governorate", "Brick", "Address", "Frequency", "Assigned to"];
const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
const list = () => [...state.doctors.values()].map((d) => {
  // المندوب المربوط بالدكتور: repId/repName من الاستيراد أو شاشة المندوب، وبعده بيانات موظف Field Force
  // سجل الموظف هو مصدر الاسم والكود: بالـemployeeId أولًا، وبعدين حساب الدخول المربوط، وبعدين الكود المخزّن
  const emps = ff.employees || [];
  const acc = d.repId ? state.reps.get(d.repId) : null;
  const emp = (d.employeeId && emps.find((e) => e.id === d.employeeId))
    || (acc && emps.find((e) => normCode(e.code) === normCode(acc.code) && normCode(e.name) === normCode(acc.name)))
    || (d.employeeCode && emps.find((e) => normCode(e.code) === normCode(d.employeeCode)))
    || null;
  const repName = emp ? (emp.name || "") : "";
  const repCode = emp ? String(emp.code || "").toUpperCase() : "";
  const empId = emp ? emp.id : (d.employeeId || "");
  return {
    id: d.id, key: d.key || d.id, name: d.name || "", type: d.type || "", specialty: d.specialty || "",
    specialties: Array.isArray(d.specialties) ? d.specialties : (d.specialty ? String(d.specialty).split(" · ") : []),
    employeeName: d.employeeName || "", employeeCode: d.employeeCode || "",
    repId: d.repId || "", repName, repCode, empId,
    repKey: empId ? "emp:" + empId : "",
    area: d.area || "", governorate: d.governorate || "", brick: d.brick || "", address: d.address || "", frequency: d.frequency || ""
  };
}).sort((a, b) => a.name.localeCompare(b.name, "en"));

const q = { text: "", type: "", area: "", rep: "" };
const rowVals = (r) => [r.name, r.type, r.specialty, r.area, r.governorate, r.brick, r.address, r.frequency, r.repName || ""];
const exportVals = (r) => [r.name, r.type, r.specialty, r.area, r.governorate, r.brick, r.address, r.frequency, (r.repName || "") + (r.repCode ? ` (${r.repCode})` : "")];

export default {
  title: "Doctors",
  render(host) {
    let shown = [];
    const draw = () => {
      if (!state.ready.doctors && !state.doctors.size) { host.innerHTML = pageHead("Doctors", "") + skeleton(2); return; }
      const all = list();
      const types = [...new Set(all.map((r) => r.type).filter(Boolean))].sort();
      const areas = [...new Set(all.map((r) => r.area).filter(Boolean))].sort();
      // قايمة المناديب = سجلات الموظفين (Field Force) مش حسابات الدخول
      const norm = (v) => String(v || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
      const emps = repsList();
      const empOf = (r) => (r.empId && emps.find((e) => e.id === r.empId)) || null;
      const counts = new Map(); let oldCount = 0; let noneCount = 0;
      all.forEach((r) => {
        if (!r.repKey) { noneCount += 1; return; }
        const e = empOf(r);
        if (e) counts.set(e.id, (counts.get(e.id) || 0) + 1); else oldCount += 1;
      });
      const repItems = emps.filter((e) => counts.get(e.id)).map((e) => ({
        v: "emp:" + e.id, label: e.name, sub: [e.code, `${counts.get(e.id)} doctor${counts.get(e.id) === 1 ? "" : "s"}`].filter(Boolean).join(" · ")
      }));
      if (oldCount) repItems.push({ v: "__old", label: "Not linked to an employee", sub: `${oldCount} doctor${oldCount === 1 ? "" : "s"}` });
      if (noneCount) repItems.push({ v: "__none", label: "Unassigned", sub: `${noneCount} doctor${noneCount === 1 ? "" : "s"}` });
      if (q.rep && !repItems.some((i) => i.v === q.rep)) q.rep = "";
      const repLabel = q.rep ? ((repItems.find((i) => i.v === q.rep) || {}).label || "") : "All reps";
      const matchRep = (r) => {
        if (!q.rep) return true;
        if (q.rep === "__none") return !r.repKey;
        if (q.rep === "__old") return !!r.repKey && !empOf(r);
        const id = q.rep.slice(4);
        const e = emps.find((x) => x.id === id);
        return !!(e && empOf(r) && empOf(r).id === e.id);
      };
      shown = all.filter((r) => (!q.type || r.type === q.type) && (!q.area || r.area === q.area) && matchRep(r));
      const cap = shown.slice(0, 400);
      host.innerHTML = pageHead("Doctors", "",
        `<button class="btn btn-navy" id="cu-imp"><i class="bi bi-file-earmark-arrow-down ms-1"></i> Import Excel</button>
         <button class="btn btn-soft" id="cu-exp"><i class="bi bi-file-earmark-arrow-up ms-1"></i> Export Excel</button>
         <button class="btn btn-soft" id="cu-tpl"><i class="bi bi-download ms-1"></i> Ready Excel template</button>
         <button class="btn btn-soft" id="cu-print"><i class="bi bi-printer ms-1"></i> Print / PDF</button>`)
        + `<div class="card-x">
            <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
              <input class="form-control ff-q" id="cu-q" type="search" placeholder="Search name, type, specialty, area, governorate, brick, address" style="max-width:430px" value="${esc(q.text)}">
              <select class="form-select" id="cu-type" style="max-width:190px"><option value="">All types</option>${types.map((t) => `<option ${q.type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
              <select class="form-select" id="cu-area" style="max-width:190px"><option value="">All areas</option>${areas.map((a) => `<option ${q.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>
              ${picker({ id: "cu-rep", cls: "cu-rep-pk", items: repItems, value: q.rep, allLabel: "All reps", placeholder: "Search rep name or code" })}
              <span class="text-secondary small ms-auto" id="cu-count"></span>
            </div>
            ${bulkBar()}
            <div class="table-responsive"><table class="table align-middle ff-tbl mb-0"><thead><tr>
              <th class="bulk-td"></th><th>Name</th><th>Type</th><th>Specialty</th><th>Area</th><th>Governorate</th><th>Brick</th><th>Address</th><th>Frequency</th><th>Assigned to</th><th></th>
            </tr></thead><tbody>${cap.length ? cap.map((r) => `<tr data-q="${esc(rowVals(r).join(" "))}">
              ${bulkCell(esc(r.id))}
              <td><b>${esc(r.name)}</b></td>
              <td>${r.type ? `<span class="ff-tag">${esc(r.type)}</span>` : '<span class="text-secondary">—</span>'}</td>
              <td>${(r.specialties && r.specialties.length ? r.specialties : (r.specialty ? [r.specialty] : [])).map((x) => `<span class="ff-tag">${esc(x)}</span>`).join(" ") || '<span class="text-secondary">—</span>'}</td>
              <td>${esc(r.area)}</td>
              <td>${esc(r.governorate || "—")}</td>
              <td>${esc(r.brick || "—")}</td>
              <td>${esc(r.address || "—")}</td>
              <td>${esc(r.frequency || "—")}</td>
              <td>${r.repName ? `${esc(r.repName)} <span class="ff-code">${esc(r.repCode)}</span>` : '<span class="text-secondary">Unassigned</span>'}</td>
              <td class="text-nowrap text-end"><button class="btn btn-soft btn-sm" data-edit="${esc(r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-soft btn-sm text-danger" data-del="${esc(r.id)}" title="Delete"><i class="bi bi-trash"></i></button></td>
            </tr>`).join("") : `<tr><td colspan="11"><div class="empty"><i class="bi bi-person-vcard"></i>No records yet.</div></td></tr>`}</tbody></table></div>
            ${shown.length > cap.length ? `<div class="text-secondary small mt-2">Showing first ${cap.length} of ${shown.length}. Use search or the filters to narrow the list.</div>` : ""}
          </div>`;

      const inp = $("#cu-q", host);
      const apply = () => {
        q.text = inp.value;
        const v = norm(q.text);
        let n = 0;
        host.querySelectorAll("tbody tr[data-q]").forEach((tr) => {
          const on = v === "" || norm(tr.getAttribute("data-q")).indexOf(v) >= 0;
          tr.style.display = on ? "" : "none";
          if (on) n += 1;
        });
        const c = $("#cu-count", host);
        if (c) c.textContent = `${n} record${n === 1 ? "" : "s"}`;
      };
      inp.oninput = apply;
      apply();
      $("#cu-type", host).onchange = (e) => { q.type = e.target.value; draw(); };
      $("#cu-area", host).onchange = (e) => { q.area = e.target.value; draw(); };
      bindPicker(host, "cu-rep", (v) => { q.rep = v || ""; draw(); });
      host.querySelectorAll("[data-edit]").forEach((b) => { b.onclick = () => form(draw, shown.find((r) => r.id === b.getAttribute("data-edit"))); });
      host.querySelectorAll("[data-del]").forEach((b) => {
        b.onclick = async () => {
          const r = shown.find((x) => x.id === b.getAttribute("data-del"));
          if (!r) return;
          if (!(await confirmBox(`Delete <b>${esc(r.name)}</b>${r.area ? ` <span class="text-secondary">(${esc(r.area)})</span>` : ""}?<br><span class="small">Only this record is removed. It cannot be deleted while visits or plans still use it.</span>`, "Delete", true))) return;
          try { await deleteDoctorOnly(r.id); toast("Deleted", "ok"); } catch (e) { const m = e.message || errText(e); if (/^Cannot/.test(m)) blockedMsg("Cannot delete", esc(m)); else toast(m, "err"); }
        };
      });
      $("#cu-imp", host).onclick = importModal;
      $("#cu-tpl", host).onclick = () => exportXlsx("Doctors-template.xlsx", [{ name: "Doctors", headers: COLS, rows: [
        ["Ahmed Ali", "Doctor", "IM", "Hurghada", "Red Sea", "Hurghada 1", "El Nasr St.", "2 per month"],
        ["Nour Pharmacy", "Pharmacy", "", "Hurghada", "Red Sea", "Hurghada 2", "Sheraton Rd.", "4 per month"]
      ] }]);
      const dataRows = () => {
        const v = norm(q.text);
        return shown.filter((r) => v === "" || norm(rowVals(r).join(" ")).indexOf(v) >= 0).map(exportVals);
      };
      $("#cu-exp", host).onclick = () => exportParts({ filename: `Doctors-${dayKeyOf()}.xlsx`, parts: [{ name: "Doctors", headers: COLS, rows: dataRows() }] });
      wireBulk(host, async (ids) => {
        const ok = await confirmBox(`Delete ${ids.length} selected record${ids.length === 1 ? "" : "s"}?<br><span class="small">Only records with no visits or plans are removed; the rest are skipped.</span>`, "Delete", true);
        if (!ok) { draw(); return; }
        toast("Deleting…", "inf", 3000);
        const r = await bulkDeleteDoctors(ids);
        const bits = [];
        if (r.why && r.why.visits) {
          const last = (r.skipped || []).filter((x) => x.why === "visits" && x.last).map((x) => x.last).sort().pop();
          bits.push(`${r.why.visits} with visits${last ? ` (latest ${last})` : ""}`);
        }
        if (r.why && r.why.plans) {
          const wk = (r.skipped || []).filter((x) => x.why === "plans" && x.week).map((x) => x.week).sort().pop();
          bits.push(`${r.why.plans} in weekly plans${wk ? ` (week of ${wk})` : ""}`);
        }
        if (r.why && r.why.other) bits.push(`${r.why.other} failed${r.firstErr ? ` (${errText(r.firstErr)})` : ""}`);
        let hint = "";
        if (r.why && r.why.visits) {
          const first = (r.skipped || []).filter((x) => x.why === "visits" && x.last).map((x) => x.last).sort()[0];
          if (first) hint = ` Open Visits and set From date to ${first} to see them.`;
        } else if (r.why && r.why.plans) {
          const wk = (r.skipped || []).filter((x) => x.why === "plans" && x.week).map((x) => x.week).sort()[0];
          if (wk) hint = ` Open Plans and set From date to ${wk} to see them.`;
        }
        toast(`Deleted ${r.done}${bits.length ? `, skipped ${r.skipped.length}: ${bits.join(", ")}` : ""}${hint}`, bits.length ? "inf" : "ok", bits.length ? 8000 : 1900);
        draw();
      });
      $("#cu-print", host).onclick = () => {
        const rows = dataRows();
        printReport({ title: "Doctors", sub: `${rows.length} record${rows.length === 1 ? "" : "s"}`, meta: [q.type || "All types", q.area || "All areas", repLabel], parts: [{ name: "Doctors", headers: COLS, rows }], brand: state.branding, page: "portrait", dir: "ltr", widths: [14, 7, 12, 10, 10, 7, 20, 8, 12] });
      };
    };
    draw();
    this._un = subscribe(draw);
  },
  destroy() { if (this._un) this._un(); }
};

function form(refresh, row) {
  const body = `<div class="ff-gap"></div>
    <div class="row g-3">
      <div class="col-md-6"><label class="form-label">Name *</label><input class="form-control" id="cu-name" value="${esc(row ? row.name : "")}"></div>
      <div class="col-md-6"><label class="form-label">Type</label><input class="form-control" id="cu-ftype" placeholder="Doctor, Pharmacy, Hospital" value="${esc(row ? row.type : "")}"></div>
      <div class="col-md-6"><label class="form-label">Specialty</label>${multiHtml(SPECS, "Pick specialties")}</div>
      <div class="col-md-6"><label class="form-label">Area *</label><input class="form-control" id="cu-area2" value="${esc(row ? row.area : "")}"></div>
      <div class="col-md-6"><label class="form-label">Governorate</label><input class="form-control" id="cu-gov" value="${esc(row ? row.governorate : "")}"></div>
      <div class="col-md-6"><label class="form-label">Brick</label><input class="form-control" id="cu-brick" value="${esc(row ? row.brick : "")}"></div>
      <div class="col-md-8"><label class="form-label">Address</label><input class="form-control" id="cu-addr" value="${esc(row ? row.address : "")}"></div>
      <div class="col-md-4"><label class="form-label">Frequency</label><input class="form-control" id="cu-freq" placeholder="e.g. 2 per month" value="${esc(row ? row.frequency : "")}"></div>
      <div class="col-md-6"><label class="form-label">Assigned to</label>${picker({ id: "cu-rep", allLabel: "Unassigned", placeholder: "Search employee name or code", items: repsList().map((e) => ({ v: "emp:" + e.id, label: e.name || "", sub: [e.code, e.area].filter(Boolean).join(" · ") })), value: row && row.empId ? "emp:" + row.empId : "" })}</div>
    </div>`;
  modal(row ? "Edit doctor" : "Add doctor", body, {
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="cu-save">Save</button>`,
    onMount: (w, api) => {
      wireFF(w);
      bindPicker(w, "cu-rep");
      if (row && (row.specialties || []).length) { const m = w.querySelector(".ff-multi"); if (m) m.dataset.values = JSON.stringify(row.specialties); }
      $("#cu-save", w).onclick = async () => {
        const b = $("#cu-save", w); b.disabled = true;
        const pickV = ($("#cu-rep", w) || {}).value || "";
        const empSel = pickV.startsWith("emp:") ? (repsList().find((e) => e.id === pickV.slice(4)) || null) : null;
        try {
          await saveCustomer({
            name: val(w, "#cu-name"), type: val(w, "#cu-ftype"), specialties: pickVals(w, ".ff-multi"),
            area: val(w, "#cu-area2"), governorate: val(w, "#cu-gov"), brick: val(w, "#cu-brick"),
            address: val(w, "#cu-addr"), frequency: val(w, "#cu-freq"),
            employeeId: empSel ? empSel.id : "",
            employeeName: empSel ? empSel.name : "",
            employeeCode: empSel ? empSel.code : "",
            repId: empSel ? (state.reps.get(empSel.accountId) ? empSel.accountId : "") : ""
          }, row ? row.id : null);
          api.close(); toast(row ? "Saved" : "Added", "ok"); refresh();
        } catch (e) { const m = e.message || errText(e); if (/^Cannot/.test(m)) { b.disabled = false; blockedMsg("Cannot save", esc(m)); } else { toast(m, "err"); b.disabled = false; } }
      };
    }
  });
}

/* ---------- استيراد Excel ---------- */
const HEAD = {
  name: ["name", "customer", "customer name", "اسم", "الاسم", "اسم العميل", "اسم الطبيب"],
  type: ["type", "النوع", "نوع"],
  specialty: ["specialty", "speciality", "التخصص", "تخصص"],
  area: ["area", "المنطقة", "منطقة"],
  governorate: ["governorate", "المحافظة", "محافظة"],
  brick: ["brick", "البرك", "البريك", "برك"],
  address: ["address", "العنوان", "عنوان"],
  frequency: ["frequency", "التكرار", "معدل التكرار", "الزيارات", "معدل الزيارة"]
};
function headerIndex(cells) {
  const idx = {};
  (cells || []).forEach((c, i) => {
    const v = norm(c).replace(/[.:*]/g, "").trim();
    for (const k in HEAD) { if (idx[k] == null && HEAD[k].some((h) => norm(h) === v)) idx[k] = i; }
  });
  return idx;
}
export function parseCustomerRows(rows, existingKeys = new Set()) {
  const hIdx = rows.findIndex((r) => Object.keys(headerIndex(r)).length >= 2);
  if (hIdx < 0) return { error: "No header row found. Download the ready template and fill it." };
  const idx = headerIndex(rows[hIdx]);
  if (idx.name == null || idx.area == null) return { error: "The file must have a Name column and an Area column." };
  const items = [], seen = new Set();
  for (let i = hIdx + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (!r.length || r.every((c) => String(c == null ? "" : c).trim() === "")) continue;
    const g = (k) => (idx[k] == null ? "" : String(r[idx[k]] == null ? "" : r[idx[k]]).trim());
    const it = { line: i + 1, name: stripDr(g("name")), area: g("area"), type: g("type"), specialty: g("specialty"),
      governorate: g("governorate"), brick: g("brick"), address: g("address"), frequency: g("frequency"), id: "", state: "ok", reason: "" };
    if (!it.name || !it.area) { it.state = "incomplete"; it.reason = "Name and Area are required"; }
    else {
      it.id = doctorId(it.name, it.area);
      if (seen.has(it.id)) { it.state = "dupfile"; it.reason = "repeated row in the file"; }
      else if (existingKeys.has(it.id)) { it.state = "dupdb"; it.reason = "already exists, not changed"; }
      seen.add(it.id);
    }
    items.push(it);
  }
  return { items };
}
const ST = { ok: ["Ready", "success"], incomplete: ["Missing data", "danger"], dupfile: ["Repeated in file", "secondary"], dupdb: ["Already exists", "secondary"] };

function importModal() {
  let parsed = null;
  startFF();
  const empItems = () => (ff.employees || []).map((e) => ({ v: e.id, label: e.name || "", sub: [e.code, e.area].filter(Boolean).join(" · ") }));
  const emps = empItems();
  modal("Import from Excel", `<input type="file" id="cu-file" class="form-control mb-3" accept=".xlsx,.xls,.csv"><div class="mb-3"><label class="form-label">Assign to employee</label>${picker({ id: "cu-emp", allLabel: "No employee", placeholder: "Search employee name or code", items: emps })}</div><div id="cu-prev"></div>`,
    { size: "modal-xl", footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="cu-ok" disabled>Save</button>`,
      onMount: (w, api) => {
        bindPicker(w, "cu-emp");
        // نجهّز مكتبة الإكسل من أول ما النافذة تفتح، مش وقت اختيار الملف
        ensureXlsx().catch(() => {});
        // لو قائمة الموظفين لسه بتوصل من السيرفر: نعيد بناء القائمة أول ما توصل
        if (!ffReady("employees")) {
          const off = onFF(() => {
            if (!ffReady("employees")) return;
            off();
            const box = w.querySelector('[data-pk="cu-emp"]');
            if (!box) return;
            const list = box.querySelector(".pk-list");
            if (!list) return;
            const allLabel = "No employee";
            list.innerHTML = `<button type="button" class="pk-i" data-v=""><span class="pk-t"><span class="pk-nm">${esc(allLabel)}</span></span></button>` +
              empItems().map((x) => `<button type="button" class="pk-i" data-v="${esc(x.v)}"><span class="kd-av kd-av-rep" data-nt>${esc(ini(x.label))}</span><span class="pk-t"><span class="pk-nm">${esc(x.label)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span></button>`).join("");
            bindPicker(w, "cu-emp");
          });
        }
        $("#cu-file", w).onchange = async (e) => {
          const file = e.target.files[0]; if (!file) return;
          $("#cu-prev", w).innerHTML = `<div class="alert alert-secondary py-2">${window.XLSX ? "Reading the file…" : "Opening the Excel reader…"}</div>`;
          if (!(await ensureXlsx())) { $("#cu-prev", w).innerHTML = `<div class="alert alert-danger">Could not load the Excel reader. The file vendor/xlsx.full.min.js is missing from the app folder.</div>`; return; }
          $("#cu-prev", w).innerHTML = `<div class="alert alert-secondary py-2">Reading the file…</div>`;
          try {
            const wb = /\.csv$/i.test(file.name) ? XLSX.read(await file.text(), { type: "string" }) : XLSX.read(await file.arrayBuffer(), { type: "array" });
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: false });
            parsed = parseCustomerRows(rows, new Set([...state.doctors.values()].map((d) => d.key || d.id)));
          } catch (x) { $("#cu-prev", w).innerHTML = `<div class="alert alert-danger">Could not read the file.</div>`; $("#cu-ok", w).disabled = true; return; }
          if (parsed.error) { $("#cu-prev", w).innerHTML = `<div class="alert alert-danger">${esc(parsed.error)}</div>`; $("#cu-ok", w).disabled = true; return; }
          const c = (s) => parsed.items.filter((i) => i.state === s).length;
          const rowHtml = (i) => `<tr><td>${i.line}</td><td>${esc(i.name)}</td><td>${esc(i.type)}</td><td>${esc(i.specialty)}</td><td>${esc(i.area)}</td><td>${esc(i.governorate)}</td><td>${esc(i.brick)}</td><td>${esc(i.address)}</td><td>${esc(i.frequency)}</td><td><span class="badge-soft b-${ST[i.state][1]}">${ST[i.state][0]}${i.reason ? " - " + i.reason : ""}</span></td></tr>`;
          const shown = parsed.items.slice(0, 300);
          $("#cu-prev", w).innerHTML = `<div class="d-flex flex-wrap gap-2 mb-2">
              <span class="badge-soft b-success">Ready ${c("ok")}</span>
              <span class="badge-soft b-danger">Missing data ${c("incomplete")}</span>
              <span class="badge-soft b-secondary">Already exists ${c("dupdb")}</span>
              <span class="badge-soft b-secondary">Repeated ${c("dupfile")}</span></div>
            <div class="tbl-wrap" style="max-height:340px"><table class="dt"><thead><tr><th>Line</th><th>Name</th><th>Type</th><th>Specialty</th><th>Area</th><th>Governorate</th><th>Brick</th><th>Address</th><th>Frequency</th><th>Status</th></tr></thead><tbody id="cu-rows">
            ${shown.slice(0, 40).map(rowHtml).join("")}</tbody></table></div>
            <div id="cu-more" class="small text-secondary"></div>
            ${parsed.items.length > 300 ? `<small class="text-secondary">Preview shows the first 300 rows of ${parsed.items.length}</small>` : ""}
            ${c("dupdb") ? `<div class="alert alert-warning py-2 mt-3 mb-0 small">Rows that already exist are skipped and left exactly as they are. Nothing is overwritten.</div>` : ""}`;
          // باقي الصفوف تتضاف على دفعات، والنافذة بتفضل مستجيبة
          let at = 40;
          const more = () => {
            if (!document.body.contains(w)) return;
            const tb = $("#cu-rows", w), note = $("#cu-more", w);
            if (!tb) return;
            if (at >= shown.length) { if (note) note.textContent = ""; return; }
            const next = shown.slice(at, at + 60);
            tb.insertAdjacentHTML("beforeend", next.map(rowHtml).join(""));
            at += 60;
            if (note) note.textContent = at < shown.length ? `Showing ${Math.min(at, shown.length)} of ${shown.length} rows…` : "";
            setTimeout(more, 0);
          };
          if (shown.length > 40) setTimeout(more, 0);
          const ok = c("ok");
          $("#cu-ok", w).disabled = !ok;
          $("#cu-ok", w).textContent = `Save ${ok} record${ok === 1 ? "" : "s"}`;
        };
        $("#cu-ok", w).onclick = async () => {
          const b = $("#cu-ok", w); b.disabled = true;
          try {
            const empId = $("#cu-emp", w).value;
            const emp = empId ? (ff.employees || []).find((x) => x.id === empId) : null;
            const n = await importCustomers(parsed.items, "", (d, t) => { b.textContent = `Saving ${d}/${t}`; }, emp ? { id: emp.id, name: emp.name || "", code: emp.code || "" } : null);
            api.close(); toast(`Imported ${n} record${n === 1 ? "" : "s"}`, "ok");
          } catch (e) { toast(errText(e), "err"); b.disabled = false; }
        };
      } });
}
