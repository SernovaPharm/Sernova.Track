// تحميل المكتبات الثقيلة عند الحاجة بس (Excel / الخريطة) — بدل ما تتحمّل مع أول فتح للتطبيق
// الملفات بقت جوه الحزمة نفسها (vendor/) — مش من CDN، عشان ما تعتمدش على سرعة النت
const LOCAL = {
  xlsx: "./vendor/xlsx.full.min.js",
  leaflet: "./vendor/leaflet.js",
  leafletCss: "./vendor/leaflet.css"
};
const CDN = {
  xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
  leaflet: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js",
  leafletCss: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css"
};
const pending = {};
const script = (src) => new Promise((res, rej) => {
  const s = document.createElement("script");
  s.src = src; s.async = true;
  s.onload = () => res(true);
  s.onerror = () => rej(new Error("Could not load " + src));
  document.head.appendChild(s);
});
const css = (href) => { if (document.querySelector(`link[data-lib="${href}"]`)) return; const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.dataset.lib = href; document.head.appendChild(l); };
const once = (key, fn) => { if (!pending[key]) pending[key] = fn().catch(() => false); return pending[key]; };

export const ensureXlsx = () => (window.XLSX ? Promise.resolve(true)
  : once("xlsx", () => script(LOCAL.xlsx).catch(() => script(CDN.xlsx))));
export const ensureLeaflet = () => {
  if (window.L) return Promise.resolve(true);
  css(LOCAL.leafletCss);
  return once("leaflet", () => script(LOCAL.leaflet).catch(() => script(CDN.leaflet)));
};
