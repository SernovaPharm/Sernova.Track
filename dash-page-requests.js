// Planning — Leaves و Time Off Territory.
// التخزين: مجموعة settings الموجودة والمسموحة في القواعد المنشورة (المدير العام يقرأ ويكتب).
// كل طلب مستند مستقل بحقل kind = "leave" أو "timeoff"، فمفيش مجموعة جديدة ومفيش نشر قواعد.
import { db } from "./shared-firebase-config.js";
import { collection, doc, getDocs, query, where, setDoc, updateDoc, deleteDoc, serverTimestamp } from "./shared-fb.js";
import { ff, onFF, ffReady } from "./shared-ff.js";
import { $, $$, toast, modal, confirmBox, skeleton, empty, dataTable } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { state } from "./dash-data.js";
import { managerRequestRows, LEAVE_TYPES, TIME_TYPES } from "./shared-work-requests.js";

const COL = "settings";
const ALLOWANCE = 21; // رصيد الإجازة السنوية في السنة
const MAX_FILES = 3;
const MAX_FILE = 350 * 1024;

const S = (v) => (v == null ? "" : String(v));
const nc = (v) => S(v).trim().toUpperCase();
const st = (r) => (r.status === "approved" ? { t: "Approved", c: "b-success" } : r.status === "rejected" ? { t: "Rejected", c: "b-danger" } : { t: "Pending", c: "b-gold" });
const dayKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDay = (k) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(S(k))) return "—"; const d = new Date(k + "T00:00:00"); return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
const daysBetween = (a, b) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(S(a))) return 0;
  const x = new Date(a + "T00:00:00"), y = new Date((/^\d{4}-\d{2}-\d{2}$/.test(S(b)) ? b : a) + "T00:00:00");
  const n = Math.round((y - x) / 86400000) + 1;
  return n > 0 ? n : 0;
};
const yearOf = (k) => Number(S(k).slice(0, 4)) || new Date().getFullYear();

// كل الطلبات من نفس النوع (leave / timeoff)
async function loadAll(kind) {
  return (await managerRequestRows(kind, COL)).sort((a, b) => {
    const ta = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : new Date(a.createdAt || 0).getTime();
    const tb = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : new Date(b.createdAt || 0).getTime();
    return tb - ta;
  });
}

// رصيد الإجازة السنوية: المسموح − المعتمد في نفس السنة
const usedAnnual = (rows, code, year) => rows.filter((r) => r.kind === "leave" && r.status === "approved" && S(r.type) === "Annual" && nc(r.code) === nc(code) && yearOf(r.from) === year).reduce((n, r) => n + daysBetween(r.from, r.to), 0);
const balanceOf = (rows, row) => {
  if (row.kind !== "leave" || S(row.type) !== "Annual") return null;
  const y = yearOf(row.from);
  return ALLOWANCE - usedAnnual(rows.filter((r) => (r.rowKey || r.id) !== (row.rowKey || row.id)), row.code, y);
};

const empOptions = (sel) => (ff.employees || []).map((e) => `<option value="${esc(e.id)}" ${e.id === sel ? "selected" : ""}>${esc(e.name)} — ${esc(e.code || "")}</option>`).join("");

function filesHtml() {
  return `<input class="form-control" type="file" id="rq-files" multiple accept="image/jpeg,image/png,image/webp,application/pdf">
    <div class="ff-hint">Up to ${MAX_FILES} files, ${Math.round(MAX_FILE / 1024)} KB each. They are stored inside the request.</div>
    <div id="rq-file-list" class="rq-files"></div>`;
}

