import { riskForVisit, fakeAppOf, fakeProviderOf, riskWhy } from "./shared-risk.js";
import { printReport, exportParts } from "./shared-reportkit.js";
import { mapLegend, setupMapStyle, setTrackingViewport } from "./shared-map-style.js";
import { openMapVisitDetails } from "./dash-map-visit-details.js";
import { drawTracking, visitSequence } from "./shared-visit-tracking.js";
import { managerOptions, managerValue, managerOfVisit } from "./shared-manager-roster.js";
// باقي أقسام النظام: Visits (log + movement)، Expenses (expenses + car)، Marketing (customer request + events).
// التخزين: مجموعة settings الموجودة والمسموحة في القواعد المنشورة، بkind مختلف لكل نوع — مفيش مجموعات جديدة.
import { db } from "./shared-firebase-config.js";
import { collection, doc, getDocs, query, where, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp } from "./shared-fb.js";
import { state, visitsRange, areaAllowed, can, deleteVisit, notifyRep } from "./dash-data.js";
import { ff, onFF, ffReady } from "./shared-ff.js";
import { doctorPickerHtml, mountDoctorPicker } from "./shared-doctor-picker.js";
import { managerRequestRows, carPoints, pointOf } from "./shared-work-requests.js";
import { openPointPicker, pointText } from "./shared-point-picker.js";
import { visitDetail } from "./dash-visitdetail.js";
import { ensureLeaflet } from "./shared-libs.js";
import { $, $$, toast, modal, confirmBox, skeleton, empty, dataTable, picker, bindPicker } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, toDate, haversine, weekStartOf, addDays, mapsLink, normText, stripDr } from "./shared-utils.js";

