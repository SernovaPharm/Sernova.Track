import { state, visitsRange } from "./dash-data.js";
import { visitsIn, doneKeySet } from "./dash-analytics.js";
import { $, filterBar, bindFilters, skeleton } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, haversine, weekStartOf, planItems, pct } from "./shared-utils.js";
import { VISIT_KIND, LOC_STATUS } from "./shared-constants.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { visitDetail } from "./dash-visitdetail.js";

const f = newFilters("today");
let focusRep = ""; // المندوب المحدد للتركيز على مساره
let map = null, token = 0;

// دبوس بشكل خرائط جوجل
function pin(color, label) {
  return L.divIcon({ className: "gpin", html: `<div class="gpin-b" style="background:${color}"></div>${label ? `<div class="gpin-n">${label}</div>` : ""}`, iconSize: [22, 32], iconAnchor: [11, 30], popupAnchor: [0, -30] });
}
// دبوس دائري بصورة المندوب (أو حرفين من اسمه)
function repPin(color, name, photo) {
  const inner = photo ? `<img src="${esc(photo)}" alt="">` : esc((name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(""));
  return L.divIcon({ className: "gpin", html: `<div class="gpin-photo" style="border-color:${color}">${inner}</div><div class="gpin-n">${esc(name || "")}</div>`, iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -18] });
}
const C = { ok: "#1E8E5A", bad: "#C62F3E", noref: "#E8890C", planned: "#2D6CDF", client: "#1c2433" };
const PALETTE = ["#0d47a1", "#6a1b9a", "#00695c", "#e65100", "#ad1457", "#283593", "#2e7d32", "#00838f", "#4e342e"];
const repColor = new Map();
function colorOf(rid) { if (!repColor.has(rid)) repColor.set(rid, PALETTE[repColor.size % PALETTE.length]); return repColor.get(rid); }

