import { state, visitsRange } from "./dash-data.js";
import { visitsIn, doneKeySet } from "./dash-analytics.js";
import { $, filterBar, bindFilters, skeleton } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, weekStartOf, planItems } from "./shared-utils.js";
import { VISIT_KIND } from "./shared-constants.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { visitDetail } from "./dash-visitdetail.js";

const f = newFilters("week");
const show = { ok: true, bad: true, noref: true, planned: true, client: true, reps: true };
let map = null, token = 0;

// دبوس بشكل خرائط جوجل
function pin(color, label) {
  return L.divIcon({ className: "gpin", html: `<div class="gpin-b" style="background:${color}"></div>${label ? `<div class="gpin-n">${label}</div>` : ""}`, iconSize: [22, 32], iconAnchor: [11, 30], popupAnchor: [0, -30] });
}
const C = { ok: "#1E8E5A", bad: "#C62F3E", noref: "#E8890C", planned: "#2D6CDF", client: "#1c2433" };

export default {
  title: "خريطة المتابعة",
  async render(host) {
    if (!isReady("reps", "doctors", "visits", "plans")) { host.innerHTML = skeleton(2); return; }
    const t = today();
    const extra = `<div style="flex:none"><label>الطبقات</label><div class="d-flex gap-2 flex-wrap pt-2">
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-ok" ${show.ok ? "checked" : ""}> داخل المنطقة</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-bad" ${show.bad ? "checked" : ""}> خارج المنطقة</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-noref" ${show.noref ? "checked" : ""}> بدون موقع مرجعي</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-planned" ${show.planned ? "checked" : ""}> مخططة</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-client" ${show.client ? "checked" : ""}> مواقع العملاء</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-reps" ${show.reps ? "checked" : ""}> أماكن المناديب</label></div></div>`;
    host.innerHTML = filterBar({ reps: repsList(), areas: areasList(), f, extra }) + `<div class="card-x">
      <div class="legend mb-2">
        <span><i class="lip" style="background:${C.bad}"></i>الزيارات خارج المنطقة الجغرافية</span>
        <span><i class="lip" style="background:${C.noref}"></i>زيارة بدون موقع مرجعي</span>
        <span><i class="lip" style="background:${C.ok}"></i>الزيارات داخل المنطقة الجغرافية</span>
        <span><i class="lip" style="background:${C.planned}"></i>الزيارات المخططة</span>
        <span><i class="lip" style="background:${C.client}"></i>موقع العميل</span>
        <span class="text-secondary" id="m-cnt"></span></div>
      <div id="map"></div></div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    ["ok", "bad", "noref", "planned", "client", "reps"].forEach(k => $("#s-" + k, host).onchange = e => { show[k] = e.target.checked; this.render(host); });
    const my = ++token;
    if (map) { map.remove(); map = null; }
    map = L.map("map").setView([27.2579, 33.8116], 6);
    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" });
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri" });
    const satLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri" });
    const hybrid = L.layerGroup([sat, satLabels]);
    const voyager = L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", { maxZoom: 19, attribution: "© OpenStreetMap © CARTO" });
    osm.addTo(map);
    L.control.layers({ "خريطة": osm, "خريطة ملونة": voyager, "قمر صناعي": sat, "هجين (قمر + أسماء)": hybrid }, null, { position: "topleft" }).addTo(map);
    const base = await visitsRange(f.from, f.to);
    if (my !== token || !map) return;
    const vs = visitsIn(base, f.from, f.to, f);
    const pts = [];
    const docById = id => state.doctors.get(id);
    let n = 0;
    vs.forEach(v => {
      const kind = v.locationStatus === "mismatch" ? "bad" : v.locationStatus === "reference" ? "noref" : "ok";
      if (!show[kind]) return; n++;
      const col = kind === "bad" ? C.bad : kind === "noref" ? C.noref : C.ok;
      pts.push([v.lat, v.lng]);
      const m = L.marker([v.lat, v.lng], { icon: pin(col) }).addTo(map).bindPopup(`<div dir="rtl" style="min-width:200px;font-family:Cairo"><b>${esc(v.doctorName)}</b><br>المندوب: ${esc(v.repName)}<br>النوع: ${VISIT_KIND[v.kind] || ""}<br>الوقت: ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}<br>المنطقة: ${esc(v.area)}<br>المسافة عن العيادة: ${fmtDist(v.refDistance)}<br>الملاحظات: ${esc((v.notes || "").slice(0, 80))}<br><a href="#" data-vid="${v.id}">التفاصيل</a></div>`);
      m.on("popupopen", e => { const a = e.popup.getElement().querySelector("[data-vid]"); if (a) a.onclick = ev => { ev.preventDefault(); visitDetail(v); }; });
    });
    // الزيارات المخططة التي لم تنفذ بعد (على موقع العميل المرجعي)
    if (show.planned) {
      const done = doneKeySet(state.visits);
      state.plans.forEach(p => {
        if (p.status === "draft") return;
        if (f.rep && p.repId !== f.rep) return;
        planItems(p).forEach(it => {
          if (it.dayKey < f.from || it.dayKey > f.to) return;
          if (done.has(`${p.repId}|${it.dayKey}|${it.doctorId}`)) return;
          const d = docById(it.doctorId);
          if (!d?.refLocation || (f.area && d.area !== f.area)) return;
          pts.push([d.refLocation.lat, d.refLocation.lng]);
          L.marker([d.refLocation.lat, d.refLocation.lng], { icon: pin(C.planned) }).addTo(map)
            .bindPopup(`<div dir="rtl" style="min-width:190px;font-family:Cairo"><b>${esc(it.doctorName)}</b><br>زيارة مخططة لم تنفذ<br>المندوب: ${esc(p.repName || "")}<br>التاريخ: ${esc(fmtShortDate(it.dayKey))}</div>`);
        });
      });
    }
    // مواقع العملاء (النقطة المرجعية + نطاق 150 متر)
    if (show.client) {
      state.doctors.forEach(d => {
        if (!d.refLocation || (f.rep && d.repId !== f.rep) || (f.area && d.area !== f.area)) return;
        L.circle([d.refLocation.lat, d.refLocation.lng], { radius: 150, color: C.ok, weight: 1, fillOpacity: .05 }).addTo(map);
        pts.push([d.refLocation.lat, d.refLocation.lng]);
        L.marker([d.refLocation.lat, d.refLocation.lng], { icon: pin(C.client) }).addTo(map)
          .bindPopup(`<div dir="rtl" style="font-family:Cairo"><b>${esc(d.name)}</b><br>موقع العميل<br>${esc(d.area)}${d.address ? " - " + esc(d.address) : ""}</div>`);
      });
    }
    // آخر موقع مسجل لكل مندوب باسمه
    if (show.reps) {
      const latest = new Map();
      vs.forEach(v => { const cur = latest.get(v.repId); if (!cur || (v.deviceTime || "") > (cur.deviceTime || "")) latest.set(v.repId, v); });
      const palette = ["#0d47a1", "#6a1b9a", "#00695c", "#e65100", "#ad1457", "#283593", "#2e7d32", "#00838f", "#4e342e"];
      let ci = 0;
      latest.forEach((v, rid) => {
        const col = palette[ci++ % palette.length];
        pts.push([v.lat, v.lng]);
        L.marker([v.lat, v.lng], { icon: pin(col, esc(v.repName)), zIndexOffset: 500 }).addTo(map)
          .bindPopup(`<div dir="rtl" style="min-width:200px;font-family:Cairo"><b>${esc(v.repName)}</b> — آخر زيارة مسجلة<br>الطبيب: ${esc(v.doctorName)}<br>الوقت: ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}<br>المنطقة: ${esc(v.area)}</div>`);
      });
    }
    $("#m-cnt", host).textContent = `${n} زيارة على الخريطة`;
    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
  },
  destroy() { if (map) { map.remove(); map = null; } }
};
