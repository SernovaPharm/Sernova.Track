import { setupMapStyle } from "./shared-map-style.js";
import { db } from "./shared-firebase-config.js";
import { collection, doc, setDoc, serverTimestamp } from "./shared-fb.js";
import { state, authErrorText, subscribe } from "./rep-data.js";
import { $, openSheet, toast } from "./rep-ui.js";
import { dayKeyOf, esc } from "./shared-utils.js";
import { REQUEST_COLLECTION, LEAVE_TYPES, TIME_TYPES, EXPENSE_TYPES, REQUEST_TYPES, EVENT_TYPES, readRequestFiles, pointOf } from "./shared-work-requests.js";
import { doctorPickerHtml, mountDoctorPicker } from "./shared-doctor-picker.js";
import { ensureLeaflet } from "./shared-libs.js";

export const WORK_FORMS = [["leave", "Leaves"], ["timeoff", "Time Off Territory"], ["expense", "Expenses"], ["carexpense", "Car Expenses"], ["crequest", "Customer Request"], ["event", "Events"]];
const pick = (id, label, opts, attrs = "") => control(id, label, `<select class="form-select" id="${id}" ${attrs}>${opts}</select>`);
const options = (values) => values.map(x => `<option>${esc(x)}</option>`).join("");
const control = (id, label, html) => `<div><label class="form-label mb-1" for="${id}">${label}</label>${html}</div>`;
const text = (id, label, opts = "") => control(id, label, `<input class="form-control" id="${id}" ${opts}>`);
const date = (id, label, def = "") => text(id, label, `type="date" value="${def}" required`);
const money = (id, label, req = "") => text(id, label, `type="number" min="0" max="99999999" step="0.01" ${req}`);
const point = (id, label) => control(id, label, `<div class="d-flex gap-2"><input class="form-control" id="${id}" required readonly><button type="button" class="btn btn-soft" data-map-point="${id}">Map</button></div>`);

