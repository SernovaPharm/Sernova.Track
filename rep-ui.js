import { esc, normText } from "./shared-utils.js";
import { toast as slimToast } from "./shared-toast.js";
import { translateTree } from "./shared-i18n.js";
import { LOC_STATUS } from "./shared-constants.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// v2.17: إشعار صغير تحت الشاشة بدل البوكس الكبير في النص
export function toast(msg, type = "inf", ms) { slimToast(msg, type, ms); }

// ===== Notification mmيز: إطار ذهبي بخط mختلف يظهر وسط الشاشة then يختفي وحده =====
const POP = { ok: ["done", "bi-check-circle-fill"], err: ["Alert", "bi-exclamation-triangle-fill"], inf: ["Notification", "bi-bell-fill"], note: ["Message from the manager", "bi-envelope-paper-heart-fill"] };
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
  translateTree(bg);
  const len = String(text).length;
  const ms = modal ? Math.min(7000, Math.max(3000, 1750 + len * 45)) : Math.min(4500, Math.max((o.ms || 3500) / 2, 1300 + len * 30));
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
  bg.innerHTML = `<section class="sheet" role="dialog" aria-modal="true"><div class="grab" aria-hidden="true"></div>${html}</section>`;
  const panel = $(".sheet", bg), heading = panel.querySelector("h5, h4");
  if (heading) { heading.id ||= `rep-sheet-${Math.random().toString(36).slice(2)}`; panel.setAttribute("aria-labelledby", heading.id); }
  const primary = panel.querySelector('#f-save,#df-save,#im-ok,#p-ok,[data-use],.work-request-form button[type="submit"]');
  if (primary) (primary.parentElement === panel ? primary : primary.parentElement).classList.add("rep-sheet-action");
  root.appendChild(bg);
  translateTree(bg);
  document.body.style.overflow = "hidden";
  const close = () => { bg.remove(); if (!root.children.length) document.body.style.overflow = ""; };
  bg.addEventListener("mousedown", e => { if (e.target === bg) close(); });
  bg.addEventListener("click", e => { if (e.target.closest("[data-close]")) close(); });
  onMount && onMount(panel, close);
  return close;
}

export function confirmBox(message, okText = "Confirm", danger = false) {
  return new Promise(res => {
    let done = false;
    const close = openSheet(`
      <div class="text-center mb-3"><i class="bi ${danger ? "bi-exclamation-triangle text-danger" : "bi-question-circle text-warning"}" style="font-size:2.4rem"></i></div>
      <p class="text-center fw-bold mb-4">${message}</p>
      <div class="d-flex gap-2"><button class="btn btn-soft flex-fill" data-close>Cancel</button>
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
  return s.label ? `<span class="badge-soft b-${s.cls}">${s.label}</span>` : "";
}


// قائmة اختيار قابلة للSearch بأي حرف from الاسm. always=true تبقى Menu ظاهرة,  وإلا تظهر عند التركيز
export function searchList(inp, getItems, onPick, { always = false, max = 60, emptyText = "No results", icon = "bi-person-badge", normalize = normText } = {}) {
  const panel = document.createElement("div"); panel.className = "pl-box"; panel.style.display = always ? "" : "none";
  inp.parentNode.insertBefore(panel, inp.nextSibling);
  const draw = () => {
    const q = normText(inp.value), all = getItems(), list = all.filter(x => !q || normalize(x).includes(q)).slice(0, max);
    panel.innerHTML = list.length ? list.map((x, i) => `<button type="button" class="pl-it" data-i="${i}"><i class="bi ${icon}"></i><span>${esc(x)}</span></button>`).join("") : `<div class="pl-empty">${all.length ? emptyText : "The list is empty"}</div>`;
    panel._list = list;
  };
  const show = () => { draw(); panel.style.display = ""; };
  inp.addEventListener("input", show);
  if (!always) { inp.addEventListener("focus", () => { show(); setTimeout(() => { try { inp.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {} }, 380); }); inp.addEventListener("blur", () => setTimeout(() => { panel.style.display = "none"; }, 180)); }
  panel.addEventListener("pointerdown", e => e.preventDefault());
  panel.addEventListener("click", e => {
    const b = e.target.closest("[data-i]"); if (!b) return;
    const v = panel._list[+b.dataset.i]; if (v == null) return;
    onPick(v); if (!always) panel.style.display = "none";
  });
  if (always) draw();
  return { refresh: draw };
}

// حقل وسوm (fromتجات / عينات)
export function chipInput(root, { placeholder, suggestionsKey, initial = [], extra = [], catalogOnly = false, productKey = String }) {
  const items = [...initial];
  let saved = [];
  if (suggestionsKey) { try { saved = JSON.parse(localStorage.getItem(suggestionsKey) || "[]"); } catch {} }
  const suggestions = () => catalogOnly ? extra() : [...new Set([...extra, ...(Array.isArray(saved) ? saved : [])])];
  const canAdd = v => !!v && !items.some(item => productKey(item) === productKey(v)) && items.length < 20;
  const currentValue = v => catalogOnly ? suggestions().find(s => productKey(s) === productKey(v)) : v;
  root.innerHTML = `<div class="chips"></div><div class="input-group"><input class="form-control" autocomplete="off" placeholder="${placeholder}" enterkeyhint="done">
    <button type="button" class="btn btn-soft"><i class="bi bi-plus-lg"></i></button></div>`;
  const box = root.querySelector(".chips"), inp = root.querySelector("input");
  const grp = root.querySelector(".input-group"); const holder = document.createElement("div"); holder.className = "pl-wrap"; grp.parentNode.insertBefore(holder, grp); holder.appendChild(grp);
  const list = searchList(inp, () => suggestions().filter(canAdd), v => { const selected = currentValue(v); if (canAdd(selected)) items.push(selected); inp.value = ""; draw(); }, { emptyText: catalogOnly ? "No matching active products" : "No results. Type a name and tap +", normalize: catalogOnly ? productKey : normText, icon: "bi-capsule" });
  const draw = () => {
    box.innerHTML = items.map((t, i) => `<span class="chip">${esc(t)}<button type="button" data-i="${i}">×</button></span>`).join("");
  };
  const add = () => {
    const v = inp.value.replace(/[, ,]+$/, "").trim();
    const selected = currentValue(v);
    if (v && catalogOnly && !selected) { list.refresh(); return; }
    if (canAdd(selected) && selected.length <= 80) items.push(selected);
    inp.value = ""; draw();
  };
  inp.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } });
  root.querySelector("button.btn-soft").onclick = add;
  box.addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) { items.splice(+b.dataset.i, 1); draw(); } });
  draw();
  return {
    get: () => { add(); if (catalogOnly && inp.value.trim()) throw new Error("Choose a product from the current list."); return [...items]; },
    refresh: () => { if (document.activeElement === inp) list.refresh(); },
    remember: () => { if (suggestionsKey && !catalogOnly) { const all = [...new Set([...items, ...suggestions()])].slice(0, 60); try { localStorage.setItem(suggestionsKey, JSON.stringify(all)); } catch {} } }
  };
}
