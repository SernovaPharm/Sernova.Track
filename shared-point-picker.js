// اختيار نقطة من الخريطة في الداشبورد (From/To في مصروف العربية وغيره)
// بيرجّع الإحداثيات كأرقام، وبيسمح كمان بكتابة الإحداثيات يدويًا.
import { ensureLeaflet } from "./shared-libs.js";
import { setupMapStyle } from "./shared-map-style.js";
import { modal } from "./dash-ui.js";
import { esc } from "./shared-utils.js";

const num = (v) => (v === "" || v == null ? NaN : Number(v));
export const pointText = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}` : "");

export function openPointPicker(title, current, onPick) {
  const start = current && Number.isFinite(current.lat) && Number.isFinite(current.lng) ? current : null;
  const body = `<div id="pk-map" style="height:320px;border-radius:12px;overflow:hidden;background:#dfe8f2"></div>
    <div class="row g-2 mt-1">
      <div class="col-6"><label class="form-label small" for="pk-lat">Latitude</label><input class="form-control" id="pk-lat" inputmode="decimal" placeholder="27.257900" value="${start ? start.lat.toFixed(6) : ""}"></div>
      <div class="col-6"><label class="form-label small" for="pk-lng">Longitude</label><input class="form-control" id="pk-lng" inputmode="decimal" placeholder="33.811600" value="${start ? start.lng.toFixed(6) : ""}"></div>
    </div>
    <p class="small text-secondary mt-2 mb-0" id="pk-help">Tap the map or drag the pin. You can also type the coordinates.</p>`;
  modal(esc(title), body, {
    size: "modal-lg",
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-3" id="pk-use" ${start ? "" : "disabled"}>Use point</button>`,
    onMount: (w, api) => {
      const latEl = w.querySelector("#pk-lat"), lngEl = w.querySelector("#pk-lng"), help = w.querySelector("#pk-help"), use = w.querySelector("#pk-use");
      let map = null, pin = null, selected = start;
      const paint = () => {
        const ok = selected && Number.isFinite(selected.lat) && Number.isFinite(selected.lng) && Math.abs(selected.lat) <= 90 && Math.abs(selected.lng) <= 180;
        use.disabled = !ok;
        if (!ok) return;
        latEl.value = selected.lat.toFixed(6); lngEl.value = selected.lng.toFixed(6);
        if (!map) return;
        if (pin) { pin.setLatLng([selected.lat, selected.lng]); return; }
        pin = window.L.marker([selected.lat, selected.lng], { draggable: true, title: "Selected point", alt: "Selected point" }).addTo(map);
        pin.on("dragend", () => { const p = pin.getLatLng().wrap(); selected = { lat: p.lat, lng: p.lng }; paint(); });
      };
      const fromInputs = () => {
        const lat = num(latEl.value.trim()), lng = num(lngEl.value.trim());
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { selected = null; use.disabled = true; return; }
        selected = { lat, lng }; paint();
        if (map) map.setView([lat, lng], Math.max(map.getZoom(), 15));
      };
      latEl.onchange = fromInputs; lngEl.onchange = fromInputs;
      use.onclick = () => { if (selected) { onPick({ lat: selected.lat, lng: selected.lng }); api.close(); } };
      ensureLeaflet().then((ready) => {
        if (!w.isConnected) return;
        const host = w.querySelector("#pk-map");
        if (!ready || !window.L) { help.textContent = "The map could not load. Type the coordinates above."; return; }
        map = window.L.map(host, { scrollWheelZoom: false, maxZoom: 19 }).setView(start ? [start.lat, start.lng] : [26.8, 30.8], start ? 16 : 6);
        setupMapStyle(window.L, map, w, { draw: () => {}, onError: (m) => { help.textContent = m || "Map tiles could not load. Type the coordinates above."; } });
        map.on("click", (e) => { const p = e.latlng.wrap(); selected = { lat: p.lat, lng: p.lng }; paint(); });
        paint();
        // النافذة بتفتح بأنيميشن، فالخريطة لازم تعيد قياس نفسها بعد ما الحجم يثبت
        const resize = () => { if (w.isConnected && map) map.invalidateSize({ pan: false }); };
        requestAnimationFrame(resize); setTimeout(resize, 260); setTimeout(resize, 620);
      });
    }
  });
}
