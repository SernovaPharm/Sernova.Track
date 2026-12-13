import { ensureLeaflet } from "./shared-libs.js";
import { setupMapStyle } from "./shared-map-style.js";
import { namedRepMarker } from "./shared-visit-tracking.js";
import { state, can } from "./dash-data.js";
import { modal, toast } from "./dash-ui.js";
import { esc, toDate, validDayKey, stripDr, mapsLink } from "./shared-utils.js";
import { exportParts, printReport } from "./shared-reportkit.js";
import { visitSource, riskForVisit, fakeAppOf, fakeProviderOf, riskWhy } from "./shared-risk.js";

const kinds = { planned: "Planned", unplanned: "Unplanned", late: "Late planned visit" };
const locations = { matched: "Matches reference", mismatch: "Outside reference area", reference: "Reference point recorded", missing: "No location recorded" };
const val = v => v || "—";
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });
const chip = (cls, icon, label) => `<span class="track-detail-chip ${cls}"><i class="bi ${icon}" aria-hidden="true"></i>${esc(label)}</span>`;
const item = ([label, value]) => `<div><dt>${esc(label)}</dt><dd dir="auto" data-nt>${esc(value)}</dd></div>`;

export function openMapVisitDetails(visit, number, origin) {
  if (!visit || document.querySelector(".track-visit-detail-modal.show")) return;
  const doctor = state.doctors.get(visit.doctorId);
  const repName = val(visit.repName || state.reps.get(visit.repId)?.name), doctorName = val(stripDr(visit.doctorName || doctor?.name || ""));
  const address = [...new Set([visit.area || doctor?.area, visit.address || doctor?.address].filter(Boolean))].join(" · ");
  const double = visit.visitType === "double", companion = double ? visit.withManager : "";
  const date = validDayKey(visit.dayKey) ? dateFmt.format(new Date(`${visit.dayKey}T12:00:00`)) : "—";
  const timestamp = toDate(visit.deviceTime) || toDate(visit.serverTime);
  const time = timestamp ? timeFmt.format(timestamp) : "—";
  const source = visitSource(visit), platform = visit.platform || {}, version = visit.geo?.mock?.appVer;
  const app = source.app ? ["Android app", version].filter(Boolean).join(" · ") : platform.type === "android" ? "Android browser" : platform.type === "ios" ? "iPhone browser" : platform.type || platform.desc ? "Web browser" : "—";
  const products = Array.isArray(visit.products) ? visit.products.filter(Boolean) : [];
  const summary = [["Visit time", time], ["Location reference", locations[visit.locationStatus] || "—"], ["Visit type", kinds[visit.kind] || "—"]];
  const device = visit.geo?.mock?.model;
  const server = toDate(visit.serverTime), sec = new Intl.DateTimeFormat("en-GB", { day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit" });
  const distance = visit.refDistance ?? visit.distance;
  const limit = Number.isFinite(visit.radius) ? visit.radius : 150;
  const attempts = Number.isFinite(visit.attempts) && visit.attempts > 0 ? ` (${visit.attempts} ${visit.attempts === 1 ? "attempt" : "attempts"})` : "";
  const detailType = double ? `Double · With manager: ${val(companion)}` : "Single";
  const fields = [["Area", val(visit.area)], ["Visit type", detailType], ["Date", date], ["Server time", server ? sec.format(server) : "—"], ["App / device", device ? `${app} · ${device}` : app], ["Distance from clinic", `${Number.isFinite(distance) ? Math.round(distance) + " m" : "—"} (limit ${limit} m)`], ["GPS accuracy", Number.isFinite(visit.accuracy) ? `${visit.accuracy} m${attempts}` : "—"], ["Products", products.join(", ") || "—"], ["Samples", Array.isArray(visit.samples) ? visit.samples.filter(Boolean).join(", ") || "—" : "—"], ["Notes", val(visit.notes)]];
  const pairs = [["Visit number", Number.isFinite(number) ? String(number) : "—"], ["Rep", repName], ["Doctor", doctorName], ["Area / street", val(address)], ...summary, ...fields.map(([k,v]) => [k === "Visit type" ? "Single / double" : k,v])];
  const book = { name: "Visit details", headers: pairs.map(([label]) => label), rows: [pairs.map(([, value]) => value)] };
  const googleLink = mapsLink(visit.lat, visit.lng);
  const allowed = { print: can("actions", "print"), export: can("actions", "export") };
  const api = modal("Location details", `<article class="track-details" lang="en" dir="ltr">
    <div class="track-detail-hero"><span class="track-detail-num"><strong>${Number.isFinite(number) ? number : "—"}</strong><small>Visit</small></span>
      <div class="track-detail-person">
        <div>${chip("rep", "bi-person-badge", "Rep")} <strong dir="auto" data-nt>${esc(repName)}</strong>${double ? chip("double", "bi-people", "Double visit") : ""}${companion ? `<span data-nt>${chip("manager", "bi-person-check", companion)}</span>` : ""}</div>
        <div>${chip("doctor", "bi-person-vcard", "Doctor")} <strong dir="auto" data-nt>${esc(doctorName)}</strong></div>
        ${address ? `<p dir="auto" data-nt><i class="bi bi-geo-alt" aria-hidden="true"></i> ${esc(address)}</p>` : ""}
      </div>
    </div>
    ${(() => {
      // معلومات الفيك لوكيشن جوه الزيارة نفسها: الحالة + اسم التطبيق + المزوّد + السبب
      const risk = visit._risk || riskForVisit(visit, state.visits || [], doctor?.refLocation);
      if (!risk || !["suspect", "check"].includes(risk.level)) return "";
      const app = fakeAppOf(visit), prov = fakeProviderOf(visit), why = riskWhy(risk, visit);
      return `<div class="risk-banner${risk.level === "check" ? " warn" : ""}">
        <div class="rb-h"><i class="bi bi-exclamation-triangle-fill"></i> ${risk.level === "suspect" ? 'Visit location flagged for review <span dir="ltr">· Fake GPS visit</span>' : "Visit location needs review"}<span class="risk-score">Risk score ${risk.score} out of 100</span></div>
        ${app ? `<div class="risk-app"><i class="bi bi-phone ms-1"></i> App: <b>${esc(app)}</b>${prov ? ` · Provider: ${esc(prov)}` : ""}</div>` : ""}
        <ul>${(risk.flags || []).map(f => `<li>${esc(f.label)}</li>`).join("")}</ul>
        ${why && !(risk.flags || []).some(f => f.label === why) ? `<div class="risk-why">${esc(why)}</div>` : ""}
        <div class="risk-note"><i class="bi bi-info-circle ms-1"></i> These signs are not proof. Check with the rep before deciding.</div>
      </div>`;
    })()}
    <dl class="track-detail-summary">${summary.map(item).join("")}</dl>
    <div class="track-detail-columns"><div class="track-detail-record"><h6>Visit details</h6><dl>${fields.map(item).join("")}</dl></div>
    ${googleLink ? `<section class="track-detail-map mt-3" data-track-map><h6>Recorded visit location</h6><div class="track-mini-map" aria-label="Recorded visit on the Sernova map"></div><div class="small text-secondary mt-1" role="status" data-track-map-status></div></section>` : ""}
    </div>
    ${(allowed.export || allowed.print || googleLink) ? `<div class="track-detail-actions no-print">
      ${allowed.export ? '<button type="button" class="btn btn-navy" data-track-excel><i class="bi bi-file-earmark-spreadsheet" aria-hidden="true"></i> Export Excel</button>' : ""}
      ${allowed.print ? '<button type="button" class="btn btn-soft" data-track-print><i class="bi bi-printer" aria-hidden="true"></i> Print / PDF</button>' : ""}
      ${googleLink ? `<button type="button" class="btn btn-soft" data-track-open-map aria-expanded="false"><i class="bi bi-geo-alt" aria-hidden="true"></i> View on Sernova map</button><a class="btn btn-link btn-sm" href="${esc(googleLink)}" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i> Open in Google Maps</a>` : ""}</div>` : ""}
    </article>`, {
    size: "track-visit-detail-dialog track-visit-detail-wide", onMount: w => {
      w.classList.add("track-visit-detail-modal");
      w.dir = "ltr"; w.lang = "en";
      const label = `track-visit-title-${Math.random().toString(36).slice(2)}`;
      w.querySelector(".modal-title").id = label; w.setAttribute("aria-labelledby", label);
      const close = w.querySelector(".m-x"); close.setAttribute("aria-label", "Close location details"); close.title = "Close";
      w.addEventListener("hidden.bs.modal", () => { if ((origin?.element || origin)?.isConnected) (origin?.element || origin).focus({ preventScroll: true }); });
      const openMap = w.querySelector("[data-track-open-map]"), mapSection = w.querySelector("[data-track-map]");
      let mini;
      const revealMap = async (scroll = true) => {
        if (!openMap) return;
        mapSection.hidden = false; openMap.setAttribute("aria-expanded", "true");
        if (mini) { mini.invalidateSize(); if (scroll) mapSection.scrollIntoView({ block: "nearest" }); return; }
        openMap.disabled = true;
        const status = w.querySelector("[data-track-map-status]"), box = mapSection.querySelector(".track-mini-map");
        status.textContent = "Loading map…";
        const ready = await ensureLeaflet();
        if (!w.isConnected || !w.classList.contains("show")) return;
        openMap.disabled = false;
        if (!ready || !window.L) { status.textContent = "Could not load the map. Try again or open Google Maps."; return; }
        const L = window.L, coords = [visit.lat, visit.lng];
        mini = L.map(box, { scrollWheelZoom: false }).setView(coords, 16);
        let repMark;
        setupMapStyle(L, mini, mapSection, {
          draw: style => { repMark?.remove(); repMark = namedRepMarker(L, coords, repName, { shape: style.rep, names: style.names }).addTo(mini); },
          onError: () => { status.textContent = "Map tiles could not load."; }, onReady: () => { status.textContent = ""; }
        });
        if (scroll) mapSection.scrollIntoView({ block: "nearest" }); mini.invalidateSize();
      };
      if (openMap) openMap.onclick = revealMap;
      w.addEventListener("hidden.bs.modal", () => mini?.remove(), { once: true });
      w.addEventListener("shown.bs.modal", () => revealMap(false), { once: true });
      const excel = w.querySelector("[data-track-excel]"), print = w.querySelector("[data-track-print]");
      if (excel) excel.onclick = async () => {
        excel.disabled = true;
        try { if (await exportParts({ filename: `visit-${visit.dayKey || "record"}-${number}.xlsx`, parts: [book], dir: "ltr" }) === "csv") toast("Excel export unavailable. Downloaded CSV instead.", "inf"); }
        catch (e) { toast("Could not export this visit. Try again.", "err"); }
        finally { excel.disabled = false; }
      };
      if (print) print.onclick = () => printReport({ title: "Location details", parts: [{ name: "Visit details", headers: ["Field", "Value"], rows: pairs }], brand: state.branding, page: "portrait", dir: "ltr", widths: [28, 72], lang: "en" });
    }
  });
  return api;
}
