import { mapLegend, setupMapStyle, setTrackingViewport } from "./shared-map-style.js";
import { openMapVisitDetails } from "./dash-map-visit-details.js";
import { drawTracking } from "./shared-visit-tracking.js";
import { managerOptions, managerValue, managerOfVisit } from "./shared-manager-roster.js";
import { state, visitsRange } from "./dash-data.js";
import { managerRequestRows, carPoints } from "./shared-work-requests.js";
import { visitsIn } from "./dash-analytics.js";
import { ensureLeaflet } from "./shared-libs.js";
import { $, filterBar, bindFilters, skeleton } from "./dash-ui.js";
import { esc, weekStartOf } from "./shared-utils.js";
import { L, repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
// v1.73 fix: L() من dash-common بيحجب L العام بتاع Leaflet، فالخريطة كانت بتضرب
const Leaflet = () => window.L;   // lazy: المكتبة بتتحمّل عند فتح الشاشة

const f = newFilters("today");
let managerFilter = "";
let focusRep = ""; // المندوب المحدد للتركيز على مساره
let map = null, token = 0;
const PALETTE = ["#0d47a1", "#6a1b9a", "#00695c", "#e65100", "#ad1457", "#283593", "#2e7d32", "#00838f", "#4e342e"];
const repColor = new Map();
function colorOf(rid) { if (!repColor.has(rid)) repColor.set(rid, PALETTE[repColor.size % PALETTE.length]); return repColor.get(rid); }

export default {
  title: "Tracking map",
  async render(host) {
    if (!isReady("reps", "doctors", "visits", "plans")) { host.innerHTML = skeleton(2); return; }
    // الخريطة بتتحمّل أول مرة تفتح الشاشة بس
    if (!(await ensureLeaflet())) { host.innerHTML = `<div class="alert alert-danger">Could not load the map library. Check your connection and try again.</div>`; return; }
    const t = today();
    const manager = state.managers.find(m => managerValue(m) === managerFilter);
    if (!manager) managerFilter = "";
    const extra = `<div><label for="m-manager">Accompanying manager</label><select id="m-manager" class="form-select">${managerOptions(state.managers, managerFilter)}</select></div>`;
    host.innerHTML = filterBar({ reps: repsList(), areas: areasList(), f, extra }) + `
      <div class="map-sum" id="m-sum"></div>
      <div class="rep-strip" id="m-reps"></div>
      <div class="card-x">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <small class="text-secondary">Numbered visits are connected in order. This is not live tracking.</small>
        </div>
        <div class="sernova-map-layout"><div class="map-wrap">${mapLegend()}<div id="map"></div><small id="m-map-status" role="status"></small>

        </div></div></div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    $("#m-manager", host).onchange = e => { managerFilter = e.target.value; this.render(host); };
    // مصاريف العربية: نقطة البداية والنهاية لكل رحلة (من الويب أو من الـAPK)
    let trips = [];
    try {
      const repCode = String((state.reps.get(f.rep) || {}).code || "").toUpperCase();
      const rows = await managerRequestRows("carexpense");
      trips = rows
        .filter(r => !f.rep || r.repId === f.rep || r.employeeId === f.rep || (repCode && String(r.code || "").toUpperCase() === repCode))
        .filter(r => !r.date || ((!f.from || r.date >= f.from) && (!f.to || r.date <= f.to)))
        .map(r => ({ r, ...carPoints(r) }))
        .filter(t => t.from || t.to);
    } catch (e) { trips = []; }
    const my = ++token;
    if (map) { map.remove(); map = null; }
    map = Leaflet().map("map", { scrollWheelZoom: false, minZoom: 10, maxZoom: 19 });
    const base = await visitsRange(f.from, f.to);
    if (my !== token || !map) return;
    const vs = visitsIn(base, f.from, f.to, f).filter(v => !manager || managerOfVisit(manager, v));
    if (f.rep) focusRep = f.rep;
    else if (!vs.some(v => v.repId === focusRep)) focusRep = "";
    const shown = vs.filter(v => !focusRep || v.repId === focusRep);

    // شريط ملخص يشرح الخريطة
    const matched = shown.filter(v => v.locationStatus === "matched").length;
    const activeReps = new Set(shown.map(v => v.repId)).size;
    $("#m-sum", host).innerHTML = `
      <div class="ms"><b>${shown.length}</b><span>visits in period</span></div>
      <div class="ms"><b>${matched}</b><span>Inside zone</span></div>
      <div class="ms"><b>${shown.length - matched}</b><span>Needs review</span></div>
      <div class="ms"><b>${activeReps}</b><span>Active rep</span></div>
      ${trips.length ? `<div class="ms"><b>${trips.length}</b><span>Car trips</span></div>` : ""}`;

    // شريط المناديب للتركيز
    const repIds = [...new Set(vs.map(v => v.repId))];
    const repsInFilter = repsList().filter(r => !f.rep || r.id === f.rep);
    $("#m-reps", host).innerHTML = repIds.length
      ? repIds.map(rid => { const r = state.reps.get(rid); const cnt = vs.filter(v => v.repId === rid).length;
          return `<button class="rep-chip ${focusRep === rid ? "on" : ""}" data-r="${rid}"><span class="dot" style="background:${colorOf(rid)}"></span>${esc(r?.name || rid)}<small>${cnt} Visit</small></button>`; }).join("")
      : `<small class="text-secondary">No visits in this period${repsInFilter.length ? "" : ""}.</small>`;
    $("#m-reps", host).onclick = e => { const c = e.target.closest("[data-r]"); if (!c) return; focusRep = focusRep === c.dataset.r ? "" : c.dataset.r; this.render(host); };

    let tracking;
    const draw = appearance => { tracking = drawTracking(Leaflet(), map, shown, appearance, {
      layer: tracking?.layer, repName: id => state.reps.get(id)?.name,
      onVisit: openMapVisitDetails
    }); };
    const points = shown.filter(v => Number.isFinite(v.lat) && Number.isFinite(v.lng)).map(v => [v.lat, v.lng]);
    const latest = (f.rep || focusRep) && state.visits.find(v => v.repId === (f.rep || focusRep) && Number.isFinite(v.lat) && Number.isFinite(v.lng));
    setTrackingViewport(map, `dashboard:${f.from}:${f.to}:${f.rep || focusRep || "all"}`, points, latest ? [latest.lat, latest.lng] : null);
    drawCarTrips(trips);
    setupMapStyle(Leaflet(), map, host, { draw, onError: msg => { $("#m-map-status", host).textContent = msg || "Map tiles could not load."; }, onReady: () => { $("#m-map-status", host).textContent = ""; } });
    if (!points.length && !trips.length) $("#m-reps", host).insertAdjacentHTML("beforeend", `<small class="text-secondary">${latest ? "No points for this period. Centered on the rep's last recorded visit." : "No recorded GPS points for this filter."}</small>`);
    const legend = $(".sernova-map-legend", host);
    if (legend && trips.length) legend.insertAdjacentHTML("beforeend", `<span><b style="--dot:#7b3fa0"></b> Car expense trip</span>`);

    function drawCarTrips(list) {
      const Lf = Leaflet();
      if (!Lf || !map) return;
      const layer = Lf.layerGroup().addTo(map);
      const pin = (label, color) => Lf.divIcon({ className: "car-trip-pin", iconSize: [26, 26], iconAnchor: [13, 13], html: `<span style="--pin:${color}">${label}</span>` });
      for (const t of list) {
        const r = t.r;
        const title = `${r.employeeName || "Rep"} · ${r.date || ""}${r.km ? ` · ${r.km} km` : ""}${r.amount ? ` · ${Math.round(Number(r.amount)).toLocaleString("en-US")} EGP` : ""}`;
        if (t.from && t.to) Lf.polyline([[t.from.lat, t.from.lng], [t.to.lat, t.to.lng]], { color: "#7b3fa0", weight: 3, opacity: .85, dashArray: "7 6", interactive: false }).addTo(layer);
        const add = (pt, label, color, place) => {
          if (!pt) return;
          const m = Lf.marker([pt.lat, pt.lng], { icon: pin(label, color), title: `${label} · ${title}`, alt: `${label} ${title}`, riseOnHover: true }).addTo(layer);
          m.bindPopup(`<b>${esc(label)}</b> · ${esc(title)}<br><span class="small">${esc(place || "")}</span>`);
        };
        add(t.from, "A", "#7b3fa0", r.from);
        add(t.to, "B", "#c62f3e", r.to);
      }
    }

  },
  destroy() { if (map) { map.remove(); map = null; } }
};
