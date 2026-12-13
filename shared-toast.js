// v2.17: إشعار موحّد صغير: شريط رفيع تحت الشاشة، سطر واحد، أيقونة صغيرة، ويختفي لوحده بعد 2–3 ثواني.
import { translateTree } from "./shared-i18n.js";

const ICON = { ok: "bi-check-circle-fill", err: "bi-exclamation-triangle-fill", inf: "bi-info-circle-fill", note: "bi-envelope-paper-heart-fill" };
const COLOR = { ok: "#3ECF8E", err: "#FF7A7A", inf: "#C9A24B", note: "#C9A24B" };

export function toast(msg, type = "inf", ms) {
  try {
    const text = String(msg == null ? "" : msg).replace(/\s+/g, " ").trim();
    if (!text) return;
    const kind = ICON[type] ? type : "inf";
    let wrap = document.getElementById("pt-toasts");
    if (!wrap) { wrap = document.createElement("div"); wrap.id = "pt-toasts"; wrap.className = "pt-toasts"; document.body.appendChild(wrap); }
    // لو شريط تثبيت التطبيق ظاهر تحت، نرفع الإشعار فوقه
    try { wrap.classList.toggle("above-inst", !!(document.getElementById("inst-bar") || document.getElementById("inst-bar-pill"))); } catch (e) {}
    const el = document.createElement("div");
    el.className = "pt-toast t-" + kind;
    el.setAttribute("role", "status");
    el.innerHTML = `<i class="bi ${ICON[kind]}" style="color:${COLOR[kind]}"></i><span></span>`;
    el.querySelector("span").textContent = text;
    wrap.appendChild(el);
    try { translateTree(el); } catch (e) {}
    const life = Math.min(3000, Math.max(2000, Number(ms) || (kind === "err" ? 2800 : 2300)));
    requestAnimationFrame(() => el.classList.add("in"));
    setTimeout(() => { el.classList.remove("in"); setTimeout(() => el.remove(), 240); }, life);
    while (wrap.children.length > 3) wrap.firstElementChild.remove();
  } catch (e) {}
}
