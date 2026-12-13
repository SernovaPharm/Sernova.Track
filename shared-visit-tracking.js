import { esc, fmtTime } from "./shared-utils.js";

export const hasGps = v => typeof v.lat === "number" && typeof v.lng === "number" && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180;
const when = v => v.serverTime?.toMillis?.() || Date.parse(v.deviceTime || "") || 0;
const pointGroups = visits => {
  const groups = new Map();
  for (const v of visits.filter(hasGps)) {
    const id = `${v.repId}|${v.dayKey || ""}`;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(v);
  }
  return [...groups.values()].map(list => list.sort((a, b) => when(a) - when(b) || String(a.id).localeCompare(String(b.id))));
};
export function visitSequence(rows, visit) {
  const day = pointGroups(rows).find(g => g[0]?.repId === visit.repId && g[0]?.dayKey === visit.dayKey);
  const index = day?.findIndex(v => v.id === visit.id) ?? -1;
  return index < 0 ? null : index + 1;
}
export function namedRepMarker(L, latLng, name, { shape = "circle", names = true, lifted = false, onClick } = {}) {
  name ||= "Rep";
  const short = name.split(/\s+/).map(bit => bit[0]).filter(Boolean).slice(0, 2).join("");
  const icon = L.divIcon({ className:`tracking-rep-icon tracking-${shape}`, iconSize:[46, 48], iconAnchor:[23, lifted ? 72 : 23], html:`<span class="tracking-rep-initial" data-nt><b>${esc(short || "•")}</b></span>${names ? `<strong class="tracking-rep-label" dir="auto" data-nt>${esc(name)}</strong>` : ""}` });
  const marker = L.marker(latLng, { icon, title: name, alt: name, zIndexOffset: 900, keyboard: !!onClick, interactive: !!onClick });
  if (onClick) marker.on("click", () => onClick(marker.getElement()));
  return marker;
}
export function drawTracking(L, map, visits, style, { layer, repName, onVisit } = {}) {
  if (layer) layer.clearLayers(); else layer = L.layerGroup().addTo(map);
  const color = /^#[\da-f]{6}$/i.test(style.color) ? style.color : "#1755af";
  const groups = pointGroups(visits), last = new Map(), pins = [];
  for (const group of groups) {
    const coordinates = group.map(v => [v.lat, v.lng]); pins.push(...coordinates);
    if (style.line && coordinates.length > 1) {
      L.polyline(coordinates, { className: "tracking-path-outline", color: "#fff", weight: 8, opacity: .88, interactive: false }).addTo(layer);
      L.polyline(coordinates, { className: "tracking-path", color, weight: 4.5, opacity: .94, interactive: false }).addTo(layer);
    }
    const colocated = new Map();
    group.forEach((v, i) => {
      const k = coordinates[i].join(","); if (!colocated.has(k)) colocated.set(k, []); colocated.get(k).push({ v, number: i + 1, coords: coordinates[i] });
      const existing = last.get(v.repId); if (!existing || when(v) >= when(existing.v)) last.set(v.repId, { v, number: i + 1 });
    });
    colocated.forEach(list => list.forEach(({ v, number, coords }, i) => {
      const px = (i - (list.length - 1) / 2) * 30;
      const title = `${number}. ${v.doctorName || "Visit"} · ${fmtTime(v.deviceTime || v.serverTime)}`;
      const where = v.locationStatus === "matched" ? "matched" : v.locationStatus === "mismatch" ? "mismatch" : "reference";
      const check = v._risk?.level === "suspect" || v.risk?.level === "suspect";
      const icon = L.divIcon({ className: `tracking-visit-icon tracking-${style.visit} location-${where}${check ? " location-risk" : ""}`, iconSize: [30, 30], iconAnchor: [15 - px, 15], html: `<span style="--tracking-color:${color}"><b>${number}</b></span>` });
      const popup = document.createElement("span"); popup.textContent = `${title}${v.area ? ` · ${v.area}` : ""}`;
      const marker = L.marker(coords, { icon, title, alt: title, riseOnHover: true }).addTo(layer).bindTooltip(esc(title));
      if (onVisit) marker.on("click", () => onVisit(v, number, marker.getElement())); else marker.bindPopup(popup);
    }));
  }
  for (const [id, { v, number }] of last) {
    const name = repName?.(id) || v.repName || id;
    namedRepMarker(L, [v.lat, v.lng], name, { shape: style.rep, names: style.names, lifted: true, onClick: onVisit ? origin => onVisit(v, number, origin) : null }).addTo(layer);
  }
  return { layer, pins };
}