const COL = "settings";
const S = (v) => (v == null ? "" : String(v));
const nc = (v) => S(v).trim().toUpperCase();
const num = (v) => { const n = Number(String(v).replace(/,/g, "")); return isFinite(n) ? n : 0; };
const money = (n) => (n || n === 0 ? `${num(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} EGP` : "—");
const MAX_FILES = 3;
const MAX_FILE = 350 * 1024;
const dayKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayKey = () => dayKeyOf(new Date());
const accessibleVisit = v => areaAllowed(v.area);
// الحذف والتعديل للمدير العام (admin) بس — المشرف له الاعتماد والرفض فقط
const isAdmin = () => state.me?.role !== "supervisor";
const fmtDay = (k) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(S(k))) return "—"; return new Date(k + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
const stamp = (v) => { const t = v && v.toDate ? v.toDate() : new Date(v || 0); return t.getTime() || 0; };
const KIND_EN = { planned: "Planned", late: "Late", unplanned: "Unplanned" };
const LOC_EN = { mismatch: ["Outside", "b-danger"], reference: ["Reference point", "b-gold"], pending: ["Waiting to sync", "b-secondary"], missing: ["No location", "b-secondary"] };

/* ================= تخزين موحّد على settings ================= */
async function loadKind(kind) {
  return (await managerRequestRows(kind, COL)).sort((a, b) => stamp(b.createdAt) - stamp(a.createdAt));
}
const saveReq = async (rec) => setDoc(doc(collection(db, COL)), { ...rec, status: rec.status || "pending", createdAt: serverTimestamp(), createdBy: state.uid || "" });
async function decide(row, status) {
  const ok = await confirmBox(`${status === "approved" ? "Approve" : "Reject"} this ${row.kind === "carexpense" ? "car expense" : "expense"} for ${esc(row.employeeName)}?`, status === "approved" ? "Approve" : "Reject", status !== "approved");
  if (!ok) return false;
  await updateDoc(doc(db, row.source || COL, row.id), { status, decidedAt: serverTimestamp(), decidedBy: state.uid || "" });
  if (row.repId) {
    const what = row.kind === "carexpense" ? "car expense" : row.kind === "expense" ? "expense" : row.kind === "leave" ? "leave request" : row.kind === "timeoff" ? "time off request" : "request";
    await notifyRep(row.repId, `The manager ${status === "approved" ? "approved" : "rejected"} your ${what}${row.type ? ` (${row.type})` : ""}${row.date ? ` for ${row.date}` : row.from ? ` from ${row.from}` : ""}.`, "note", { requestId: row.id }).catch(() => {});
  }
  toast(status === "approved" ? "Approved" : "Rejected", status === "approved" ? "ok" : "err");
  return true;
}
const statusBadge = (r) => {
  const s = r.status === "approved" ? ["Approved", "b-success"] : r.status === "rejected" ? ["Rejected", "b-danger"] : ["Pending", "b-gold"];
  return `<span class="badge-soft ${s[1]}">${s[0]}</span>`;
};

/* ================= ملفات ================= */
const filesHtml = (label = "Attachments") => `<label class="form-label small">${label}</label>
  <input class="form-control" type="file" id="rq-files" multiple accept="image/jpeg,image/png,image/webp,application/pdf">
  <div class="ff-hint">Up to ${MAX_FILES} files, ${Math.round(MAX_FILE / 1024)} KB each.</div>`;
function readFiles(input) {
  return new Promise((resolve) => {
    const files = [...(input?.files || [])].slice(0, MAX_FILES);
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
function attsBtn(r) {
  const n = Array.isArray(r.attachments) ? r.attachments.length : 0;
  return n ? `<button class="btn btn-soft btn-sm" data-att="${esc(r.rowKey || r.id)}" title="Attachments"><i class="bi bi-paperclip"></i> ${n}</button>` : "";
}
function requestDetails(r) {
  const fields = [
    ["Date", fmtDay(r.date)], ["Type", r.type], ["Description", r.description],
    ...(r.kind === "carexpense" ? [["From", r.from], ["To", r.to], ["Distance (km)", r.km], ["Total Cost", money(r.amount)]] : []),
    ...(r.kind === "expense" ? [["Amount", money(r.amount)]] : []),
    ...(r.kind === "crequest" ? [["Customer Name", r.customerName], ["Mobile", r.mobile], ["Target Date", fmtDay(r.targetDate)], ["Budgetary Cost", money(r.amount)]] : []),
    ...(r.kind === "event" ? [["Title", r.title], ["Event Date", fmtDay(r.eventDate || r.date)], ["Event Time", r.timeFrom], ["Venue", r.venue], ["Invitees", r.invitees?.join(", ")], ["Cost per Doctor", money(r.costPerDoctor)], ["Total Cost", money(r.amount)]] : []),
  ];
  modal(esc(r.employeeName || "Employee"), `<dl class="row">${fields.filter(([, v]) => v != null && v !== "").map(([k, v]) => `<dt class="col-5">${k}</dt><dd class="col-7 text-break">${esc(v)}</dd>`).join("")}</dl>${r.attachments?.length ? `<div class="rq-atts">${r.attachments.filter(f => /^data:[^,]*;base64,/.test(f.data || "")).map(f => `<a class="rq-att" href="${esc(f.data)}" download="${esc(f.name)}"><i class="bi bi-paperclip"></i>${esc(f.name)}</a>`).join("")}</div>` : ""}`, { footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>' });
}
function attsModal(rows, id) {
  const row = rows.find((r) => (r.rowKey || r.id) === id); const list = Array.isArray(row?.attachments) ? row.attachments : [];
  modal("Attachments", `<div class="rq-atts">${list.map((f) => `<a class="rq-att" href="${esc(f.data || "#")}" download="${esc(f.name)}" target="_blank" rel="noopener"><i class="bi bi-paperclip"></i><span>${esc(f.name)}</span><small>${Math.round((f.size || 0) / 1024)} KB</small></a>`).join("")}</div>`,
    { footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Close</button>` });
}

/* ================= قوائم مشتركة ================= */
const empSelect = (id = "rq-emp", sel = "") => `<select class="form-select" id="${id}"><option value="">Pick an employee…</option>${(ff.employees || []).map((e) => `<option value="${esc(e.id)}" ${e.id === sel ? "selected" : ""}>${esc(e.name)} — ${esc(e.code || "")}</option>`).join("")}</select>`;
const empOf = (id) => (ff.employees || []).find((e) => e.id === id) || null;
const empBlock = (sel = "") => `<div class="form-sec">Employee</div><div class="row g-2 mb-2"><div class="col-12">${empSelect("rq-emp", sel)}</div></div>`;

// Movement Log and this map both use visits as the GPS source; do not duplicate points.
const gpsPoint = (v) => Number.isFinite(v.lat) && Number.isFinite(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180;
const visitTime = (v) => toDate(v.deviceTime) || toDate(v.serverTime);
const chronological = (a, b) => (visitTime(a)?.getTime() ?? Infinity) - (visitTime(b)?.getTime() ?? Infinity) || S(a.id).localeCompare(S(b.id));
const trackingPeople = (rows) => {
  const byId = new Map([...state.reps].map(([id, r]) => [id, { id, name: r.name, code: r.code }]));
  for (const v of rows) if (v.repId && !byId.has(v.repId)) byId.set(v.repId, { id: v.repId, name: v.repName, code: v.repCode });
  return [...byId.values()].sort((a, b) => S(a.name).localeCompare(S(b.name)) || a.id.localeCompare(b.id));
};

/* ======================================================================
   1) Visits Log
   ====================================================================== */
export const visitsLogPage = (() => {
  let host = null, rows = [], from = weekStartOf(), to = addDays(weekStartOf(), 6), rep = "", managerFilter = "", q = "", loaded = false, tableError = false;
  let area = "", locFilter = "", riskFilter = "", typeFilter = "", quick = "week";
  let map = null, mapDay = todayKey(), mapRep = "", mapGeneration = 0, tableGeneration = 0;
  let cachedMapDay = "", cachedMapRows = [], lastMapKey = "";
  async function load() {
    const generation = ++tableGeneration;
    loaded = false; tableError = false; draw();
    try {
      const data = quick === "all" ? await visitsRange("0001-01-01", todayKey()) : from && to && from <= to ? await visitsRange(from, to) : [];
      if (generation !== tableGeneration) return;
      rows = data.filter(accessibleVisit);
    } catch (e) { if (generation !== tableGeneration) return; rows = []; tableError = true; }
    loaded = true; drawTable();
  }
  function updateRepSelect(select, people, current, prompt) {
    select.replaceChildren(new Option(prompt, ""));
    people.forEach((e) => select.add(new Option(`${e.name || e.code || e.id}${e.name && e.code ? ` (${e.code})` : ""}`, e.id)));
    select.value = current;
  }
  async function paintMap() {
    const generation = ++mapGeneration;
    const panel = host?.querySelector("#v-tracking");
    if (!panel) return;
    const el = $("#v-track-map", panel), status = $("#v-track-status", panel);
    const selector = $("#v-track-rep", panel);
    if (!map) status.textContent = "Loading visit locations…";
    try {
      const useCache = cachedMapDay === mapDay && state.cacheFrom && mapDay < state.cacheFrom;
      const daily = (useCache ? cachedMapRows : await visitsRange(mapDay, mapDay)).filter(accessibleVisit);
      if (generation !== mapGeneration || !panel.isConnected) return;
      if (state.cacheFrom && mapDay < state.cacheFrom) { cachedMapDay = mapDay; cachedMapRows = daily; }
      const people = trackingPeople(daily);
      if (!people.some((e) => e.id === mapRep)) mapRep = "";
      if (!mapRep) mapRep = daily.find((v) => gpsPoint(v) && v.repId)?.repId || people[0]?.id || "";
      updateRepSelect(selector, people, mapRep, "Select an employee");
      const points = daily.filter((v) => mapRep && v.repId === mapRep && gpsPoint(v)).sort(chronological);
      const key = JSON.stringify([mapDay, mapRep, points.map(v => [v.id, v.lat, v.lng, v.locationStatus])]);
      if (map && lastMapKey === key && map.getContainer() === el) return;
      if (map) { map.remove(); map = null; }
      lastMapKey = key;
      const latest = mapRep && state.visits.find(v => v.repId === mapRep && accessibleVisit(v) && gpsPoint(v));
      const ready = await ensureLeaflet();
      if (generation !== mapGeneration || !panel.isConnected) return;
      if (!ready || !window.L) { status.textContent = "The map could not be loaded. Reload the page to try again."; return; }
      const L = window.L;
      const coords = points.map((v) => [v.lat, v.lng]);
      el.hidden = false;
      map = L.map(el, { scrollWheelZoom: false, minZoom: 10, maxZoom: 19 });
      setTrackingViewport(map, `visits:${mapDay}:${mapRep || "all"}`, coords, latest ? [latest.lat, latest.lng] : null);
      const pointCount = points.length ? `${points.length} GPS ${points.length === 1 ? "point" : "points"} · Based on recorded visits` : latest ? "No visits in this view. Centered on the rep's last recorded visit." : "No recorded GPS points for this selection.";
      let track;
      setupMapStyle(L, map, panel, {
        draw: appearance => { track = drawTracking(L, map, points, appearance, { layer: track?.layer, repName: id => state.reps.get(id)?.name, onVisit: openMapVisitDetails }); },
        onError: message => { status.textContent = `${pointCount} · ${message || "Map tiles could not load."}`; }, onReady: () => { status.textContent = pointCount; }
      });
    } catch (e) {
      if (generation === mapGeneration && panel.isConnected) { if (map) { map.remove(); map = null; } el.hidden = true; status.textContent = "Visit locations could not be loaded."; }
    }
  }
  function draw() {
    if (!host) return;
    if ($("#v-tracking", host)) return;
    if (map) { map.remove(); map = null; }
    host.innerHTML = `
      <div class="card-x">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <div class="d-flex align-items-end gap-2 flex-wrap">
            <div><label class="hint d-block">Rep</label><div id="v-picker"></div></div>
            <div><label class="hint d-block" for="v-area">Area</label><select class="form-select form-select-sm" id="v-area"></select></div>
            <div><label class="hint d-block" for="v-from">From date</label><input class="form-control form-control-sm" type="date" id="v-from" value="${esc(from)}"></div>
            <div><label class="hint d-block" for="v-to">To date</label><input class="form-control form-control-sm" type="date" id="v-to" value="${esc(to)}"></div>
            <div><label class="hint d-block" for="v-quick">Quick range</label><select class="form-select form-select-sm" id="v-quick">${[["", "Custom"], ["today", "Today"], ["week", "Week"], ["month", "Month"], ["all", "All"]].map(([v,l]) => `<option value="${v}" ${v === quick ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div><label class="hint d-block" for="v-loc">Location status</label><select class="form-select form-select-sm" id="v-loc"><option value="">All</option><option value="reference">Reference location</option><option value="matched">Matches reference</option><option value="mismatch">Outside reference area</option><option value="missing">No location</option></select></div>
            <div><label class="hint d-block" for="v-risk">Location risk</label><select class="form-select form-select-sm" id="v-risk"><option value="">All</option><option value="flagged">Flagged only</option><option value="suspect">Suspected</option><option value="check">Needs review</option><option value="unknown">No detailed data</option></select></div>
            <div><label class="hint d-block" for="v-type">Visit type</label><select class="form-select form-select-sm" id="v-type"><option value="">All</option><option value="single">Single</option><option value="double">Double</option></select></div>
            <div><label class="hint d-block" for="v-manager">Accompanying manager</label><select class="form-select form-select-sm" id="v-manager"></select></div>
          </div>
        </div>
        <label class="hint d-block" for="v-q">Search (doctor / notes / product)</label><input class="form-control form-control-sm mb-3" id="v-q" value="${esc(q)}">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2"><h6 id="v-title" class="mb-0">Visits Log</h6><div class="d-flex gap-2">
          ${can("actions", "print") ? '<button class="btn btn-soft btn-sm" id="v-print"><i class="bi bi-printer"></i> Print / PDF</button>' : ""}
          ${can("actions", "export") ? '<button class="btn btn-navy btn-sm" id="v-export"><i class="bi bi-file-earmark-spreadsheet"></i> Export Excel</button>' : ""}</div></div>
        <div id="v-tbl"></div>
      </div>
      <section class="card-x v-tracking mt-3" id="v-tracking" aria-labelledby="v-track-title">
        <div class="v-track-head mb-3">
          <div><h6 class="mb-1" id="v-track-title"><i class="bi bi-signpost-split"></i> Visit tracking map</h6><div class="hint">Numbered recorded visits connected in time order. Lines do not show the roads taken.</div></div>
          <div class="v-track-filters">
            <div><label class="hint d-block" for="v-track-day">Date</label><input class="form-control form-control-sm" type="date" id="v-track-day" value="${esc(mapDay)}"></div>
            <div><label class="hint d-block" for="v-track-rep">Employee</label><select class="form-select form-select-sm" id="v-track-rep"><option value="">Select an employee</option></select></div>
          </div>
        </div>
        <div class="sernova-map-layout"><div>${mapLegend()}<div id="v-track-map" aria-label="Recorded visit locations" hidden></div></div></div>
        <div class="hint mt-2" id="v-track-status" role="status"></div>
      </section>`;
    function datesChanged() { quick = ""; $("#v-quick", host).value = ""; load(); }
    $("#v-from", host).onchange = (e) => { from = e.target.value; datesChanged(); };
    $("#v-to", host).onchange = (e) => { to = e.target.value; datesChanged(); };
    $("#v-quick", host).onchange = e => {
      quick = e.target.value; if (!quick) return;
      to = todayKey(); from = quick === "today" ? to : quick === "month" ? to.slice(0, 8) + "01" : quick === "all" ? "" : weekStartOf(to);
      $("#v-from", host).value = from; $("#v-to", host).value = to; load();
    };
    repPickerKey = "";
    $("#v-area", host).onchange = e => { area = e.target.value; drawTable(); };
    for (const [id, setter, current] of [["v-loc", v => locFilter = v, locFilter], ["v-risk", v => riskFilter = v, riskFilter], ["v-type", v => typeFilter = v, typeFilter]]) {
      const el = $("#" + id, host); el.value = current; el.onchange = e => { setter(e.target.value); drawTable(); };
    }
    $("#v-manager", host).onchange = e => { managerFilter = e.target.value; drawTable(); };
    $("#v-q", host).oninput = e => { q = e.target.value; drawTable(); };
    const print = $("#v-print", host), excel = $("#v-export", host);
    if (print) print.onclick = () => {
      const part = visitExport(visibleRows);
      printReport({ title: "Visits Log", meta: [`${quick === "all" ? "All dates" : `${from} to ${to}`} · ${visibleRows.length} visits`], parts: [part], brand: state.branding, page: "landscape", dir: "ltr", lang: "en", widths: [5,6,4,7,8,6,6,7,10,5,5,5,7,5,14] });
    };
    if (excel) excel.onclick = async () => { try { await exportParts({ filename: `visits-${to}.xlsx`, parts: [visitExport(visibleRows)], dir: "ltr" }); } catch (e) { toast("Could not export visits. Try again.", "err"); } };
    $("#v-track-day", host).onchange = (e) => { mapDay = e.target.value || todayKey(); e.target.value = mapDay; paintMap(); };
    $("#v-track-rep", host).onchange = (e) => { mapRep = e.target.value; rep = mapRep; if (repPicker) repPicker.value = rep; drawTable(); paintMap(); };
    drawTable(); paintMap();
  }
  const titles = ["Risk", "Date", "Time", "Rep", "Doctor", "Area", "Status", "Single / Double", "Location", "GPS accuracy", "Distance from clinic", "Review", "Products", "Samples", "Notes"];
  const visitLocation = v => ({ matched:"Matches reference", reference:"Reference location", mismatch:"Outside reference area" }[v.locationStatus] || "No location");
  const locationText = v => [visitLocation(v), v.address || state.doctors.get(v.doctorId)?.address].filter(Boolean).join(" · ");
  const riskText = v => ({ suspect:"Suspected", check:"Needs review", unknown:"No detailed data", ok:"No flag" }[v._risk?.level] || "No flag");
  const reviewText = v => ({ approved:"Approved", rejected:"Rejected", confirmed:"Confirmed" }[v.review?.status] || "—");
  const visitValues = v => [riskText(v), fmtDay(v.dayKey), fmtTime(visitTime(v)), v.repName, stripDr(v.doctorName), v.area, KIND_EN[v.kind], v.visitType === "double" ? ["Double", v.withManager].filter(Boolean).join(" · ") : "Single", locationText(v), Number.isFinite(v.accuracy) ? `${v.accuracy} m` : "—", Number.isFinite(v.refDistance ?? v.distance) ? `${Math.round(v.refDistance ?? v.distance)} m` : "—", reviewText(v), (v.products || []).join(", "), (v.samples || []).join(", "), v.notes || ""];
  const openRow = (v, target) => { if (v) openMapVisitDetails(v, visitSequence(rows, v), target); };
  const visitExport = list => ({ name: "Visits Log", headers: titles, rows: list.map(visitValues) });
  let visibleRows = [], repPickerKey = "", repPicker;
  const remove = async list => {
    const failed = new Set(), successful = new Set();
    for (let offset = 0; offset < list.length; offset += 400) {
      const part = list.slice(offset, offset + 400), batch = writeBatch(db);
      for (const row of part) batch.delete(doc(db, "visits", row.id));
      try { await batch.commit(); part.forEach(v => successful.add(v.id)); } catch (e) { part.forEach(v => failed.add(v.id)); }
    }
    rows = rows.filter(v => !successful.has(v.id)); cachedMapDay = "";
    if (failed.size) { drawTable(); paintMap(); throw Error(`Deleted ${successful.size}; ${failed.size} could not be deleted.`); }
    paintMap();
  };
  function drawTable() {
    if (!host) return;
    const tbl = $("#v-tbl", host); if (!tbl) return;
    const repList = trackingPeople([...rows, ...state.visits]);
    const key = JSON.stringify(repList.map(p => [p.id, p.name, p.code]));
    const pickerHost = $("#v-picker", host);
    if (pickerHost && key !== repPickerKey) {
      repPickerKey = key;
      pickerHost.innerHTML = picker({id: "v-rep-search", value: rep, allLabel: "All reps", placeholder: "Search rep name or code", items: repList.map(e => ({v:e.id, label:e.name || e.code || e.id, sub:e.code || ""}))});
      repPicker = bindPicker(host, "v-rep-search", value => { rep = value; mapRep = value; paintMap(); drawTable(); });
    }
    const areaSelect = $("#v-area", host);
    const areas = [...new Set([...rows.map(v => v.area), ...[...state.reps.values()].map(r => r.area)].filter(Boolean))].sort();
    areaSelect.innerHTML = `<option value="">All areas</option>${areas.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join("")}`;
    if (area && !areas.includes(area)) areaSelect.add(new Option(area, area)); areaSelect.value = area;
    const manager = state.managers.find(m => managerValue(m) === managerFilter);
    if (!manager) managerFilter = "";
    $("#v-manager", host).innerHTML = managerOptions(state.managers, managerFilter);
    const needle = normText(q);
    const list = rows.filter(v => (!manager || managerOfVisit(manager, v)) && (!rep || v.repId === rep) && (!area || v.area === area)
      && (!locFilter || (v.locationStatus || "missing") === locFilter) && (!typeFilter || (v.visitType || "single") === typeFilter)
      && (!needle || normText([v.doctorName, v.notes, ...(v.products || [])].join(" ")).includes(needle)))
      .map(v => ({ ...v, _risk: riskForVisit(v, rows, state.doctors.get(v.doctorId)?.refLocation) }))
      .filter(v => !riskFilter || (riskFilter === "flagged" ? ["suspect", "check"].includes(v._risk.level) : v._risk.level === riskFilter));
    visibleRows = loaded && !tableError && !state.errors.visits ? list : [];
    for (const selector of ["#v-print", "#v-export"]) { const btn = $(selector, host); if (btn) btn.disabled = !visibleRows.length; }
    $("#v-title", host).textContent = `Visits Log (${visibleRows.length})`;
    if (!loaded) { tbl.innerHTML = skeleton(2); return; }
    if (tableError || state.errors.visits) { tbl.innerHTML = empty("bi-exclamation-triangle", "Visits could not be loaded."); return; }
    const allowDelete = state.me?.role === "manager";
    const cols = titles.map((t, i) => ({ t, render: v => {
      const value = visitValues(v)[i];
      if (i === 0 && ["suspect", "check"].includes(v._risk.level)) {
        // اسم التطبيق/المزوّد والسبب اللي الـAPK سجّلهم مع الزيارة
        const app = fakeAppOf(v), prov = fakeProviderOf(v), why = riskWhy(v._risk, v);
        return `<span class="badge-soft ${v._risk.level === "suspect" ? "b-danger" : "b-gold"}">${esc(value)}</span>${app ? `<div class="risk-app"><i class="bi bi-phone"></i> ${esc(app)}</div>` : ""}${prov ? `<div class="risk-app">${esc(prov)}</div>` : ""}${why ? `<div class="risk-why">${esc(why)}</div>` : ""}`;
      }
      return `<span title="${esc(value)}">${esc(value || "—")}</span>`;
    }, val: v => i === 0 ? (v._risk.score || 0) * 1e13 + (visitTime(v)?.getTime() || 0) : i === 1 ? v.dayKey : i === 2 ? visitTime(v) : visitValues(v)[i] }));
    cols.push({ t: "Actions", render: v => `<div class="rq-act"><button type="button" class="btn btn-soft btn-sm" title="View visit" aria-label="View visit" data-viewv="${esc(v.id)}"><i class="bi bi-eye"></i></button>${allowDelete ? `<button type="button" class="btn btn-soft btn-sm" title="Delete visit" aria-label="Delete visit" data-delv="${esc(v.id)}"><i class="bi bi-trash"></i></button>` : ""}</div>` });
    dataTable(tbl, cols, list, { pageSize: 30, sortIdx: 0, sortDir: -1, onRow: v => openRow(v), bulk: allowDelete ? { noun: "visits", confirmNoun: "visits", one: "one visit", warn: "This cannot be undone.", onDelete: remove, reload: drawTable, errText: e => e.message } : null });
    tbl.onclick = e => {
      const view = e.target.closest("[data-viewv]");
      if (view) { openRow(list.find(v => v.id === view.dataset.viewv), view); return; }
      const b = e.target.closest("[data-delv]"); if (b) deleteOne(b);
    };
    const deleteOne = async b => {
      const v = list.find(r => r.id === b.dataset.delv);
      if (!v || !(await confirmBox(`Delete this visit to ${esc(v.doctorName || "the doctor")}? This cannot be undone.`, "Delete", true))) return;
      b.disabled = true;
      try { await remove([v]); drawTable(); toast("Visit deleted", "ok"); } catch (e) { toast(e.message, "err"); b.disabled = false; }
    };
  }

  return {
    title: "Visits Log",
    render(h) {
      host = h;
      const existing = $("#v-tracking", host);
      if (!existing) { loaded = false; draw(); }
      else paintMap();
      load();
    },
    destroy() {
      ++mapGeneration; ++tableGeneration;
      if (map) map.remove();
      map = null; host = null; rows = []; mapRep = ""; rep = ""; q = "";
      mapDay = todayKey(); cachedMapDay = ""; cachedMapRows = [];
    },
  };
})();

/* ======================================================================
   2) Movement Log — خط السير من بيانات الزيارات (مفيش تخزين جديد)
   ====================================================================== */
export const movementPage = (() => {
  let host = null, map = null, rows = [], rep = "", day = todayKey(), loaded = false;
  const COLORS = ["#1755af"];
  async function load() {
    loaded = false; draw();
    try {
      // بنحسب كشف الفيك لوكيشن وقت العرض كمان (مش بس المخزّن مع الزيارة) عشان الزيارات القديمة تتفحص برضه
      rows = (await visitsRange(day, day)).filter(accessibleVisit)
        .map(v => ({ ...v, _risk: v._risk || riskForVisit(v, state.visits || [], state.doctors.get(v.doctorId)?.refLocation) }));
    } catch (e) { rows = []; }
    loaded = true; draw();
  }
  // كل مندوب له خط سيره الخاص — بنجمّع النقاط بالمندوب
  const groups = () => {
    const m = new Map();
    rows.filter((v) => gpsPoint(v) && (!rep || v.repId === rep)).forEach((v) => {
      const k = S(v.repId) || S(v.repName);
      if (!m.has(k)) m.set(k, { name: S(v.repName) || "—", pts: [] });
      m.get(k).pts.push(v);
    });
    return [...m.values()].map((g) => ({ ...g, pts: g.pts.sort(chronological) }));
  };
  const dist = (pts) => (pts.length > 1 ? pts.reduce((n, v, i) => (i ? n + haversine(pts[i - 1].lat, pts[i - 1].lng, v.lat, v.lng) / 1000 : 0), 0) : 0);

  function draw() {
    if (!host) return;
    const gs = loaded ? groups() : [];
    const all = gs.flatMap((g) => g.pts).sort(chronological);
    host.innerHTML = `
      <div class="card-x">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <div class="d-flex align-items-end gap-2 flex-wrap">
            <div><label class="hint d-block">Date</label><input class="form-control form-control-sm" type="date" id="m-day" value="${esc(day)}"></div>
            <div><label class="hint d-block">Employee</label><select class="form-select form-select-sm" id="m-rep" style="min-width:190px"><option value="">All employees</option>${trackingPeople(rows).map((e) => `<option value="${esc(e.id)}" ${e.id === rep ? "selected" : ""}>${esc(e.name || e.code || e.id)}</option>`).join("")}</select></div>
          </div>
          <div class="stat-line"><span>Points <b>${all.length}</b></span><span>First <b>${all.length ? esc(fmtTime(all[0].deviceTime)) : "—"}</b></span><span>Last <b>${all.length ? esc(fmtTime(all[all.length - 1].deviceTime)) : "—"}</b></span><span>Distance <b>${gs.length ? gs.reduce((n, g) => n + dist(g.pts), 0).toFixed(1) + " km" : "—"}</b></span></div>
        </div>
        <div class="row g-3">
          <div class="col-12 col-lg-8"><div class="sernova-map-layout"><div>${mapLegend()}<div id="m-map" style="height:58vh;border-radius:6px;border:1px solid var(--line);z-index:1"></div></div></div></div>
          <div class="col-12 col-lg-4"><div class="mv-list">${!loaded ? skeleton(2) : (!gs.length ? empty("bi-signpost-split", "No points for this day.") : gs.map((g, gi) => `
            <div class="mv-rep"><span class="mv-dot" style="background:${COLORS[gi % COLORS.length]}"></span><b>${esc(g.name)}</b><small>${g.pts.length} points · ${dist(g.pts).toFixed(1)} km</small></div>
            ${g.pts.map((v, i) => {
              const prev = i ? g.pts[i - 1] : null;
              const leg = prev && visitTime(v) && visitTime(prev) ? Math.round((visitTime(v) - visitTime(prev)) / 60000) : null;
              const vApp = fakeAppOf(v), vProv = fakeProviderOf(v), vWhy = riskWhy(v._risk, v);
              return `<div class="mv-item"><span class="mv-n" style="background:${COLORS[gi % COLORS.length]}">${i + 1}</span><div class="mv-t"><b>${esc(fmtTime(visitTime(v)))}</b><small>${esc(stripDr(v.doctorName) || "—")} · ${esc(v.area || "—")}</small>${v._risk?.level === "suspect" ? `<small class="mv-risk"><i class="bi bi-exclamation-triangle-fill"></i> Fake GPS${vApp ? ` · App: ${esc(vApp)}` : ""}${vProv ? ` · ${esc(vProv)}` : ""}${vWhy ? `<span class="mv-why">${esc(vWhy)}</span>` : ""}</small>` : ""}</div><span class="hint">${leg != null ? `+${leg} min` : "start"}</span>${isAdmin() ? `<span class="mv-act"><button class="btn btn-soft btn-sm text-danger" data-mvdel="${esc(v.id)}" title="Delete this point"><i class="bi bi-trash"></i></button></span>` : ""}</div>`;
            }).join("")}`).join(""))}</div></div>
        </div>
      </div>`;
    $("#m-day", host).onchange = (e) => { day = e.target.value; load(); };
    $("#m-rep", host).onchange = (e) => { rep = e.target.value; draw(); };
    // حذف نقطة: النقطة هي الزيارة نفسها
    $$("[data-mvdel]", host).forEach((b) => {
      b.onclick = async (ev) => {
        ev.stopPropagation();
        const v = rows.find((x) => x.id === b.dataset.mvdel);
        if (!v) return;
        if (!(await confirmBox(`Delete the point at ${esc(fmtTime(visitTime(v)))} (${esc(stripDr(v.doctorName) || "—")})? The visit itself is deleted.`, "Delete", true))) return;
        try { await deleteVisit(v.id); toast("Point deleted", "ok"); load(); }
        catch (x) { toast(x.message || String(x), "err"); }
      };
    });
    if (map) { map.remove(); map = null; }
    if (!loaded) return;
    drawMap(gs, $("#m-map", host));
  }

  async function drawMap(gs, el) {
    try { await ensureLeaflet(); } catch (e) { return; }
    const L = window.L; if (!L) return;
    if (!el?.isConnected || el !== host?.querySelector("#m-map")) return;
    if (map) { map.remove(); map = null; }
    const all = gs.flatMap((g) => g.pts);
    map = L.map(el, { scrollWheelZoom: false, minZoom: 10, maxZoom: 19 });
    const latest = rep && state.visits.find(v => v.repId === rep && accessibleVisit(v) && gpsPoint(v));
    setTrackingViewport(map, `movement:${day}:${rep || "all"}`, all.map(v => [v.lat, v.lng]), latest ? [latest.lat, latest.lng] : null);
    let track;
    setupMapStyle(L, map, host, { draw: appearance => { track = drawTracking(L, map, all, appearance, { layer: track?.layer, repName: id => gs.find(g => g.pts[0]?.repId === id)?.name, onVisit: openMapVisitDetails }); } });

  }

  return {
    title: "Movement Log",
    render(h) { host = h; load(); },
    destroy() { if (map) map.remove(); map = null; host = null; },
  };
})();

/* ======================================================================
   3+4) Expenses و Car Expenses — نفس الصفحة بإعدادات مختلفة
   ====================================================================== */
function expensesPage(kind, title, addLabel, cols, form, totals) {
  let host = null, rows = [], loaded = false, err = null, q = "";
  const reload = async () => { try { rows = await loadKind(kind); err = null; } catch (e) { err = e; } loaded = true; draw(); };
  function draw() {
    if (!host || !host.isConnected) return;
    const isCar = kind === "carexpense";
    const total = rows.filter((r) => r.status === "approved").reduce((n, r) => n + num(r.amount), 0);
    const pend = rows.filter((r) => !r.status || r.status === "pending").length;
    host.innerHTML = `
      ${err ? `<div class="alert alert-warning py-2 small">The records did not load. Check the connection and try again.</div>` : ""}
      ${isCar ? "" : `<div class="row g-3 mb-3">
        <div class="col-6 col-lg-3"><div class="kpi gd"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div><b>${pend}</b><span>Pending approval</span></div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-check2-circle"></i></div><div><b>${rows.filter((r) => r.status === "approved").length}</b><span>Approved</span></div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-x-circle"></i></div><div><b>${rows.filter((r) => r.status === "rejected").length}</b><span>Rejected</span></div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-cash-coin"></i></div><div><b>${Math.round(total).toLocaleString("en-US")}</b><span>${totals || "Approved total (EGP)"}</span></div></div></div>
      </div>`}
      <div class="card-x">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <h6 class="mb-0">${title}</h6>
          <div class="d-flex gap-2 align-items-center">
            <input class="form-control form-control-sm" id="e-q" value="${esc(q)}" placeholder="Search employee or type" style="max-width:220px">
            <button class="btn btn-gold btn-sm text-nowrap" id="e-add"><i class="bi bi-plus-lg ms-1"></i> ${esc(addLabel)}</button>
          </div>
        </div>
        <div id="e-tbl"></div>
      </div>`;
    const bindRowTools = () => {
      $$("[data-edit]", host).forEach((b) => { b.onclick = () => form(() => reload(), rows.find((r) => (r.rowKey || r.id) === b.dataset.edit)); });
      $$("[data-del]", host).forEach((b) => {
        b.onclick = async () => {
          const r = rows.find((x) => (x.rowKey || x.id) === b.dataset.del);
          if (!(await confirmBox(`Delete this ${kind === "carexpense" ? "car expense" : "expense"} for ${esc(r.employeeName)}? This cannot be undone.`, "Delete", true))) return;
          try { await deleteDoc(doc(db, r.source || COL, r.id)); toast("Deleted", "ok"); reload(); }
          catch (e) { toast(e.message || String(e), "err"); }
        };
      });
    };
    bindRowTools();
    const addBtn = $("#e-add", host);
    if (addBtn) addBtn.onclick = () => form(() => reload(), null);
    const s = $("#e-q", host); if (s) s.oninput = () => { q = s.value.trim().toLowerCase(); paint(); };
    const paint = () => {
      const list = rows.filter(r => !q || `${r.employeeName} ${r.code} ${r.type}`.toLowerCase().includes(q));
      if (!loaded) { $("#e-tbl", host).innerHTML = skeleton(2); return; }
      if (!list.length) { $("#e-tbl", host).innerHTML = empty("bi-wallet2", "No records submitted yet."); return; }
      dataTable($("#e-tbl", host), cols(rows), list, { pageSize: 50, onRow: requestDetails });
      $$("[data-att]", host).forEach((b) => { b.onclick = () => attsModal(rows, b.dataset.att); });
      $("#e-tbl", host).onclick = async event => {
        const b = event.target.closest("[data-ok],[data-no]"); if (!b || b.disabled) return;
        const row = rows.find(r => r.rowKey === (b.dataset.ok || b.dataset.no)); if (!row) return;
        b.disabled = true;
        try { if (await decide(row, b.dataset.ok ? "approved" : "rejected")) reload(); }
        catch (e) { toast(e.message || String(e), "err"); } finally { b.disabled = false; }
      };
      bindRowTools();
    };
    paint();
  }
  onFF(() => { if (host?.isConnected && !host.contains(document.activeElement)) draw(); });
  return { title, render(h) { host = h; if (!$("h6", host)) { draw(); reload(); } }, destroy() { host = null; } };
}

const decisionCol = {
  t: "", cls: "text-end", render: (r) => {
    const act = !r.status || r.status === "pending"
      ? `<button class="btn btn-gold btn-sm" data-ok="${esc(r.rowKey || r.id)}"><i class="bi bi-check2"></i> Approve</button><button class="btn btn-soft btn-sm rq-rej" data-no="${esc(r.rowKey || r.id)}"><i class="bi bi-x"></i> Reject</button>`
      : statusBadge(r);
    return `<div class="rq-act">${attsBtn(r)}${act}</div>`;
  },
};

// الحذف متاح لكل السجلات (القواعد بتسمح للمدير)، والتعديل للسجلات اللي المدير أنشأها (القواعد بتمنع تعديل محتوى طلب المندوب)
const toolsCol = {
  t: "", cls: "text-end", render: (r) => `<div class="rq-act">${isAdmin() && r.source === COL ? `<button class="btn btn-soft btn-sm" data-edit="${esc(r.rowKey || r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>` : ""}${isAdmin() ? `<button class="btn btn-soft btn-sm rq-rej" data-del="${esc(r.rowKey || r.id)}" title="Delete"><i class="bi bi-trash"></i></button>` : ""}</div>`,
};

function expenseForm(kind, onDone, row) {
  const isCar = kind === "carexpense";
  const body = `
    ${empBlock()}
    <div class="form-sec">${isCar ? "Trip" : "Expense"}</div>
    <div class="row g-2">
      <div class="col-6 col-md-3"><label class="form-label small">Date *</label><input class="form-control" type="date" id="x-date" value="${todayKey()}"></div>
      ${isCar ? `
        <div class="col-6 col-md-3"><label class="form-label small">Distance (km) *</label><input class="form-control" type="number" min="0" step="0.1" id="x-km"></div>
        <div class="col-6 col-md-3"><label class="form-label small">Total cost (EGP) *</label><input class="form-control" type="number" min="0" step="0.01" id="x-amount"></div>
        <div class="col-12 col-md-6"><label class="form-label small">From</label><div class="input-group"><input class="form-control" id="x-from" placeholder="Hurghada office"><button class="btn btn-soft" type="button" id="x-from-pick"><i class="bi bi-geo-alt ms-1"></i> Pick on map</button></div><div class="ff-hint" id="x-from-pt">No point picked yet</div></div>
        <div class="col-12 col-md-6"><label class="form-label small">To</label><div class="input-group"><input class="form-control" id="x-to" placeholder="Safaga clinic"><button class="btn btn-soft" type="button" id="x-to-pick"><i class="bi bi-geo-alt ms-1"></i> Pick on map</button></div><div class="ff-hint" id="x-to-pt">No point picked yet</div></div>` : `
        <div class="col-6 col-md-3"><label class="form-label small">Type *</label><select class="form-select" id="x-type"><option>Meal</option><option>Public transport</option><option>Misc.</option></select></div>
        <div class="col-6 col-md-3"><label class="form-label small">Amount (EGP) *</label><input class="form-control" type="number" min="0" step="0.01" id="x-amount"></div>`}
      <div class="col-12"><label class="form-label small">Description</label><textarea class="form-control" id="x-desc" rows="2" maxlength="600"></textarea></div>
      <div class="col-12">${filesHtml("Attachment")}</div>
    </div>`;
  modal(`${row ? "Edit" : "Add"} ${isCar ? "car expense" : "expense"}`, body, {
    size: "modal-lg",
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-3" id="x-save">Submit</button>`,
    onMount: (w, api) => {
      // نقاط الرحلة: تختار من الخريطة أو تكتب الإحداثيات يدويًا، والنص برضه بيتكتب يدوي
      let fromPt = null, toPt = null;
      const showPt = (which) => {
        const pt = which === "from" ? fromPt : toPt;
        const el = $(which === "from" ? "#x-from-pt" : "#x-to-pt", w);
        if (el) el.textContent = pt ? `Point: ${pointText(pt)}` : "No point picked yet";
      };
      if (row) {
        const set = (sel, v) => { const el = $(sel, w); if (el && v != null) el.value = v; };
        set("#rq-emp", row.employeeId || "");
        set("#x-date", row.date || "");
        set("#x-amount", row.amount != null ? row.amount : "");
        set("#x-desc", row.description || "");
        if (isCar) {
          set("#x-km", row.km != null ? row.km : ""); set("#x-from", row.from || ""); set("#x-to", row.to || "");
          const pts = carPoints(row);
          fromPt = pts.from; toPt = pts.to; showPt("from"); showPt("to");
        }
        else set("#x-type", row.type || "Meal");
      }
      if (isCar) {
        const pick = (which) => () => {
          const cur = which === "from" ? fromPt : toPt;
          openPointPicker(which === "from" ? "Pick the trip start" : "Pick the trip end", cur, (p) => {
            if (which === "from") fromPt = p; else toPt = p;
            showPt(which);
            const textEl = $(which === "from" ? "#x-from" : "#x-to", w);
            if (textEl && !textEl.value.trim()) textEl.value = pointText(p);
          });
        };
        $("#x-from-pick", w).onclick = pick("from");
        $("#x-to-pick", w).onclick = pick("to");
        // لو النص نفسه إحداثيات، بنقراها كنقطة
        const readText = (which) => {
          const el = $(which === "from" ? "#x-from" : "#x-to", w);
          const p = pointOf(el ? el.value : "");
          if (!p) return;
          if (which === "from") fromPt = p; else toPt = p;
          showPt(which);
        };
        $("#x-from", w).onchange = () => readText("from");
        $("#x-to", w).onchange = () => readText("to");
      }
      $("#x-save", w).onclick = async () => {
        const emp = empOf($("#rq-emp", w).value);
        const date = $("#x-date", w).value;
        const amount = num($("#x-amount", w).value);
        if (!emp) return toast("Pick an employee", "err");
        if (!date) return toast("Pick the date", "err");
        if (!amount) return toast("Enter the amount", "err");
        const btn = $("#x-save", w); btn.disabled = true;
        try {
          const files = await readFiles($("#rq-files", w));
          const data = {
            kind, employeeId: emp.id, employeeName: emp.name, code: nc(emp.code), team: emp.team || "",
            date, type: isCar ? "Car" : $("#x-type", w).value,
            description: ($("#x-desc", w).value || "").trim(),
            amount,
            km: isCar ? num($("#x-km", w).value) : 0,
            from: isCar ? ($("#x-from", w).value || "").trim() : "",
            to: isCar ? ($("#x-to", w).value || "").trim() : "",
            fromLat: isCar && fromPt ? fromPt.lat : null,
            fromLng: isCar && fromPt ? fromPt.lng : null,
            toLat: isCar && toPt ? toPt.lat : null,
            toLng: isCar && toPt ? toPt.lng : null,
            attachments: files.filter((f) => f.data),
          };
          if (row) await updateDoc(doc(db, row.source || COL, row.id), { ...data, updatedAt: serverTimestamp() });
          else await saveReq(data);
          api.close(); toast(row ? "Updated" : "Saved", "ok"); onDone();
        } catch (e) { btn.disabled = false; toast(e.message || String(e), "err"); }
      };
    },
  });
}

export const expensesPageObj = expensesPage("expense", "Expenses", "Add expense", () => [
  { t: "Employee", render: (r) => `<b>${esc(r.employeeName || "—")}</b>`, val: (r) => S(r.employeeName) },
  { t: "Code", render: (r) => esc(r.code || "—"), val: (r) => S(r.code) },
  { t: "Date", render: (r) => esc(fmtDay(r.date)), val: (r) => S(r.date) },
  { t: "Type", render: (r) => esc(r.type || "—"), val: (r) => S(r.type) },
  { t: "Amount (EGP)", cls: "text-end", render: (r) => `<b>${esc(money(r.amount))}</b>`, val: (r) => num(r.amount) },
  decisionCol,
  toolsCol,
], (onDone, row) => expenseForm("expense", onDone, row), "Approved total (EGP)");

export const carExpensesPageObj = expensesPage("carexpense", "Car Expenses", "Add car expense", () => [
  { t: "Employee", render: (r) => `<b>${esc(r.employeeName || "—")}</b>`, val: (r) => S(r.employeeName) },
  { t: "Code", render: (r) => esc(r.code || "—"), val: (r) => S(r.code) },
  { t: "Date", render: (r) => esc(fmtDay(r.date)), val: (r) => S(r.date) },
  { t: "From", render: (r) => esc(r.from || "—"), val: (r) => S(r.from) },
  { t: "To", render: (r) => esc(r.to || "—"), val: (r) => S(r.to) },
  { t: "Distance", cls: "text-end", render: (r) => `${num(r.km).toLocaleString("en-US")} km`, val: (r) => num(r.km) },
  { t: "Cost", cls: "text-end", render: (r) => `<b>${esc(money(r.amount))}</b>`, val: (r) => num(r.amount) },
  decisionCol,
  toolsCol,
], (onDone, row) => expenseForm("carexpense", onDone, row), "Approved total (EGP)");

/* ======================================================================
   5+6) Marketing — Customer Request و Events
   ====================================================================== */
function marketingPage(kind, title, addLabel, cols, form) {
  let host = null, rows = [], loaded = false, err = null, q = "";
  const reload = async () => { try { rows = await loadKind(kind); err = null; } catch (e) { err = e; } loaded = true; draw(); };
  function draw() {
    if (!host || !host.isConnected) return;
    host.innerHTML = `
      ${err ? `<div class="alert alert-warning py-2 small">The records did not load. Check the connection and try again.</div>` : ""}
      <div class="card-x">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <h6 class="mb-0">${title}</h6>
          <div class="d-flex gap-2 align-items-center">
            <input class="form-control form-control-sm" id="k-q" value="${esc(q)}" placeholder="Search" style="max-width:220px">
            
          </div>
        </div>
        <div id="k-tbl"></div>
      </div>`;
    const bindTools = () => {
      $$("[data-edit]", host).forEach((b) => { b.onclick = () => form(() => reload(), rows.find((r) => (r.rowKey || r.id) === b.dataset.edit)); });
      $$("[data-del]", host).forEach((b) => {
        b.onclick = async () => {
          const r = rows.find((x) => (x.rowKey || x.id) === b.dataset.del);
          if (!(await confirmBox("Delete this record? This cannot be undone.", "Delete", true))) return;
          try { await deleteDoc(doc(db, r.source || COL, r.id)); toast("Deleted", "ok"); reload(); }
          catch (e) { toast(e.message || String(e), "err"); }
        };
      });
    };
    const s = $("#k-q", host); if (s) s.oninput = () => { q = s.value.trim().toLowerCase(); paint(); };
    const paint = () => {
      const list = rows.filter(r => !q || `${r.customerName} ${r.title} ${r.employeeName} ${r.type}`.toLowerCase().includes(q));
      if (!loaded) { $("#k-tbl", host).innerHTML = skeleton(2); return; }
      if (!list.length) { $("#k-tbl", host).innerHTML = empty("bi-megaphone", "No records submitted yet."); return; }
      dataTable($("#k-tbl", host), cols(rows), list, { pageSize: 50, onRow: requestDetails });
      $$("[data-att]", host).forEach((b) => { b.onclick = () => attsModal(rows, b.dataset.att); });
      bindTools();
    };
    paint();
  }
  onFF(() => { if (host?.isConnected && !host.contains(document.activeElement)) draw(); });
  return { title, render(h) { host = h; if (!$("h6", host)) { draw(); reload(); } }, destroy() { host = null; } };
}

const REQ_TYPES = ["AV action", "Conference", "Participation", "SAM", "Engagement", "ROI activity"];
const EVENT_TYPES = ["RTD", "SAM", "International", "SA"];

function requestForm(onDone, row) {
  const body = `
    ${empBlock()}
    <div class="form-sec">Customer request</div>
    <div class="row g-2">
      <div class="col-12 col-md-6"><label class="form-label small">Customer name *</label><input class="form-control" id="x-cust"></div>
      <div class="col-6 col-md-3"><label class="form-label small">Mobile</label><input class="form-control" id="x-mobile" inputmode="tel"></div>
      <div class="col-6 col-md-3"><label class="form-label small">Date *</label><input class="form-control" type="date" id="x-date" value="${todayKey()}"></div>
      <div class="col-6 col-md-4"><label class="form-label small">Type *</label><select class="form-select" id="x-type">${REQ_TYPES.map((t) => `<option>${esc(t)}</option>`).join("")}</select></div>
      <div class="col-6 col-md-4"><label class="form-label small">Target date</label><input class="form-control" type="date" id="x-target"></div>
      <div class="col-12 col-md-4"><label class="form-label small">Budgetary cost (EGP)</label><input class="form-control" type="number" min="0" step="0.01" id="x-cost"></div>
      <div class="col-12"><label class="form-label small">Description</label><textarea class="form-control" id="x-desc" rows="2" maxlength="800"></textarea></div>
      <div class="col-12">${filesHtml()}</div>
    </div>`;
  modal(`${row ? "Edit" : "Add"} customer request`, body, {
    size: "modal-lg",
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-3" id="x-save">Submit</button>`,
    onMount: (w, api) => {
      if (row) {
        const set = (sel, v) => { const el = $(sel, w); if (el && v != null) el.value = v; };
        set("#rq-emp", row.employeeId || ""); set("#x-cust", row.customerName || ""); set("#x-mobile", row.mobile || "");
        set("#x-date", row.date || ""); set("#x-type", row.type || REQ_TYPES[0]); set("#x-target", row.targetDate || "");
        set("#x-cost", row.amount != null ? row.amount : ""); set("#x-desc", row.description || "");
      }
      $("#x-save", w).onclick = async () => {
        const emp = empOf($("#rq-emp", w).value);
        const cust = ($("#x-cust", w).value || "").trim();
        if (!emp) return toast("Pick an employee", "err");
        if (!cust) return toast("Customer name is required", "err");
        const btn = $("#x-save", w); btn.disabled = true;
        try {
          const files = await readFiles($("#rq-files", w));
          const data = {
            kind: "crequest", employeeId: emp.id, employeeName: emp.name, code: nc(emp.code), team: emp.team || "",
            customerName: cust, mobile: ($("#x-mobile", w).value || "").trim(),
            date: $("#x-date", w).value, type: $("#x-type", w).value,
            targetDate: $("#x-target", w).value || "",
            amount: num($("#x-cost", w).value),
            description: ($("#x-desc", w).value || "").trim(),
            attachments: files.filter((f) => f.data),
          };
          if (row) await updateDoc(doc(db, row.source || COL, row.id), { ...data, updatedAt: serverTimestamp() });
          else await saveReq(data);
          api.close(); toast(row ? "Updated" : "Saved", "ok"); onDone();
        } catch (e) { btn.disabled = false; toast(e.message || String(e), "err"); }
      };
    },
  });
}

function eventForm(onDone, row) {
  const body = `
    ${empBlock()}
    <div class="form-sec">Event</div>
    <div class="row g-2">
      <div class="col-12 col-md-6"><label class="form-label small">Title *</label><input class="form-control" id="x-title"></div>
      <div class="col-6 col-md-3"><label class="form-label small">Event date *</label><input class="form-control" type="date" id="x-date" value="${todayKey()}"></div>
      <div class="col-6 col-md-3"><label class="form-label small">Type *</label><select class="form-select" id="x-type">${EVENT_TYPES.map((t) => `<option>${esc(t)}</option>`).join("")}</select></div>
      <div class="col-6 col-md-3"><label class="form-label small">Target date</label><input class="form-control" type="date" id="x-target"></div>
      <div class="col-6 col-md-2"><label class="form-label small">From</label><input class="form-control" type="time" id="x-from"></div>
      <div class="col-6 col-md-2"><label class="form-label small">To</label><input class="form-control" type="time" id="x-to"></div>
      <div class="col-12 col-md-5"><label class="form-label small">Venue</label><input class="form-control" id="x-venue" placeholder="Hurghada — Sernova hall"></div>
      <div class="col-6 col-md-4"><label class="form-label small">Cost per doctor (EGP)</label><input class="form-control" type="number" min="0" step="0.01" id="x-cpd"></div>
      <div class="col-6 col-md-4"><label class="form-label small">Total cost (EGP)</label><input class="form-control" type="number" min="0" step="0.01" id="x-total" readonly></div>
      <div class="col-12 col-md-4"><label class="form-label small"># invitees</label><input class="form-control" id="x-count" readonly value="0"></div>
      <div class="col-12">${doctorPickerHtml("x-inv")}</div>
      <div class="col-12"><label class="form-label small">Description</label><textarea class="form-control" id="x-desc" rows="2" maxlength="800"></textarea></div>
      <div class="col-12">${filesHtml()}</div>
    </div>`;
  modal(`${row ? "Edit" : "Add"} event`, body, {
    size: "modal-lg",
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-3" id="x-save">Submit</button>`,
    onMount: (w, api) => {
      if (row) {
        const set = (sel, v) => { const el = $(sel, w); if (el && v != null) el.value = v; };
        set("#rq-emp", row.employeeId || ""); set("#x-title", row.title || ""); set("#x-date", row.date || "");
        set("#x-type", row.type || EVENT_TYPES[0]); set("#x-target", row.targetDate || "");
        set("#x-from", row.timeFrom || ""); set("#x-to", row.timeTo || ""); set("#x-venue", row.venue || "");
        set("#x-cpd", row.costPerDoctor != null ? row.costPerDoctor : ""); set("#x-desc", row.description || "");
      }
      const calc = rows => {
        $("#x-count", w).value = rows.length;
        $("#x-total", w).value = (rows.length * num($("#x-cpd", w).value)).toFixed(2);
      };
      const picker = mountDoctorPicker($("[data-doctor-picker]", w), [...state.doctors.values()].filter(d => areaAllowed(d.area)), {
        initialNames: Array.isArray(row?.invitees) ? row.invitees : [], onChange: calc
      });
      const inv = () => picker.values().map(d => d.name);
      $("#x-cpd", w).oninput = () => calc(picker.values());
      $("#x-save", w).onclick = async () => {
        const emp = empOf($("#rq-emp", w).value);
        const title = ($("#x-title", w).value || "").trim();
        if (!emp) return toast("Pick an employee", "err");
        if (!title) return toast("Title is required", "err");
        const per = $("#x-cpd", w);
        if (!per.checkValidity() || inv().length > 150 || num($("#x-total", w).value) > 99999999) return toast("Check the invitee count and event costs.", "err");
        const btn = $("#x-save", w); btn.disabled = true;
        try {
          const files = await readFiles($("#rq-files", w));
          const data = {
            kind: "event", employeeId: emp.id, employeeName: emp.name, code: nc(emp.code), team: emp.team || "",
            title, date: $("#x-date", w).value, type: $("#x-type", w).value,
            targetDate: $("#x-target", w).value || "",
            timeFrom: $("#x-from", w).value || "", timeTo: $("#x-to", w).value || "",
            venue: ($("#x-venue", w).value || "").trim(),
            invitees: inv(), inviteeCount: inv().length,
            costPerDoctor: num($("#x-cpd", w).value), amount: num($("#x-total", w).value),
            description: ($("#x-desc", w).value || "").trim(),
            attachments: files.filter((f) => f.data),
          };
          if (row) await updateDoc(doc(db, row.source || COL, row.id), { ...data, updatedAt: serverTimestamp() });
          else await saveReq(data);
          api.close(); toast(row ? "Updated" : "Saved", "ok"); onDone();
        } catch (e) { btn.disabled = false; toast(e.message || String(e), "err"); }
      };
    },
  });
}

export const requestsPageObj = marketingPage("crequest", "Customer Requests", "Add request", () => [
  { t: "Customer", render: (r) => `<b>${esc(r.customerName || "—")}</b>${r.mobile ? `<div class="hint">${esc(r.mobile)}</div>` : ""}`, val: (r) => S(r.customerName) },
  { t: "Employee", render: (r) => esc(r.employeeName || "—"), val: (r) => S(r.employeeName) },
  { t: "Date", render: (r) => esc(fmtDay(r.date)), val: (r) => S(r.date) },
  { t: "Target date", render: (r) => esc(fmtDay(r.targetDate)), val: (r) => S(r.targetDate) },
  { t: "Cost", cls: "text-end", render: (r) => `<b>${esc(money(r.amount))}</b>`, val: (r) => num(r.amount) },
  { t: "", cls: "text-end", render: (r) => `<div class="rq-act">${attsBtn(r)}${isAdmin() && r.source === COL ? `<button class="btn btn-soft btn-sm" data-edit="${esc(r.rowKey || r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>` : ""}${isAdmin() ? `<button class="btn btn-soft btn-sm rq-rej" data-del="${esc(r.rowKey || r.id)}" title="Delete"><i class="bi bi-trash"></i></button>` : ""}</div>` },
], (onDone, row) => requestForm(onDone, row));

const teamOf = (r) => r.team || ff.employees.find(e => nc(e.code) === nc(r.code))?.team || "";

export const eventsPageObj = marketingPage("event", "Events", "Add event", () => [
  { t: "Title", render: (r) => `<b>${esc(r.title || "—")}</b>${r.venue ? `<div class="hint">${esc(r.venue)}</div>` : ""}`, val: (r) => S(r.title) },
  { t: "Type", render: (r) => `<span class="badge-soft b-secondary">${esc(r.type || "—")}</span>`, val: (r) => S(r.type) },
  { t: "Event date", render: (r) => esc(fmtDay(r.eventDate || r.date)), val: (r) => S(r.eventDate || r.date) },
  { t: "Employee", render: (r) => esc(r.employeeName || "—"), val: (r) => S(r.employeeName) },
  { t: "Team", render: (r) => esc(teamOf(r) || "—"), val: (r) => S(teamOf(r)) },
  { t: "Invitees", cls: "text-end", render: (r) => `<b>${num(r.inviteeCount)}</b>`, val: (r) => num(r.inviteeCount) },
  { t: "Cost/Doctor", cls: "text-end", render: (r) => esc(money(r.costPerDoctor)), val: (r) => num(r.costPerDoctor) },
  { t: "Total cost", cls: "text-end", render: (r) => `<b>${esc(money(r.amount))}</b>`, val: (r) => num(r.amount) },
  { t: "", cls: "text-end", render: (r) => `<div class="rq-act">${attsBtn(r)}${isAdmin() && r.source === COL ? `<button class="btn btn-soft btn-sm" data-edit="${esc(r.rowKey || r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>` : ""}${isAdmin() ? `<button class="btn btn-soft btn-sm rq-rej" data-del="${esc(r.rowKey || r.id)}" title="Delete"><i class="bi bi-trash"></i></button>` : ""}</div>` },
], (onDone, row) => eventForm(onDone, row));

// إعادة الرسم لما سجلات Field Force توصل
onFF(() => {});
