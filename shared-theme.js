// المظهر: داكن / فاتح / تلقائي (حسب الجهاز). الافتراضي داكن. الاختيار يُحفظ على الجهاز.
const KEY = "pt-theme";
export function getPref() { try { return localStorage.getItem(KEY) || "dark"; } catch (e) { return "dark"; } }
export function effective() { const p = getPref(); return p === "auto" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : p; }
export function applyTheme() {
  const t = effective(), h = document.documentElement;
  h.setAttribute("data-theme", t); h.setAttribute("data-bs-theme", t);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", t === "dark" ? "#0A1424" : "#0B1F3A");
  window.dispatchEvent(new Event("pt-theme"));
}
export function setPref(p) { try { localStorage.setItem(KEY, p); } catch (e) {} applyTheme(); }
export function themeSegHtml() {
  const p = getPref();
  return `<div class="seg theme-seg">${[["dark", "داكن", "moon-stars"], ["light", "فاتح", "sun"], ["auto", "تلقائي", "circle-half"]].map(([k, t, i]) => `<button type="button" data-th="${k}" class="${p === k ? "active" : ""}"><i class="bi bi-${i} ms-1"></i>${t}</button>`).join("")}</div>`;
}
export function bindThemeSeg(root) {
  root.querySelectorAll("[data-th]").forEach(b => b.onclick = () => { setPref(b.dataset.th); root.querySelectorAll("[data-th]").forEach(x => x.classList.toggle("active", x === b)); });
}
applyTheme();
if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (getPref() === "auto") applyTheme(); });
