import { esc } from "./shared-utils.js";
import { LOC_STATUS } from "./shared-constants.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function toast(msg, type = "inf", ms = 3500) { showPop(msg, { type, ms }); }

// ===== إشعار مميز: إطار ذهبي بخط مختلف يظهر وسط الشاشة ثم يختفي وحده =====
const POP = { ok: ["تم", "bi-check-circle-fill"], err: ["تنبيه", "bi-exclamation-triangle-fill"], inf: ["إشعار", "bi-bell-fill"], note: ["رسالة من المدير", "bi-envelope-paper-heart-fill"] };
const popQ = []; let popBusy = false;
function showPop(text, o = {}) {
  const type = o.type || "inf", modal = !!o.modal;
  if (modal) { popQ.push({ text, o }); if (!popBusy) nextPop(); return; }
  document.querySelectorAll(".note-bg.tpop").forEach(x => x.remove());
  mountPop(text, o, () => {});
}
function nextPop() { const n = popQ.shift(); if (!n) { popBusy = false; return; } popBusy = true; mountPop(n.text, n.o, nextPop); }
function mountPop(text, o, after) {
  const type = o.type || "inf", modal = !!o.modal, P = POP[type] || POP.inf;
  const bg = document.createElement("div"); bg.className = "note-bg " + (modal ? "mpop" : "tpop") + " t-" + type;
  bg.innerHTML = `<div class="note-box" role="alert"><div class="note-ic"><i class="bi ${P[1]}"></i></div><div class="note-from"></div><div class="note-text"></div><div class="note-bar"><i></i></div></div>`;
  bg.querySelector(".note-from").textContent = o.head || P[0]; bg.querySelector(".note-text").textContent = text;
  const len = String(text).length;
  const ms = modal ? Math.min(14000, Math.max(6000, 3500 + len * 90)) : Math.min(9000, Math.max(o.ms || 3500, 2600 + len * 60));
  bg.querySelector(".note-bar i").style.animationDuration = ms + "ms";
  document.body.appendChild(bg);
  let done = false;
  const close = () => { if (done) return; done = true; bg.classList.add("out"); setTimeout(() => { bg.remove(); after(); }, 450); };
  bg.querySelector(".note-box").onclick = close; setTimeout(close, ms);
}
export function noteBox(text, from) { showPop(text, { type: "note", head: from, modal: true }); }

export function openSheet(html, onMount) {
  const root = $("#sheet-root");
  const bg = document.createElement("div");
  bg.className = "sheet-bg";
  bg.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`;
  root.appendChild(bg);
  document.body.style.overflow = "hidden";
  const close = () => { bg.remove(); if (!root.children.length) document.body.style.overflow = ""; };
  bg.addEventListener("mousedown", e => { if (e.target === bg) close(); });
  bg.addEventListener("click", e => { if (e.target.closest("[data-close]")) close(); });
  onMount && onMount($(".sheet", bg), close);
  return close;
}

export function confirmBox(message, okText = "تأكيد", danger = false) {
  return new Promise(res => {
    let done = false;
    const close = openSheet(`
      <div class="text-center mb-3"><i class="bi ${danger ? "bi-exclamation-triangle text-danger" : "bi-question-circle text-warning"}" style="font-size:2.4rem"></i></div>
      <p class="text-center fw-bold mb-4">${message}</p>
      <div class="d-flex gap-2"><button class="btn btn-soft flex-fill" data-close>إلغاء</button>
      <button class="btn ${danger ? "btn-danger" : "btn-navy"} flex-fill" id="cb-ok">${okText}</button></div>`,
      (sh, cl) => { $("#cb-ok", sh).onclick = () => { done = true; cl(); res(true); }; });
    const obs = new MutationObserver(() => { if (!document.body.contains($(".sheet-bg"))) { obs.disconnect(); if (!done) res(false); } });
    obs.observe($("#sheet-root"), { childList: true });
  });
}

export function skeleton(n = 4) { return Array.from({ length: n }, () => '<div class="skel"></div>').join(""); }
export function empty(icon, text) { return `<div class="empty"><i class="bi ${icon}"></i>${text}</div>`; }
export function locBadge(v) {
  const s = LOC_STATUS[v._pending ? "pending" : v.locationStatus] || LOC_STATUS.matched;
  return `<span class="badge-soft b-${s.cls}">${s.label}</span>`;
}

// حقل وسوم (منتجات / عينات)
export function chipInput(root, { placeholder, suggestionsKey, initial = [], extra = [] }) {
  const items = [...initial];
  const sugg = [...new Set([...extra, ...JSON.parse(localStorage.getItem(suggestionsKey) || "[]")])];
  const id = "dl_" + Math.random().toString(36).slice(2, 7);
  root.innerHTML = `<div class="chips"></div><div class="input-group"><input class="form-control" list="${id}" placeholder="${placeholder}" enterkeyhint="done">
    <button type="button" class="btn btn-soft"><i class="bi bi-plus-lg"></i></button></div>
    <datalist id="${id}">${sugg.map(s => `<option value="${esc(s)}">`).join("")}</datalist>`;
  const box = root.querySelector(".chips"), inp = root.querySelector("input");
  const draw = () => {
    box.innerHTML = items.map((t, i) => `<span class="chip">${esc(t)}<button type="button" data-i="${i}">×</button></span>`).join("");
  };
  const add = () => {
    const v = inp.value.replace(/[،,]+$/, "").trim();
    if (v && !items.includes(v) && v.length <= 80) items.push(v);
    inp.value = ""; draw();
  };
  inp.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } });
  root.querySelector("button.btn-soft").onclick = add;
  box.addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) { items.splice(+b.dataset.i, 1); draw(); } });
  draw();
  return {
    get: () => { add(); return [...items]; },
    remember: () => { const all = [...new Set([...items, ...sugg])].slice(0, 60); localStorage.setItem(suggestionsKey, JSON.stringify(all)); }
  };
}