function readFiles(input) {
  return new Promise((resolve) => {
    const files = [...(input.files || [])].slice(0, MAX_FILES);
    const out = [];
    let i = 0;
    const next = () => {
      if (i >= files.length) return resolve(out);
      const f = files[i++];
      if (f.size > MAX_FILE) { out.push({ name: f.name, size: f.size, error: "too big" }); return next(); }
      const rd = new FileReader();
      rd.onload = () => { out.push({ name: f.name, type: f.type, size: f.size, data: String(rd.result) }); next(); };
      rd.onerror = () => { out.push({ name: f.name, size: f.size, error: "unreadable" }); next(); };
      rd.readAsDataURL(f);
    };
    next();
  });
}

async function decide(rows, row, status) {
  const ok = await confirmBox(`${status === "approved" ? "Approve" : "Reject"} ${esc(row.employeeName)}'s ${esc(row.type)} request?`, status === "approved" ? "Approve" : "Reject", status !== "approved");
  if (!ok) return false;
  await updateDoc(doc(db, row.source || COL, row.id), { status, decidedAt: serverTimestamp(), decidedBy: state.uid || "", decidedByName: state.me?.email || "" });
  toast(status === "approved" ? "Request approved" : "Request rejected", status === "approved" ? "ok" : "err");
  return true;
}

