import { dateLoc } from "./shared-i18n.js";
import { modal, locBadge } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, mapsLink, toDate } from "./shared-utils.js";
import { VISIT_KIND, VISIT_TYPE } from "./shared-constants.js";
import { state } from "./dash-data.js";

export function visitDetail(v) {
  const doc = state.doctors.get(v.doctorId), ref = doc?.refLocation;
  modal("تفاصيل الزيارة", `
    <div class="mb-2">${locBadge(v)} <span class="badge-soft b-navy">${VISIT_KIND[v.kind] || ""}</span> <span class="badge-soft b-gold">${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" && v.withManager ? " مع " + esc(v.withManager) : ""}</span></div>
    <div class="row g-3"><div class="col-md-6"><table class="table table-sm"><tbody>
      <tr><th>المندوب</th><td>${esc(v.repName)}</td></tr><tr><th>الطبيب</th><td>${esc(v.doctorName)} ${v.specialty ? "(" + esc(v.specialty) + ")" : ""}</td></tr>
      <tr><th>المنطقة</th><td>${esc(v.area)}</td></tr><tr><th>نوع الزيارة</th><td>${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" ? (v.withManager ? " — مع المدير: " + esc(v.withManager) : "") : ""}</td></tr><tr><th>التاريخ والوقت</th><td>${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}</td></tr>
      <tr><th>وقت السيرفر</th><td>${v.serverTime ? toDate(v.serverTime).toLocaleString(dateLoc()) : "—"}</td></tr>
      <tr><th>المسافة عن العيادة</th><td>${fmtDist(v.refDistance)} (الحد ${v.radius || 150} م)</td></tr><tr><th>دقة GPS</th><td>${v.accuracy} م (${v.attempts || 1} ${(v.attempts||1)>=3&&(v.attempts||1)<=10?"محاولات":"محاولة"})${v.lowAccuracy ? ' <span class="badge-soft b-gold">دقة ضعيفة</span>' : ""}</td></tr>
      <tr><th>المنتجات</th><td>${esc((v.products || []).join("، ") || "—")}</td></tr><tr><th>العينات</th><td>${esc((v.samples || []).join("، ") || "—")}</td></tr>
      <tr><th>الملاحظات</th><td>${esc(v.notes)}</td></tr></tbody></table>
      <a class="btn btn-navy w-100" target="_blank" rel="noopener" href="${mapsLink(v.lat, v.lng)}"><i class="bi bi-geo-alt ms-1"></i> فتح في Google Maps</a></div>
      <div class="col-md-6"><div id="vd-map" style="height:300px;border-radius:14px"></div></div></div>`,
    { size: "modal-xl", onMount: w => w.addEventListener("shown.bs.modal", () => {
      const m = L.map(w.querySelector("#vd-map")).setView([v.lat, v.lng], 16);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
      const col = v.locationStatus === "mismatch" ? "#C62F3E" : v.locationStatus === "reference" ? "#C9A24B" : "#1E8E5A";
      const pts = [[v.lat, v.lng]];
      L.circleMarker([v.lat, v.lng], { radius: 9, color: "#fff", weight: 2, fillColor: col, fillOpacity: 1 }).addTo(m).bindPopup("موقع تسجيل الزيارة");
      L.circle([v.lat, v.lng], { radius: v.accuracy, color: col, weight: 1, fillOpacity: .08 }).addTo(m);
      if (ref && v.locationStatus !== "reference") {
        pts.push([ref.lat, ref.lng]);
        L.circleMarker([ref.lat, ref.lng], { radius: 9, color: "#fff", weight: 2, fillColor: "#C9A24B", fillOpacity: 1 }).addTo(m).bindPopup("الموقع المرجعي للعيادة");
        L.circle([ref.lat, ref.lng], { radius: v.radius || 150, color: "#C9A24B", dashArray: "5", fillOpacity: .05 }).addTo(m);
        L.polyline(pts, { color: "#888", dashArray: "4" }).addTo(m);
      }
      if (pts.length > 1) m.fitBounds(pts, { padding: [40, 40] });
      m.invalidateSize();
    }) });
}
