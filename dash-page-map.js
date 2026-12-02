import { state, visitsRange } from "./dash-data.js";
import { visitsIn } from "./dash-analytics.js";
import { $, filterBar, bindFilters, skeleton } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, weekStartOf } from "./shared-utils.js";
import { VISIT_KIND, COLORS } from "./shared-constants.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { visitDetail } from "./dash-visitdetail.js";

const f = newFilters("week"); const show = { ok: true, bad: true, ref: true };
let map = null, token = 0;
export default {
  title: "خريطة المتابعة",
  async render(host) {
    if (!isReady("reps", "doctors", "visits")) { host.innerHTML = skeleton(2); return; }
    const t = today();
    const extra = `<div style="flex:none"><label>الطبقات</label><div class="d-flex gap-3 pt-2">
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-ok" ${show.ok ? "checked" : ""}> مطابقة</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-bad" ${show.bad ? "checked" : ""}> غير مطابقة</label>
      <label class="form-check"><input type="checkbox" class="form-check-input" id="s-ref" ${show.ref ? "checked" : ""}> مواقع مرجعية</label></div></div>`;
    host.innerHTML = filterBar({ reps: repsList(), areas: areasList(), f, extra }) + `<div class="card-x">
      <div class="legend mb-2"><span><i style="background:${COLORS.success}"></i>زيارة مطابقة</span><span><i style="background:${COLORS.danger}"></i>زيارة غير مطابقة</span><span><i style="background:${COLORS.gold}"></i>موقع مرجعي</span><span class="text-secondary" id="m-cnt"></span></div>
      <div id="map"></div></div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    ["ok", "bad", "ref"].forEach(k => $("#s-" + k, host).onchange = e => { show[k] = e.target.checked; this.render(host); });
    const my = ++token;
    if (map) { map.remove(); map = null; }
    map = L.map("map").setView([27.2579, 33.8116], 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    const base = await visitsRange(f.from, f.to);
    if (my !== token || !map) return;
    const vs = visitsIn(base, f.from, f.to, f);
    const pts = [], mk = (lat, lng, col, html, r = 9) => { pts.push([lat, lng]); return L.circleMarker([lat, lng], { radius: r, color: "#fff", weight: 2, fillColor: col, fillOpacity: .95 }).addTo(map).bindPopup(html); };
    let n = 0;
    vs.forEach(v => {
      const kind = v.locationStatus === "mismatch" ? "bad" : v.locationStatus === "reference" ? "ref" : "ok";
      if (!show[kind]) return; n++;
      const col = kind === "bad" ? COLORS.danger : kind === "ref" ? COLORS.gold : COLORS.success;
      const m = mk(v.lat, v.lng, col, `<div dir="rtl" style="min-width:200px;font-family:Cairo"><b>${esc(v.doctorName)}</b><br>المندوب: ${esc(v.repName)}<br>الوقت: ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}<br>المنطقة: ${esc(v.area)}<br>المسافة عن العيادة: ${fmtDist(v.refDistance)}<br>الملاحظات: ${esc((v.notes || "").slice(0, 80))}<br><a href="#" data-vid="${v.id}">التفاصيل</a></div>`);
      m.on("popupopen", e => { const a = e.popup.getElement().querySelector("[data-vid]"); if (a) a.onclick = ev => { ev.preventDefault(); visitDetail(v); }; });
    });
    if (show.ref) {
      state.doctors.forEach(d => {
        if (!d.refLocation || (f.rep && d.repId !== f.rep) || (f.area && d.area !== f.area)) return;
        L.circle([d.refLocation.lat, d.refLocation.lng], { radius: 150, color: COLORS.gold, weight: 1, fillOpacity: .06 }).addTo(map);
        mk(d.refLocation.lat, d.refLocation.lng, COLORS.gold, `<div dir="rtl" style="font-family:Cairo"><b>${esc(d.name)}</b><br>الموقع المرجعي للعيادة<br>${esc(d.area)}${d.address ? " - " + esc(d.address) : ""}</div>`, 6);
      });
    }
    $("#m-cnt", host).textContent = `${n} زيارة على الخريطة`;
    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
  },
  destroy() { if (map) { map.remove(); map = null; } }
};