export function openWorkRequest(kind, enabled = () => true) {
  const name = WORK_FORMS.find(([k]) => k === kind)?.[1];
  if (!name || !state.uid || !state.repId || !enabled()) return;
  const today = dayKeyOf();
  const doctors = [...state.doctors.values()].sort((a, b) => a.name.localeCompare(b.name));
  const doctorOptions = doctors.map(d => `<option value="${esc(d.id)}">${esc(d.name)}${d.area ? ` (${esc(d.area)})` : ""}</option>`).join("");
  const desc = control("wr-desc", "Description", '<textarea class="form-control" id="wr-desc" rows="2" maxlength="600"></textarea>');
  const files = control("wr-files", ["carexpense", "event"].includes(kind) ? "Attachment" : "Attachments", `<input class="form-control" type="file" id="wr-files" ${["carexpense", "event"].includes(kind) ? "" : "multiple"} accept="image/jpeg,image/png,image/webp,application/pdf"><small class="text-secondary">${["carexpense", "event"].includes(kind) ? "A photo or a PDF, up to 225 KiB (photos are resized automatically)." : "Up to 3 files: photos or PDFs, 225 KiB each (photos are resized automatically)."}</small><small class="d-block mt-1" id="wr-file-status" role="status"></small>`);
  const absence = kind === "leave" || kind === "timeoff";
  let fields;
  if (absence) fields = pick("wr-type", "Type *", options(kind === "leave" ? LEAVE_TYPES : TIME_TYPES)) + desc + `<div class="work-pair">${date("wr-start", "Start Date *", today)}${date("wr-end", "End Date *", today)}${pick("wr-ss", "Start shift", options(["AM", "PM"]))}${pick("wr-es", "End shift", options(["AM", "PM"]))}</div>`;
  if (kind === "expense") fields = date("wr-date", "Date *", today) + pick("wr-type", "Type *", options(EXPENSE_TYPES)) + desc + money("wr-cost", "Amount (EGP) *", "required");
  if (kind === "carexpense") fields = date("wr-date", "Date *", today) + desc + point("wr-from", "From *") + point("wr-to", "To *") + text("wr-km", "Distance (km) *", 'type="number" min="0" max="999999" step="0.01" required') + money("wr-cost", "Total Cost (EGP) *", "required");
  if (kind === "crequest") fields = pick("wr-doctor", "Customer Name *", '<option value="">Select a doctor</option>' + doctorOptions, "required") + date("wr-date", "Date *", today) + pick("wr-type", "Type", options(REQUEST_TYPES)) + text("wr-mobile", "Mobile", 'type="tel" maxlength="40"') + desc + text("wr-target", "Target Date", 'type="date"') + money("wr-cost", "Budgetary Cost (EGP)");
  if (kind === "event") fields = date("wr-date", "Date *", today) + text("wr-title", "Title *", 'required maxlength="160"') + pick("wr-type", "Type", options(EVENT_TYPES)) + date("wr-target", "Event Date *") + text("wr-time", "Event Time", 'type="time"') + desc + text("wr-venue", "Venue", 'maxlength="160"') + doctorPickerHtml("wr-invitees") + text("wr-count", "Number of invitees", 'value="0" readonly') + money("wr-per", "Cost per Doctor (EGP)") + money("wr-cost", "Total Cost (EGP)", "readonly");
  openSheet(`<h5 class="mb-3">${name}</h5><form class="work-request-form">${fields}${files}<div class="d-flex gap-2"><button type="button" class="btn btn-soft flex-fill" data-close>Cancel</button><button class="btn btn-gold flex-fill" type="submit">Submit</button></div></form><div id="wr-mine" class="work-mine"></div>`, (sheet, close) => {
    // طلباتي بقت live: أي اعتماد/رفض من المدير يظهر هنا فورًا بدون تحديث
    const mineBox = $("#wr-mine", sheet);
    const paintMine = () => {
      if (!mineBox || !mineBox.isConnected) return;
      const mine = (state.requests || []).filter(r => r.kind === kind).slice(0, 6);
      if (!mine.length) { mineBox.innerHTML = ""; return; }
      const badge = st => st === "approved" ? `<span class="badge-soft b-success">Approved</span>` : st === "rejected" ? `<span class="badge-soft b-danger">Rejected</span>` : `<span class="badge-soft b-gold">Pending</span>`;
      mineBox.innerHTML = `<div class="work-mine-h">My recent ${esc(String(name).toLowerCase())}</div>${mine.map(r => {
        const when = r.from ? `${esc(r.from)}${r.to && r.to !== r.from ? ` → ${esc(r.to)}` : ""}${r.startShift ? ` · ${esc(r.startShift)}–${esc(r.endShift || "")}` : ""}` : esc(r.date || "");
        return `<div class="work-mine-row"><div><b>${esc(r.type || name)}</b><small>${when}</small></div>${badge(r.status)}</div>`;
      }).join("")}`;
    };
    paintMine();
    const unMine = subscribe(paintMine);
    const watcher = new MutationObserver(() => { if (!sheet.isConnected) { try { unMine(); } catch (e) {} watcher.disconnect(); } });
    try { watcher.observe(document.body, { childList: true }); } catch (e) {}
    const form = $("form", sheet);
    const val = id => $(`#wr-${id}`, form)?.value.trim() || "";
    let invitees;
    if (kind === "event") {
      const compute = rows => {
        $("#wr-count", form).value = rows.length;
        $("#wr-cost", form).value = (rows.length * Number(val("per"))).toFixed(2);
      };
      invitees = mountDoctorPicker($("[data-doctor-picker]", form), doctors, { onChange: compute });
      $("#wr-per", form).oninput = () => compute(invitees.values());
    }
    const selected = () => invitees?.values() || [];
    if (kind === "leave" || kind === "timeoff") $("#wr-es", form).value = "PM";
    if (kind === "crequest") $("#wr-doctor", form).onchange = () => { $("#wr-mobile", form).value = state.doctors.get(val("doctor"))?.phone || ""; };
    form.querySelectorAll("[data-map-point]").forEach(b => b.onclick = () => {
      const input = $(`#${b.dataset.mapPoint}`, form);
      openExpensePoint(b.dataset.mapPoint === "wr-from" ? "trip start" : "trip end", input.value, value => { input.value = value; });
    });
    const fileInput = $("#wr-files", form), fileStatus = $("#wr-file-status", form);
    let preparation = Promise.resolve([]);
    fileInput.onchange = () => {
      fileStatus.textContent = fileInput.files.length ? "Preparing attachments…" : "";
      const ticket = readRequestFiles(fileInput); preparation = ticket;
      ticket.then(files => { if (ticket === preparation) fileStatus.textContent = files.map(f => `${f.name}: ${Math.ceil(f.size / 1024)} KiB ready`).join(" · "); }, e => { if (ticket === preparation) fileStatus.textContent = e.message; });
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!enabled()) { close(); return toast("This section is no longer available.", "err"); }
      const submit = form.querySelector('[type="submit"]');
      if (!state.uid || !state.repId || !state.rep || !navigator.onLine || submit.disabled) return toast("Connect to the internet and sign in again if needed.", "err");
      if (absence && (val("start") > val("end") || (val("start") === val("end") && val("ss") === "PM" && val("es") === "AM"))) return toast("End must not be before start.", "err");
      if (kind === "carexpense" && (!val("from") || !val("to"))) return toast("Select both trip points on the map.", "err");
      const customer = state.doctors.get(val("doctor"));
      if (kind === "crequest" && !customer) return toast("Choose a doctor from your list.", "err");
      if (kind === "event" && !val("title")) return toast("Enter the title.", "err");
      if (kind === "event" && Number(val("cost")) > 99999999) return toast("Total cost exceeds the allowed amount.", "err");
      if (kind === "event" && selected().length > 150) return toast("Select 150 invitees or fewer.", "err");
      const rep = state.rep, uid = state.uid, repId = state.repId;
      submit.disabled = true;
      try {
        let selection = preparation;
        let attachments = await selection;
        while (preparation !== selection) { selection = preparation; attachments = await selection; }
        if (!enabled()) throw new Error("This section is no longer available.");
        if (uid !== state.uid || repId !== state.repId) throw new Error("Sign in again before submitting.");
        const dateKey = val("date"), start = val("start"), end = val("end"), description = val("desc");
        const rec = { kind, repId, code: rep.code, employeeName: rep.name, createdBy: uid, createdAt: serverTimestamp(), description, attachments };
        if (["leave", "timeoff", "expense"].includes(kind)) rec.status = "pending";
        if (absence) Object.assign(rec, { type: val("type"), from: start, to: end, startShift: val("ss"), endShift: val("es") });
        if (kind === "expense") Object.assign(rec, { date: dateKey, type: val("type"), amount: Number(val("cost")) });
        if (kind === "carexpense") {
          Object.assign(rec, { date: dateKey, from: val("from"), to: val("to"), km: Number(val("km")), amount: Number(val("cost")) });
          // النقاط كأرقام كمان عشان الخريطة عند المدير تقراها بسهولة
          const fp = pointOf(val("from")), tp = pointOf(val("to"));
          if (fp) Object.assign(rec, { fromLat: fp.lat, fromLng: fp.lng });
          if (tp) Object.assign(rec, { toLat: tp.lat, toLng: tp.lng });
        }
        if (kind === "crequest") Object.assign(rec, { date: dateKey, type: val("type"), customerId: customer.id, customerName: customer.name, mobile: val("mobile"), targetDate: val("target"), amount: Number(val("cost")) });
        if (kind === "event") Object.assign(rec, { date: dateKey, title: val("title"), type: val("type"), eventDate: val("target"), timeFrom: val("time"), venue: val("venue"), invitees: selected().map(d => d.name), inviteeCount: selected().length, costPerDoctor: Number(val("per")), amount: Number(val("cost")) });
        await setDoc(doc(collection(db, REQUEST_COLLECTION)), rec);
        close(); toast(attachments.length ? `Submitted · ${attachments.map(f => `${Math.ceil(f.size / 1024)} KiB`).join(" + ")} attached` : "Submitted", "ok");
      } catch (e) { submit.disabled = false; toast(authErrorText(e), "err"); }
    };
  });
}