export default {
  title: "خريطة المتابعة",
  async render(host) {
    if (!isReady("reps", "doctors", "visits", "plans")) { host.innerHTML = skeleton(2); return; }
    const t = today();
    host.innerHTML = filterBar({ reps: repsList(), areas: areasList(), f }) + `
      <div class="map-sum" id="m-sum"></div>
      <div class="rep-strip" id="m-reps"></div>
      <div class="card-x">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div class="legend">
            <span><i class="lip" style="background:${C.ok}"></i>داخل المنطقة</span>
            <span><i class="lip" style="background:${C.bad}"></i>خارج المنطقة</span>
            <span><i class="lip" style="background:${C.noref}"></i>بدون موقع مرجعي</span>
            <span><i class="lip" style="background:${C.planned}"></i>مخططة لم تُنفذ</span>
            <span><i class="lip" style="background:${C.client}"></i>موقع العميل</span>
          </div>
          <small class="text-secondary">اضغط على اسم مندوب بالأعلى للتركيز على مساره وزياراته</small>
        </div>
        <div id="map"></div></div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    const my = ++token;
    if (map) { map.remove(); map = null; }
    map = L.map("map").setView([27.2579, 33.8116], 6);
    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap", className: "tl-osm" });
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri" });
    const satLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 });
    const hybrid = L.layerGroup([sat, satLabels]);
    osm.addTo(map);
    L.control.layers({ "خريطة": osm, "قمر صناعي": sat, "هجين (قمر + أسماء)": hybrid }, null, { position: "topleft" }).addTo(map);

    const base = await visitsRange(f.from, f.to);
    if (my !== token || !map) return;
    const vs = visitsIn(base, f.from, f.to, f);
    const pts = [];

    // شريط ملخص يشرح الخريطة
    const matched = vs.filter(v => v.locationStatus === "matched").length;
    const activeReps = new Set(vs.map(v => v.repId)).size;
    $("#m-sum", host).innerHTML = `
      <div class="ms"><b>${vs.length}</b><span>زيارة في الفترة</span></div>
      <div class="ms"><b>${matched}</b><span>داخل المنطقة</span></div>
      <div class="ms"><b>${vs.length - matched}</b><span>تحتاج مراجعة</span></div>
      <div class="ms"><b>${activeReps}</b><span>مندوب نشط</span></div>`;

    // شريط المناديب للتركيز
    const repIds = [...new Set(vs.map(v => v.repId))];
    const repsInFilter = repsList().filter(r => !f.rep || r.id === f.rep);
    $("#m-reps", host).innerHTML = repIds.length
      ? repIds.map(rid => { const r = state.reps.get(rid); const cnt = vs.filter(v => v.repId === rid).length;
          return `<button class="rep-chip ${focusRep === rid ? "on" : ""}" data-r="${rid}"><span class="dot" style="background:${colorOf(rid)}"></span>${esc(r?.name || rid)}<small>${cnt} زيارة</small></button>`; }).join("")
      : `<small class="text-secondary">لا توجد زيارات في هذه الفترة${repsInFilter.length ? "" : ""}.</small>`;
    $("#m-reps", host).onclick = e => { const c = e.target.closest("[data-r]"); if (!c) return; focusRep = focusRep === c.dataset.r ? "" : c.dataset.r; this.render(host); };

    const showV = v => !focusRep || v.repId === focusRep;
    const docById = id => state.doctors.get(id);

    // زيارات المندوب المحدد فقط (أو الكل) + خط المسار
    const shown = vs.filter(showV);
    shown.forEach(v => {
      const kind = v.locationStatus === "mismatch" ? "bad" : v.locationStatus === "reference" ? "noref" : "ok";
      const col = kind === "bad" ? C.bad : kind === "noref" ? C.noref : C.ok;
      pts.push([v.lat, v.lng]);
      const m = L.marker([v.lat, v.lng], { icon: pin(col) }).addTo(map).bindPopup(`<div dir="rtl" style="min-width:200px;font-family:Cairo"><b>${esc(v.doctorName)}</b><br>المندوب: ${esc(v.repName)}<br>النوع: ${VISIT_KIND[v.kind] || ""} · ${LOC_STATUS[v.locationStatus]?.label || ""}<br>الوقت: ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}<br>المسافة عن العيادة: ${fmtDist(v.refDistance)}<br><a href="#" data-vid="${v.id}">التفاصيل</a></div>`);
      m.on("popupopen", e => { const a = e.popup.getElement().querySelector("[data-vid]"); if (a) a.onclick = ev => { ev.preventDefault(); visitDetail(v); }; });
    });

    // مسار كل مندوب في كل يوم: خط يربط زياراته بترتيب الوقت، مع نقطة في المنتصف تبيّن المسافة بين الزيارتين
    {
      const groups = new Map();
      shown.forEach(v => { const k = v.repId + "|" + (v.dayKey || ""); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); });
      groups.forEach(arr => {
        arr.sort((a, b) => (a.deviceTime || "").localeCompare(b.deviceTime || ""));
        const col = colorOf(arr[0].repId);
        for (let i = 1; i < arr.length; i++) {
          const a = arr[i - 1], b = arr[i];
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: "#ffffff", weight: focusRep ? 7 : 5, opacity: .55 }).addTo(map);
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: col, weight: focusRep ? 4 : 3, opacity: .95, dashArray: "8 8" }).addTo(map);
          const d = haversine(a.lat, a.lng, b.lat, b.lng), mid = [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2];
          L.circleMarker(mid, { radius: 5, color: "#fff", weight: 1.5, fillColor: col, fillOpacity: 1 }).addTo(map)
            .bindTooltip(`${esc(a.doctorName)} ← ${esc(b.doctorName)}: ${fmtDist(d)} · ${fmtTime(a.deviceTime)} إلى ${fmtTime(b.deviceTime)}`, { direction: "top" });
        }
      });
    }

    // ترقيم زيارات المندوب المحدد
    if (focusRep) {
      const route = shown.slice().sort((a, b) => (a.deviceTime || "").localeCompare(b.deviceTime || ""));
      route.forEach((v, i) => {
        const mk = L.marker([v.lat, v.lng], { icon: L.divIcon({ className: "gpin", html: `<div class="gpin-b" style="background:${colorOf(focusRep)};display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font-weight:800;font-size:.7rem;position:relative;z-index:2">${i + 1}</span></div>`, iconSize: [22, 32], iconAnchor: [11, 30] }), zIndexOffset: 600 }).addTo(map);
        mk.bindTooltip(`${i + 1}. ${esc(v.doctorName)}`, { direction: "top", offset: [0, -30] });
        mk.bindPopup(`<div dir="rtl" style="min-width:190px;font-family:Cairo"><b>${i + 1}. ${esc(v.doctorName)}</b><br>المندوب: ${esc(v.repName)}<br>الترتيب في المسار: ${i + 1} من ${route.length}<br>الوقت: ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}<br><a href="#" data-vid="${v.id}">التفاصيل</a></div>`);
        mk.on("popupopen", e => { const a = e.popup.getElement().querySelector("[data-vid]"); if (a) a.onclick = ev => { ev.preventDefault(); visitDetail(v); }; });
      });
    }

    // الزيارات المخططة التي لم تنفذ بعد
    const done = doneKeySet(state.visits);
    state.plans.forEach(p => {
      if (p.status === "draft") return;
      if (f.rep && p.repId !== f.rep) return;
      if (focusRep && p.repId !== focusRep) return;
      planItems(p).forEach(it => {
        if (it.dayKey < f.from || it.dayKey > f.to) return;
        if (done.has(`${p.repId}|${it.dayKey}|${it.doctorId}`)) return;
        const d = docById(it.doctorId);
        if (!d?.refLocation || (f.area && d.area !== f.area)) return;
        pts.push([d.refLocation.lat, d.refLocation.lng]);
        L.marker([d.refLocation.lat, d.refLocation.lng], { icon: pin(C.planned) }).addTo(map)
          .bindPopup(`<div dir="rtl" style="min-width:190px;font-family:Cairo"><b>${esc(it.doctorName)}</b><br>زيارة مخططة لم تُنفذ<br>المندوب: ${esc(p.repName || "")}<br>التاريخ: ${esc(fmtShortDate(it.dayKey))}</div>`);
      });
    });

    // مواقع العملاء
    state.doctors.forEach(d => {
      if (!d.refLocation || (f.rep && d.repId !== f.rep) || (f.area && d.area !== f.area)) return;
      if (focusRep && d.repId !== focusRep) return;
      L.circle([d.refLocation.lat, d.refLocation.lng], { radius: 150, color: C.ok, weight: 1, fillOpacity: .05 }).addTo(map);
      pts.push([d.refLocation.lat, d.refLocation.lng]);
      L.marker([d.refLocation.lat, d.refLocation.lng], { icon: pin(C.client) }).addTo(map)
        .bindPopup(`<div dir="rtl" style="font-family:Cairo"><b>${esc(d.name)}</b><br>موقع العميل<br>${esc(d.area)}${d.address ? " - " + esc(d.address) : ""}</div>`);
    });

    // آخر موقع لكل مندوب باسمه ولونه
    const latest = new Map();
    vs.forEach(v => { const cur = latest.get(v.repId); if (!cur || (v.deviceTime || "") > (cur.deviceTime || "")) latest.set(v.repId, v); });
    latest.forEach((v, rid) => {
      if (focusRep && rid !== focusRep) return;
      pts.push([v.lat, v.lng]);
      const rr = state.reps.get(rid);
      L.marker([v.lat, v.lng], { icon: repPin(colorOf(rid), v.repName, rr && rr.photo), zIndexOffset: 500 }).addTo(map)
        .bindPopup(`<div dir="rtl" style="min-width:200px;font-family:Cairo"><b>${esc(v.repName)}</b> — آخر زيارة مسجلة<br>الطبيب: ${esc(v.doctorName)}<br>الوقت: ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}</div>`);
    });

    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: focusRep ? 15 : 16 });
  },
  destroy() { if (map) { map.remove(); map = null; } }
};