function requestDetails(r) {
  modal(esc(r.type), `<dl class="row">
    <dt class="col-4">Employee</dt><dd class="col-8">${esc(r.employeeName)}</dd>
    <dt class="col-4">From</dt><dd class="col-8">${esc(fmtDay(r.from))} ${esc(r.startShift || r.startTime || "")}</dd>
    <dt class="col-4">To</dt><dd class="col-8">${esc(fmtDay(r.to || r.from))} ${esc(r.endShift || r.endTime || "")}</dd>
    <dt class="col-4">Description</dt><dd class="col-8 text-break">${esc(r.description || "—")}</dd></dl>`, { footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>' });
}
function attachmentsModal(row) {
  const list = Array.isArray(row.attachments) ? row.attachments : [];
  modal("Attachments", list.length
    ? `<div class="rq-atts">${list.map((f, i) => `<a class="rq-att" href="${esc(f.data || "#")}" download="${esc(f.name)}" target="_blank" rel="noopener"><i class="bi bi-paperclip"></i><span>${esc(f.name)}</span><small>${Math.round((f.size || 0) / 1024)} KB</small></a>`).join("")}</div>`
    : `<div class="text-secondary small">No attachments on this request.</div>`, { footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Close</button>` });
}

// إعادة الرسم لما سجلات Field Force توصل أو تتغيّر
const LIVE = new Set();
onFF(() => LIVE.forEach((f) => { try { f(); } catch (e) {} }));

/* =============== صفحة واحدة للاتنين (Leaves / Time off) =============== */
function makePage(kind) {
  const isLeave = kind === "leave";
  const title = isLeave ? "Leaves" : "Time Off Territory";
  const types = isLeave ? LEAVE_TYPES : TIME_TYPES;
  let rows = [];
  let loaded = false;
  let err = null;
  let host = null;

  const reload = async () => { try { rows = await loadAll(kind); err = null; } catch (e) { err = e; } loaded = true; draw(); };

  function kpis() {
    const pend = rows.filter((r) => r.status !== "approved" && r.status !== "rejected").length;
    const app = rows.filter((r) => r.status === "approved").length;
    const rej = rows.filter((r) => r.status === "rejected").length;
    const today = dayKeyOf(new Date());
    const onToday = rows.filter((r) => r.status === "approved" && S(r.from) <= today && S(r.to || r.from) >= today).length;
    return `<div class="row g-3 mb-3">
      <div class="col-6 col-lg-3"><div class="kpi gd"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div><b>${pend}</b><span>Pending approval</span></div></div></div>
      <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-check2-circle"></i></div><div><b>${app}</b><span>Approved</span></div></div></div>
      <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-x-circle"></i></div><div><b>${rej}</b><span>Rejected</span></div></div></div>
      <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-calendar-check"></i></div><div><b>${onToday}</b><span>${isLeave ? "On leave today" : "Out of territory today"}</span></div></div></div>
    </div>`;
  }

  function formModal(row) {
    const body = `
      <div class="form-sec">Employee</div>
      <div class="row g-2 mb-2">
        <div class="col-12"><label class="form-label small">Employee *</label><select class="form-select" id="rq-emp">${empOptions("")}</select></div>
      </div>
      <div class="form-sec">Request</div>
      <div class="row g-2">
        <div class="col-12 col-md-6"><label class="form-label small">Type *</label><select class="form-select" id="rq-type">${types.map((t) => `<option>${esc(t)}</option>`).join("")}</select></div>
        ${isLeave ? `
          <div class="col-6 col-md-3"><label class="form-label small">Start date *</label><input class="form-control" type="date" id="rq-from"></div>
          <div class="col-6 col-md-3"><label class="form-label small">End date *</label><input class="form-control" type="date" id="rq-to"></div>
          <div class="col-6 col-md-3"><label class="form-label small">Start shift *</label><select class="form-select" id="rq-sshift"><option>AM</option><option>PM</option></select></div>
          <div class="col-6 col-md-3"><label class="form-label small">End shift *</label><select class="form-select" id="rq-eshift"><option>AM</option><option selected>PM</option></select></div>` : `
          <div class="col-6 col-md-3"><label class="form-label small">Date *</label><input class="form-control" type="date" id="rq-from"></div>
          <div class="col-6 col-md-3"><label class="form-label small">Start time</label><input class="form-control" type="time" id="rq-stime"></div>
          <div class="col-6 col-md-3"><label class="form-label small">End time</label><input class="form-control" type="time" id="rq-etime"></div>`}
        <div class="col-12"><label class="form-label small">Description</label><textarea class="form-control" id="rq-desc" rows="2" maxlength="600"></textarea></div>
        <div class="col-12"><label class="form-label small">Attachments</label>${filesHtml()}</div>
        <div class="col-12"><div class="rq-bal" id="rq-bal"></div></div>
      </div>`;
    modal(`${row ? "Edit" : "Add"} ${isLeave ? "leave" : "time off"} request`, body, {
      size: "modal-lg",
      footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-3" id="rq-save">Submit</button>`,
      onMount: (w, api) => {
        if (row) {
          const set = (sel, v) => { const el = $(sel, w); if (el && v != null) el.value = v; };
          set("#rq-emp", row.employeeId || "");
          set("#rq-type", row.type || types[0]);
          set("#rq-from", row.from || "");
          set("#rq-to", row.to || row.from || "");
          set("#rq-sshift", row.startShift || "AM");
          set("#rq-eshift", row.endShift || "PM");
          set("#rq-stime", row.startTime || "");
          set("#rq-etime", row.endTime || "");
          set("#rq-desc", row.description || "");
        }
        const paintBal = () => {
          const e = (ff.employees || []).find((x) => x.id === $("#rq-emp", w).value);
          const type = $("#rq-type", w).value;
          const from = $("#rq-from", w).value, to = $("#rq-to", w)?.value || from;
          const box = $("#rq-bal", w);
          if (!e) { box.innerHTML = ""; return; }
          if (!isLeave) { box.innerHTML = `<span class="hint">Date: ${esc(fmtDay(from))}${$("#rq-stime", w)?.value ? ` · ${esc($("#rq-stime", w).value)} – ${esc($("#rq-etime", w).value || "—")}` : ""}</span>`; return; }
          const n = daysBetween(from, to);
          const bal = type === "Annual" ? ALLOWANCE - usedAnnual(rows, e.code, yearOf(from)) : null;
          box.innerHTML = `<span class="hint">${n ? `${n} day${n === 1 ? "" : "s"}` : "Pick the dates"}${bal != null ? ` · annual balance before this request: <b>${bal}</b> day${bal === 1 ? "" : "s"}` : ""}</span>`;
        };
        if (!row && $("#rq-from", w)) $("#rq-from", w).value = dayKeyOf(new Date());
        ["#rq-emp", "#rq-type", "#rq-from", "#rq-to", "#rq-stime", "#rq-etime"].forEach((s) => { const el = $(s, w); if (el) el.addEventListener("input", paintBal); });
        paintBal();
        $("#rq-save", w).onclick = async () => {
          const emp = (ff.employees || []).find((x) => x.id === $("#rq-emp", w).value);
          const type = $("#rq-type", w).value;
          const from = $("#rq-from", w).value;
          const to = isLeave ? ($("#rq-to", w).value || from) : from;
          const desc = ($("#rq-desc", w).value || "").trim();
          if (!emp) return toast("Pick an employee", "err");
          if (!from) return toast("Pick the date", "err");
          if (isLeave && to < from) return toast("End date is before the start date", "err");
          const btn = $("#rq-save", w); btn.disabled = true;
          try {
            const files = await readFiles($("#rq-files", w));
            const atts = files.filter((f) => f.data);
            const bad = files.filter((f) => f.error);
            const rec = {
              kind, type,
              employeeId: emp.id, employeeName: emp.name, code: nc(emp.code),
              managerName: emp.manager || "", team: emp.team || "",
              from, to,
              days: isLeave ? daysBetween(from, to) : 1,
              startShift: isLeave ? $("#rq-sshift", w).value : "",
              endShift: isLeave ? $("#rq-eshift", w).value : "",
              startTime: isLeave ? "" : ($("#rq-stime", w)?.value || ""),
              endTime: isLeave ? "" : ($("#rq-etime", w)?.value || ""),
              description: desc,
              attachments: atts,
              status: "pending",
              createdAt: serverTimestamp(), createdBy: state.uid || "",
            };
            if (row) {
              const { status, createdAt, createdBy, ...rest } = rec;
              await updateDoc(doc(db, row.source || COL, row.id), { ...rest, updatedAt: serverTimestamp(), updatedBy: state.uid || "" });
            } else {
              await setDoc(doc(collection(db, COL)), rec);
            }
            api.close();
            toast(bad.length ? `Request saved. ${bad.length} file(s) were too big and were skipped.` : (row ? "Request updated" : "Request submitted"), "ok");
            reload();
          } catch (e) { btn.disabled = false; toast(e.message || String(e), "err"); }
        };
      },
    });
  }

  function draw() {
    if (!host || !host.isConnected) return;
    if (!ffReady("employees")) { host.innerHTML = skeleton(4); return; }
    host.innerHTML = `
      ${err ? `<div class="alert alert-warning py-2 small">The requests did not load. Check the connection and try again.</div>` : ""}
      ${kpis()}
      <div class="card-x">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <h6 class="mb-0">${isLeave ? "Leave requests" : "Time off territory requests"}</h6>
          <div class="d-flex gap-2 align-items-center">
            <input class="form-control form-control-sm" id="rq-search" placeholder="Search employee or code" style="max-width:220px">

          </div>
        </div>
        <div id="rq-tbl"></div>
      </div>`;

    let q = "";
    const paint = () => {
      const list = rows.filter((r) => !q || `${r.employeeName} ${r.code}`.toLowerCase().includes(q));
      if (!loaded) { $("#rq-tbl", host).innerHTML = skeleton(2); return; }
      if (!list.length) { $("#rq-tbl", host).innerHTML = empty("bi-inbox", "No requests submitted yet."); return; }
      dataTable($("#rq-tbl", host), [
        { t: "Employee", render: (r) => `<b>${esc(r.employeeName || "—")}</b>`, val: (r) => S(r.employeeName) },
        { t: "Code", render: (r) => esc(r.code || "—"), val: (r) => S(r.code) },
        { t: "Type", render: (r) => esc(r.type || "—"), val: (r) => S(r.type) },
        { t: "From", render: (r) => `${esc(fmtDay(r.from))}${r.startShift ? ` ${esc(r.startShift)}` : r.startTime ? ` ${esc(r.startTime)}` : ""}`, val: (r) => S(r.from) },
        { t: "To", render: (r) => `${esc(fmtDay(r.to || r.from))}${r.endShift ? ` ${esc(r.endShift)}` : r.endTime ? ` ${esc(r.endTime)}` : ""}`, val: (r) => S(r.to || r.from) },
        { t: "Balance", render: (r) => { const b = balanceOf(rows, r); return b == null ? (isLeave ? "—" : "—") : `<b>${b}</b> <span class="hint">days</span>`; }, val: (r) => { const b = balanceOf(rows, r); return b == null ? -1 : b; } },
        { t: "Status", render: (r) => { const s2 = st(r); return `<span class="badge-soft ${s2.c}">${s2.t}</span>`; }, val: (r) => S(r.status) },
        { t: "", cls: "text-end", render: (r) => {
          const atts = Array.isArray(r.attachments) && r.attachments.length ? `<button class="btn btn-soft btn-sm" data-att="${esc(r.rowKey || r.id)}" title="Attachments"><i class="bi bi-paperclip"></i> ${r.attachments.length}</button>` : "";
          const act = r.status === "pending" || !r.status
            ? `<button class="btn btn-gold btn-sm" data-ok="${esc(r.rowKey || r.id)}"><i class="bi bi-check2"></i> Approve</button><button class="btn btn-soft btn-sm rq-rej" data-no="${esc(r.rowKey || r.id)}"><i class="bi bi-x"></i> Reject</button>`
            : `<span class="hint">Decided</span>`;
          const admin = state.me?.role !== "supervisor";
          const tools = `${admin && r.source === COL ? `<button class="btn btn-soft btn-sm" data-edit="${esc(r.rowKey || r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>` : ""}${admin ? `<button class="btn btn-soft btn-sm rq-rej" data-del="${esc(r.rowKey || r.id)}" title="Delete"><i class="bi bi-trash"></i></button>` : ""}`;
          return `<div class="rq-act">${atts}${act}${tools}</div>`;
        } },
      ], list, { pageSize: 50, onRow: requestDetails });

      $("#rq-tbl", host).onclick = async event => {
        const b = event.target.closest("[data-ok],[data-no],[data-att]"); if (!b || b.disabled) return;
        const row = rows.find(r => r.rowKey === (b.dataset.ok || b.dataset.no || b.dataset.att)); if (!row) return;
        if (b.dataset.att) return attachmentsModal(row);
        b.disabled = true;
        try { if (await decide(rows, row, b.dataset.ok ? "approved" : "rejected")) reload(); }
        catch (e) { toast(e.message || String(e), "err"); } finally { b.disabled = false; }
      };
      $$("[data-edit]", host).forEach((b) => { b.onclick = () => formModal(rows.find((r) => (r.rowKey || r.id) === b.dataset.edit)); });
      $$("[data-del]", host).forEach((b) => {
        b.onclick = async () => {
          const r = rows.find((x) => (x.rowKey || x.id) === b.dataset.del);
          if (!(await confirmBox(`Delete ${esc(r.employeeName)}'s ${esc(r.type)} request? This cannot be undone.`, "Delete", true))) return;
          try { await deleteDoc(doc(db, r.source || COL, r.id)); toast("Deleted", "ok"); reload(); }
          catch (e) { toast(e.message || String(e), "err"); }
        };
      });
    };
    const s2 = $("#rq-search", host);
    if (s2) s2.oninput = () => { q = s2.value.trim().toLowerCase(); paint(); };
    paint();
  }

  return {
    title,
    render(h) {
      host = h;
      LIVE.add(draw);
      if (!$("#rq-tbl", host)) { draw(); reload(); }
    },
    destroy() { host = null; LIVE.delete(draw); },
  };
}

export const leavesPage = makePage("leave");
export const timeOffPage = makePage("timeoff");