function openExpensePoint(title, previous, onPick) {
  openSheet(`<h5 class="mb-2">Choose ${title}</h5>
    <div class="work-point-map" aria-label="Choose a map location"></div>
    <div class="work-point-meta">
      <div><div class="work-point-label">Point to save</div><output class="work-point-coords" data-point-coords dir="ltr">No point selected</output></div>
      <button type="button" class="btn btn-soft work-point-locate" data-point-locate><i class="bi bi-crosshair" aria-hidden="true"></i> Use my location</button>
    </div>
    <div class="row g-2 mb-2">
      <div class="col-6"><label class="form-label small" for="wp-lat">Latitude</label><input class="form-control" id="wp-lat" inputmode="decimal" placeholder="27.257900"></div>
      <div class="col-6"><label class="form-label small" for="wp-lng">Longitude</label><input class="form-control" id="wp-lng" inputmode="decimal" placeholder="33.811600"></div>
    </div>
    <p class="small mb-2 work-point-status" role="status" data-point-help>Finding your location…</p>
    <p class="small mb-2 work-point-status" role="status" data-point-tiles hidden>Map tiles could not load. Check your connection before choosing a point visually.</p>
    <div class="d-flex gap-2"><button type="button" class="btn btn-soft flex-fill" data-close>Cancel</button><button type="button" class="btn btn-gold flex-fill" disabled data-use>Use point</button></div>`, (sheet, close) => {
    const box = $(".work-point-map", sheet), help = $("[data-point-help]", sheet), coords = $("[data-point-coords]", sheet);
    const locateButton = $("[data-point-locate]", sheet), use = $("[data-use]", sheet), mapStatus = $("[data-point-tiles]", sheet);
    const [lat, lng] = previous.split(",").map(v => v.trim() === "" ? NaN : Number(v));
    let selected = previous && Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180 ? [lat, lng] : null;
    let map, L, pin, accuracyCircle, gpsDot, fix, deadline, request = 0, manual = 0, mapError = false, manualAtFix = 0, centerOnFix = false;
    const pinText = "Tap the map or drag the pin to adjust.";
    let mapStyle = { visit: "circle", color: "#1755af" };
    const pointIcon = () => {
      const color = mapStyle.color;
      const glyph = mapStyle.visit === "diamond" ? '<path d="M17 2 33 18 17 35 1 18Z"/>' : mapStyle.visit === "rounded" ? '<rect x="2" y="2" width="30" height="32" rx="7"/>' : '<circle cx="17" cy="18" r="15"/>';
      return L.divIcon({ className: "work-point-marker", iconSize: [34, 36], iconAnchor: [17, 18], html: `<svg viewBox="0 0 34 36" width="34" height="36" aria-hidden="true"><g fill="${color}" stroke="#fff" stroke-width="2">${glyph}</g><circle cx="17" cy="18" r="4" fill="#fff"/></svg>` });
    };
    const latIn = $("#wp-lat", sheet), lngIn = $("#wp-lng", sheet);
    const renderSelected = () => {
      coords.textContent = selected ? selected.map(n => n.toFixed(6)).join(", ") : "No point selected";
      use.disabled = !selected;
      if (selected && latIn && lngIn) { latIn.value = selected[0].toFixed(6); lngIn.value = selected[1].toFixed(6); }
      if (!map || !selected) return;
      if (pin) { pin.setLatLng(selected); return; }
      pin = L.marker(selected, { icon: pointIcon(), draggable: true, title: "Selected point", alt: "Selected point", zIndexOffset: 500 }).addTo(map);
      pin.on("dragend", () => updateFromMap(pin.getLatLng()));
    };
    const updateFromMap = ll => {
      const p = ll.wrap(); manual++; selected = [p.lat, p.lng]; renderSelected();
    };
    const renderFix = (center = false) => {
      if (!map || !fix) return;
      const [a, o, radius] = fix;
      if (accuracyCircle) accuracyCircle.remove();
      if (gpsDot) gpsDot.remove();
      if (radius > 0) accuracyCircle = L.circle([a, o], { radius, color: "#125BC4", fillColor: "#4389EB", weight: 2, fillOpacity: .18, interactive: false }).addTo(map);
      gpsDot = L.circleMarker([a, o], { radius: 5, color: "#fff", weight: 2, fillColor: "#125BC4", fillOpacity: 1, interactive: false }).addTo(map);
      if (center) map.setView([a, o], radius > 250 ? 15 : 17, { animate: false });
    };
    const locate = (explicit = false) => {
      clearTimeout(deadline);
      const id = ++request, editedAtStart = manual;
      locateButton.disabled = true; help.textContent = "Finding your location…";
      const finish = (p, error) => {
        if (!box.isConnected || id !== request) return;
        request++; clearTimeout(deadline); locateButton.disabled = false;
        if (!p) {
          help.textContent = `${error === 1 ? "Location permission is off. Allow location for this app or site, then retry." : "Could not get your location. Turn on Location and retry."}${mapError ? "" : " You can also select a point on the map."}`;
          return;
        }
        const { latitude: a, longitude: o, accuracy } = p.coords;
        fix = [a, o, Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 0];
        const untouched = manual === editedAtStart;
        manualAtFix = manual; centerOnFix = untouched && (!previous || explicit);
        if (untouched && (!selected || explicit)) selected = [a, o];
        renderFix(centerOnFix); renderSelected();
        const metres = fix[2] > 0 ? ` (±${Math.max(1, Math.round(fix[2]))} m)` : "";
        help.textContent = `Current location found${metres}.${mapError ? "" : ` ${pinText}`}`;
      };
      if (!navigator.geolocation) { finish(null, 2); return; }
      deadline = setTimeout(() => finish(null, 3), 8500);
      try {
        navigator.geolocation.getCurrentPosition(p => finish(p), e => finish(null, e.code), { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });
      } catch (e) { finish(null, 2); }
    };
    const cleanup = new MutationObserver(() => { if (!box.isConnected) { cleanup.disconnect(); clearTimeout(deadline); map?.remove(); } });
    cleanup.observe(sheet.parentElement.parentElement, { childList: true });
    // كتابة الإحداثيات يدويًا (لو الماب مش متاح أو عنده أرقام جاهزة)
    const readManual = () => {
      const a = latIn && latIn.value.trim() !== "" ? Number(latIn.value) : NaN;
      const o = lngIn && lngIn.value.trim() !== "" ? Number(lngIn.value) : NaN;
      if (!Number.isFinite(a) || !Number.isFinite(o) || Math.abs(a) > 90 || Math.abs(o) > 180) return;
      manual++; selected = [a, o]; renderSelected();
      if (map) { map.setView(selected, Math.max(map.getZoom(), 15)); if (pin) pin.setLatLng(selected); }
    };
    if (latIn) latIn.onchange = readManual;
    if (lngIn) lngIn.onchange = readManual;
    locateButton.onclick = () => locate(true);
    use.onclick = () => { if (selected) { onPick(selected.map(n => n.toFixed(6)).join(", ")); close(); } };
    renderSelected(); locate();
    ensureLeaflet().then(ready => {
      if (!box.isConnected) return;
      if (!ready || !window.L) { mapError = true; mapStatus.hidden = false; mapStatus.textContent = "Map unavailable. If location is available, you can still use its coordinates."; return; }
      L = window.L;
      map = L.map(box, { scrollWheelZoom: false, maxZoom: 19 }).setView(selected || [26.7, 30.3], selected ? 17 : 6);
      setupMapStyle(L, map, sheet, { draw: style => { mapStyle = style; if (pin) pin.setIcon(pointIcon()); },
        onError: message => { mapStatus.hidden = false; mapStatus.textContent = message || "Map tiles could not load. Check your connection."; },
        onReady: () => { mapStatus.hidden = true; }
      });
      map.on("click", e => updateFromMap(e.latlng));
      renderFix(centerOnFix && manual === manualAtFix); renderSelected();
      requestAnimationFrame(() => { if (box.isConnected) map.invalidateSize({ pan: false }); });
    });
  });
}
