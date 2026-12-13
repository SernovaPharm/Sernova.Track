import { setupMapStyle } from "./shared-map-style.js";
import { ensureLeaflet } from "./shared-libs.js";
import { namedRepMarker } from "./shared-visit-tracking.js";
import { dateLoc, t } from "./shared-i18n.js";
import { modal, locBadge, toast } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, mapsLink, toDate } from "./shared-utils.js";
import { VISIT_KIND, VISIT_TYPE, LOC_STATUS, REVIEW_STATUS } from "./shared-constants.js";
import { state, reviewVisit, errText } from "./dash-data.js";
import { riskForVisit, visitSource, fakeAppOf, fakeProviderOf, riskWhy } from "./shared-risk.js";
import { printReport, kvPart, exportParts } from "./shared-reportkit.js";
import { L } from "./dash-common.js";

const en = (english, arabic) => L(arabic, english);
const ini = s => (s || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");

export function visitDetail(v, onDone) {
  const doc = state.doctors.get(v.doctorId), ref = doc?.refLocation;
  const risk = v._risk || riskForVisit(v, state.visits || [], ref);
  const flagged = risk.level === "suspect" || risk.level === "check";
  const rvNow = v.review && REVIEW_STATUS[v.review.status]
    ? `<span class="badge-soft ${v.review.status === "approved" ? "b-success" : v.review.status === "rejected" ? "b-danger" : "b-gold"}">${esc(REVIEW_STATUS[v.review.status])}${v.review.byName ? " · " + esc(v.review.byName) : ""}</span>` : "";
  const riskBanner = flagged
    ? `<div class="risk-banner${risk.level === "check" ? " warn" : ""}">
        <div class="rb-h"><i class="bi bi-exclamation-triangle-fill"></i> ${risk.level === "suspect" ? 'Visit location flagged for review <span dir="ltr">· Fake GPS visit</span>' : "Visit location needs review"}<span class="risk-score">Risk score ${risk.score} out of 100</span></div>
        ${fakeAppOf(v) ? `<div class="risk-app"><i class="bi bi-phone ms-1"></i> App: <b>${esc(fakeAppOf(v))}</b>${fakeProviderOf(v) ? ` · Provider: ${esc(fakeProviderOf(v))}` : ""}</div>` : ""}
        <ul>${(risk.flags || []).map(f => `<li>${esc(f.label)}</li>`).join("")}</ul>
        ${riskWhy(risk, v) && !(risk.flags || []).some(f => f.label === riskWhy(risk, v)) ? `<div class="risk-why">${esc(riskWhy(risk, v))}</div>` : ""}
        <div class="risk-note"><i class="bi bi-info-circle ms-1"></i> These signs are not proof. Check with the rep before deciding.</div>
        ${rvNow ? `<div class="risk-meta">${rvNow}${v.review.at ? `<span>${toDate(v.review.at).toLocaleString(dateLoc())}</span>` : ""}</div>` : ""}
      </div>`
    : risk.level === "unknown"
      ? `<div class="risk-banner info"><div class="rb-h"><i class="bi bi-info-circle"></i> No detailed location data for this visit</div><div class="risk-note">This visit predates the location checks. Altitude, speed and GPS fix time are unavailable. The distance from the clinic is shown below.</div></div>`
      : (rvNow ? `<div class="mb-3">${rvNow}</div>` : "");
  const attempts = v.attempts || 1;
  const gpsTxt = en(`${v.accuracy} m (${attempts} ${attempts === 1 ? "attempt" : "attempts"})`, `${v.accuracy} m${attempts} ${attempts >= 3 && attempts <= 10 ? "attempts" : "attempt"})`);
  const limit = en(`limit ${v.radius || 150} m`, `limit ${v.radius || 150} m`);
  const rows = [
    ["Rep", v.repName],
    ["Rep code", v.repCode || "—"],
    ["Doctor", v.doctorName + (v.specialty ? " (" + v.specialty + ")" : "")],
    ["Area", v.area],
    ["Address", v.address || "—"],
    ["Visit type", (VISIT_TYPE[v.visitType] || VISIT_TYPE.single) + (v.visitType === "double" ? (v.withManager ? en(" · With manager: ", " · with manager: ") + v.withManager : "") : "")],
    ["Visit status", VISIT_KIND[v.kind] || ""],
    ["Date & time", `${fmtShortDate(v.dayKey)} ${fmtTime(v.deviceTime)}`],
    ["Server time", v.serverTime ? toDate(v.serverTime).toLocaleString(dateLoc()) : "—"],
    ...(LOC_STATUS[v.locationStatus]?.label ? [["Location status", LOC_STATUS[v.locationStatus].label]] : []),
    ["Location risk", risk.level === "unknown" ? "No location data" : `${risk.label}${risk.score ? ` — score ${risk.score} out of 100` : ""}`],
    ["Distance from clinic", `${fmtDist(v.refDistance)} (${limit})`],
    ["Recorded by", visitSource(v).label + (v.geo && v.geo.mock && v.geo.mock.model ? ` — ${v.geo.mock.model}` : "")],
    ...(v.geo && v.geo.mock ? [["Location-changer apps", (v.geo.mock.apps || []).length ? (v.geo.mock.apps || []).join(", ") : "None recorded"]] : []),
    ["GPS accuracy", gpsTxt + (v.lowAccuracy ? en(" · Low accuracy", " · weak accuracy") : "")],
    ["Latitude / Longitude", `${v.lat}, ${v.lng}`],
    ["Products", (v.products || []).join(", ") || "—"],
    ["Samples", (v.samples || []).join(", ") || "—"],
    ["Notes", v.notes]
  ];

  modal("Visit details", `
    ${riskBanner}
    <div class="kd-visit mb-3">
      <div class="kd-visit-line">
        <span class="kd-tag kd-tag-rep"><i class="bi bi-person-badge"></i>${esc(t("Rep"))}</span>
        <span class="kd-av kd-av-rep" data-nt>${esc(ini(v.repName))}</span>
        <b class="kd-nm">${esc(v.repName)}</b>
        <span class="kd-when">${esc(fmtShortDate(v.dayKey))} · ${fmtTime(v.deviceTime)}</span>
      </div>
      <div class="kd-visit-line">
        <span class="kd-tag kd-tag-doc"><i class="bi bi-person-vcard"></i>${esc(t("Doctor"))}</span>
        <span class="kd-av kd-av-doc" data-nt>${esc(ini(v.doctorName))}</span>
        <b class="kd-nm">${esc(v.doctorName)}</b>
        <span class="kd-sub2">${esc([v.specialty, v.area].filter(Boolean).join(" · "))}</span>
      </div>
      <div class="kd-visit-foot">
        ${locBadge(v)} <span class="badge-soft b-navy">${esc(VISIT_KIND[v.kind] || "")}</span>
        <span class="badge-soft b-gold">${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" && v.withManager ? en(" with ", " with ") + esc(v.withManager) : ""}</span>
      </div>
    </div>
    <div class="row g-3"><div class="col-md-6"><table class="table table-sm"><tbody>
      <tr><th>Rep</th><td>${esc(v.repName)}</td></tr><tr><th>Doctor</th><td>${esc(v.doctorName)} ${v.specialty ? "(" + esc(v.specialty) + ")" : ""}</td></tr>
      <tr><th>Area</th><td>${esc(v.area)}</td></tr><tr><th>Visit type</th><td>${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" ? (v.withManager ? en(" · With manager: ", " · with manager: ") + esc(v.withManager) : "") : ""}</td></tr><tr><th>Date & time</th><td>${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}</td></tr>
      <tr><th>Server time</th><td>${v.serverTime ? toDate(v.serverTime).toLocaleString(dateLoc()) : "—"}</td></tr>
      <tr><th>Distance from clinic</th><td>${fmtDist(v.refDistance)} (${limit})</td></tr><tr><th>GPS accuracy</th><td>${esc(gpsTxt)}${v.lowAccuracy ? ' <span class="badge-soft b-gold">Low accuracy</span>' : ""}</td></tr>
      <tr><th>Products</th><td>${esc((v.products || []).join(", ") || "—")}</td></tr><tr><th>Samples</th><td>${esc((v.samples || []).join(", ") || "—")}</td></tr>
      <tr><th>Notes</th><td>${esc(v.notes)}</td></tr></tbody></table>
      ${mapsLink(v.lat, v.lng) ? `<button type="button" class="btn btn-navy w-100" data-vd-view-map><i class="bi bi-geo-alt" aria-hidden="true"></i> View on Sernova map</button>
      <a class="btn btn-link btn-sm" target="_blank" rel="noopener" href="${esc(mapsLink(v.lat, v.lng))}">Open in Google Maps</a>` : ""}</div>
      <div class="col-md-6"><div id="vd-map" tabindex="-1" aria-label="Recorded visit on the Sernova map" style="height:300px;border-radius:14px"></div></div></div>`,
    {
      size: "modal-xl",
      footer: `${flagged ? `<button class="btn btn-soft" id="vd-confirm"><i class="bi bi-geo-alt ms-1"></i> Confirm location</button>
               <button class="btn btn-gold" id="vd-approve"><i class="bi bi-check2-circle ms-1"></i> Approve visit</button>` : ""}
               <button class="btn btn-soft" id="vd-print"><i class="bi bi-printer ms-1"></i> ${esc(t("Print / PDF"))}</button>
               <button class="btn btn-navy" id="vd-xls"><i class="bi bi-file-earmark-excel ms-1"></i> ${esc(t("Export Excel"))}</button>`,
      onMount: w => {
        const doReview = async (st) => {
          const b = w.querySelector(st === "approved" ? "#vd-approve" : "#vd-confirm");
          if (b) { b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span>'; }
          try {
            await reviewVisit(v.id, st);
            toast(st === "approved" ? "Visit approved" : "Location confirmed", "ok");
            const inst = window.bootstrap?.Modal.getInstance(w); if (inst) inst.hide();
            if (onDone) onDone();
          } catch (e) {
            toast(errText(e), "err");
            if (b) { b.disabled = false; b.innerHTML = st === "approved" ? "Approve visit" : "Confirm location"; }
          }
        };
        const bc = w.querySelector("#vd-confirm"), ba = w.querySelector("#vd-approve");
        if (bc) bc.onclick = () => doReview("confirmed");
        if (ba) ba.onclick = () => doReview("approved");
        w.querySelector("[data-vd-view-map]")?.addEventListener("click", () => {
          const box = w.querySelector("#vd-map"); box.scrollIntoView({ block: "nearest" }); box.focus({ preventScroll: true });
        });
        const part = kvPart("Visit data", rows);
        w.querySelector("#vd-print").onclick = () => printReport({ title: "Visit details", sub: `${v.doctorName} · ${fmtShortDate(v.dayKey)} ${fmtTime(v.deviceTime)}`, meta: [L(`Rep: ${v.repName}`, `Rep: ${v.repName}`), v.area || ""], parts: [part], brand: state.branding });
        w.querySelector("#vd-xls").onclick = () => exportOne(v, rows);
        w.addEventListener("shown.bs.modal", async () => {
          const box = w.querySelector("#vd-map");
          if (!Number.isFinite(v.lat) || !Number.isFinite(v.lng)) { box.textContent = "No visit location was recorded."; return; }
          const ready = await ensureLeaflet();
          if (!box.isConnected || !w.classList.contains("show")) return;
          if (!ready || !window.L) { box.textContent = "The map could not load."; return; }
          const Leaflet = window.L;
          const m = Leaflet.map(box).setView([v.lat, v.lng], 16);
          const col = v.locationStatus === "mismatch" ? "#C62F3E" : v.locationStatus === "reference" ? "#C9A24B" : "#1E8E5A";
          const pts = [[v.lat, v.lng]];
          let mark;
          setupMapStyle(Leaflet, m, w, { draw: style => { mark?.remove(); mark = namedRepMarker(Leaflet, [v.lat, v.lng], v.repName || state.reps.get(v.repId)?.name || "Rep", { shape: style.rep, names: style.names }).addTo(m); } });
          Leaflet.circle([v.lat, v.lng], { radius: Number.isFinite(v.accuracy) ? v.accuracy : 0, color: col, weight: 1, fillOpacity: .08 }).addTo(m);
          if (ref && v.locationStatus !== "reference") {
            pts.push([ref.lat, ref.lng]);
            Leaflet.circleMarker([ref.lat, ref.lng], { radius: 9, color: "#fff", weight: 2, fillColor: "#C9A24B", fillOpacity: 1 }).addTo(m).bindPopup("Clinic reference location");
            Leaflet.circle([ref.lat, ref.lng], { radius: v.radius || 150, color: "#C9A24B", dashArray: "5", fillOpacity: .05 }).addTo(m);
            Leaflet.polyline(pts, { color: "#888", dashArray: "4" }).addTo(m);
          }
          if (pts.length > 1) m.fitBounds(pts, { padding: [40, 40] });
          m.invalidateSize();
          w.addEventListener("hidden.bs.modal", () => m.remove(), { once: true });
        });
      }
    });
}

function exportOne(v, rows) {
  return exportParts({ filename: `visit-${v.doctorName}-${v.dayKey}.xlsx`, parts: [{ name: "Visit", headers: ["Item", "Value"], rows }] });
}
