import { MAPTILER_PUBLIC_KEY } from "./shared-map-config.js";
const KEY = "sernova-map-appearance-v1";
const defaults = { base: "hd", rep: "circle", visit: "circle", color: "#1755af", line: true, names: true };
// الافتراضي دايمًا Satellite HD عند فتح الخريطة: اختيار المستخدم للنوع بيتحفظش،
// فكل مرة يفتح التطبيق بيلاقي نفس الوضع الافتراضي مهما كان آخر اختيار أو الثيم
const normalize = p => ({ ...defaults, base: defaults.base });
const read = () => { try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return { ...defaults }; } };
export const mapAppearance = read();
const subs = new Set();
const tell = () => subs.forEach(fn => fn());
const set = (k, v) => {
  if (mapAppearance[k] === v) return;
  Object.assign(mapAppearance, normalize({ ...mapAppearance, [k]: v }));
  try { localStorage.setItem(KEY, JSON.stringify(mapAppearance)); } catch {}
  tell();
};
window.addEventListener("storage", e => { if (e.key === KEY || e.key === null) { Object.assign(mapAppearance, read()); tell(); } });
export const mapLegend = () => `<div class="sernova-map-legend" aria-label="Map legend">
  <span><b style="--dot:#1e8e5a"></b> Within reference area</span><span><b style="--dot:#c62f3e"></b> Outside reference area</span>
  <span><b style="--dot:#d08821"></b> No clinic reference</span><span><b style="--dot:#ab3367"></b> ⚠ Possible fake GPS</span></div>`;
const eox = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const hd = MAPTILER_PUBLIC_KEY ? `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${encodeURIComponent(MAPTILER_PUBLIC_KEY)}` : esri;
const hdCredits = MAPTILER_PUBLIC_KEY ? '<a href="https://www.maptiler.com/copyright/">&copy; MapTiler</a>' : '<a href="https://www.arcgis.com/home/item.html?id=91def562c21442429343bc3b7c72566f">Esri World Imagery</a> &middot; Maxar, Earthstar Geographics, and the GIS User Community';
const street = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
// طبقة الأسماء فوق صور الأقمار الصناعية (Satellite HD بالليبلز = hybrid)
const labels = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const credits = '<a href="https://cloudless.eox.at/" target="_blank" rel="noopener">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>';
export function setupMapStyle(L, map, host, { onError = () => {}, onReady = () => {}, draw = () => {} } = {}) {
  const container = map.getContainer();
  container.classList.add("sernova-map-ui");
  const lockControl = L.control({ position:"topright" });
  lockControl.onAdd = () => {
    const button = L.DomUtil.create("button", "sernova-map-lock"); button.type = "button";
    let locked = false;
    const paint = () => { button.textContent = locked ? "Unlock map" : "Lock map"; button.setAttribute("aria-pressed", String(locked)); };
    L.DomEvent.disableClickPropagation(button); L.DomEvent.disableScrollPropagation(button);
    button.onclick = () => { locked = !locked; for (const k of ["dragging", "touchZoom", "doubleClickZoom", "boxZoom", "keyboard"]) { if (locked) map[k]?.disable(); else map[k]?.enable(); } paint(); };
    paint(); return button;
  };
  lockControl.addTo(map);
  const common = { maxZoom: 19, keepBuffer: 1, updateWhenIdle: true, updateWhenZooming: false };
  const layers = {
    street: L.tileLayer(street, { ...common, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>' }),
    hd: L.tileLayer(hd, { ...common, maxNativeZoom: 19, attribution: hdCredits }),
    satellite: L.tileLayer(eox, { ...common, maxNativeZoom: 14, attribution: credits })
  };
  const labelsLayer = L.tileLayer(labels, { ...common, maxNativeZoom: 18, attribution: '&copy; <a href="https://www.esri.com/">Esri</a>' });
  let active, fallback = false, styleKey = "", hadTile = false;
  // نوع الخريطة المختار في الجلسة الحالية فقط — البداية دايمًا على الافتراضي
  let baseChoice = defaults.base;
  for (const [key, tile] of Object.entries(layers)) {
    tile.on("loading", () => { if (active === key) hadTile = false; });
    tile.on("tileload", () => { if (active === key) { hadTile = true; if (!fallback) onReady(); } });
    tile.on("load", () => { if (active !== key || hadTile || container.querySelector(".leaflet-tile-loaded")) return;
      if (key === "hd" && !fallback) {
        fallback = true; active = "satellite"; map.removeLayer(layers.hd); layers.satellite.addTo(map);
        onError("Satellite HD could not load. Showing Satellite basic.");
      } else onError(); });
  }
  const sync = () => {
    const { rep, visit, color, line, names } = mapAppearance;
    const base = baseChoice;
    if (base !== active && !(fallback && base === "hd" && active === "satellite")) {
      fallback = false;
      if (active) map.removeLayer(layers[active]);
      active = base; hadTile = false; layers[base].addTo(map); onReady();
    }
    // الأسماء بتظهر مع Satellite HD بس (hybrid)
    if (active === "hd" && !map.hasLayer(labelsLayer)) labelsLayer.addTo(map);
    if (active !== "hd" && map.hasLayer(labelsLayer)) map.removeLayer(labelsLayer);
    for (const b of layersMenu.getContainer().querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.layer === active));
    const key = `${rep}|${visit}|${color}|${line}|${names}`;
    if (key !== styleKey) { styleKey = key; draw(mapAppearance); }
  };
  const layersMenu = L.control({position:"topleft"});
  layersMenu.onAdd = () => {
    const el = L.DomUtil.create("details", "sernova-layer-control");
    el.innerHTML = '<summary aria-label="Base map layers" title="Base map layers"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8 12 3l10 5-10 5zM3 12l9 5 9-5M3 16l9 5 9-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></summary><div><button data-layer="street" type="button">Roadmap (street)</button><button data-layer="hd" type="button">Satellite HD</button><button data-layer="satellite" type="button">Satellite basic</button></div>';
    L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
    for (const b of el.querySelectorAll("button")) b.onclick = () => {
      fallback = false; baseChoice = b.dataset.layer; sync(); el.open = false;
    };
    return el;
  };
  layersMenu.addTo(map);
  map.on("click", () => { layersMenu.getContainer().open = false; });
  const dispose = () => subs.delete(sync);
  map.once("unload", dispose);
  subs.add(sync); sync();
}

const viewKey = id => `sernova-session-map-${id}`;
export function setTrackingViewport(map, id, pins, lastPoint, fallback = [27.2579, 33.8116]) {
  try { const remembered = JSON.parse(sessionStorage.getItem(viewKey(id))); if (remembered && remembered.latLng?.length === 2 && Number.isFinite(remembered.zoom)) map.setView(remembered.latLng, remembered.zoom); } catch {}
  if (!map._loaded) {
    if (pins.length >= 2) map.fitBounds(pins, { padding: [42, 75], maxZoom: 13 });
    else map.setView(pins[0] || lastPoint || fallback, 13);
  }
  const write = () => { try { const c = map.getCenter(); sessionStorage.setItem(viewKey(id), JSON.stringify({ latLng: [c.lat, c.lng], zoom: map.getZoom() })); } catch {} };
  map.on("moveend", write);
}
