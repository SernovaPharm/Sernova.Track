import { esc } from "./shared-utils.js";
import { ensureXlsx } from "./shared-libs.js";
import { LOC_STATUS } from "./shared-constants.js";

import { translateTree, t, tExact, dateLoc, getLang } from "./shared-i18n.js";
import { toast as slimToast } from "./shared-toast.js";
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ===== إشعار مميز: إطار ذهبي بخط مختلف يظهر وسط الشاشة ثم يختفي وحده =====
const POP = { ok: ["Done", "bi-check-circle-fill"], err: ["Alert", "bi-exclamation-triangle-fill"], inf: ["Notification", "bi-bell-fill"], note: ["Message from manager", "bi-envelope-paper-heart-fill"] };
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
  const ms = modal ? Math.min(7000, Math.max(3000, 1750 + len * 45)) : Math.min(4500, Math.max((o.ms || 3500) / 2, 1300 + len * 30));
  bg.querySelector(".note-bar i").style.animationDuration = ms + "ms";
  document.body.appendChild(bg);
  translateTree(bg);
  let done = false;
  const close = () => { if (done) return; done = true; bg.classList.add("out"); setTimeout(() => { bg.remove(); after(); }, 450); };
  bg.querySelector(".note-box").onclick = close; setTimeout(close, ms);
}
export function noteBox(text, from) { showPop(text, { type: "note", head: from, modal: true }); }
// v2.17: إشعار صغير تحت الشاشة بدل البوكس الكبير في النص
export function toast(msg, type = "inf", ms) { slimToast(msg, type, ms); }

// نافذة منبثقة منظمة (Bootstrap Modal)
export function modal(title, body, { size = "", footer = "", onMount } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "modal fade"; wrap.tabIndex = -1;
  wrap.innerHTML = `<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable ${size}"><div class="modal-content">
    <button type="button" class="m-x" data-bs-dismiss="modal" aria-label="Close" title="Close"><i class="bi bi-x-lg"></i></button>
    <div class="modal-header"><h5 class="modal-title">${title}</h5></div>
    <div class="modal-body">${body}</div>${footer ? `<div class="modal-footer border-0">${footer}</div>` : ""}</div></div>`;
  $("#modal-root").appendChild(wrap);
  const m = new bootstrap.Modal(wrap);
  wrap.addEventListener("hidden.bs.modal", () => { m.dispose(); wrap.remove(); });
  const api = { el: wrap, close: () => m.hide() };
  translateTree(wrap);
  onMount && onMount(wrap, api);
  m.show();
  return api;
}
// رسالة منع: بتشرح سبب رفض العملية وبتقفل بس (مفيش زرار تنفيذ)
export function blockedMsg(title, msg) {
  return modal(title, `<div class="alert alert-warning py-2 mb-0">${msg}</div>`, { footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Close</button>` });
}
// مودال تأكيد مستقل تمامًا عن Bootstrap: أوفرلاي غامق + كارت في النص + زرارين كبار
export function confirmBox(msg, okText = "Confirm", danger = false) {
  return new Promise(res => {
    const bg = document.createElement("div");
    bg.className = "cf-bg";
    bg.innerHTML = `<div class="cf-card" role="dialog" aria-modal="true" aria-labelledby="cf-t">
      <div class="cf-ic ${danger ? "cf-bad" : "cf-ok"}"><i class="bi ${danger ? "bi-exclamation-triangle-fill" : "bi-question-lg"}"></i></div>
      <h5 class="cf-t" id="cf-t">Confirm</h5>
      <p class="cf-m">${msg}</p>
      <div class="cf-b"><button type="button" class="cf-y ${danger ? "cf-danger" : ""}">${okText}</button><button type="button" class="cf-n">Cancel</button></div>
    </div>`;
    document.body.appendChild(bg);
    translateTree(bg);
    let fin = false;
    const end = v => { if (fin) return; fin = true; bg.classList.remove("in"); setTimeout(() => { bg.remove(); res(v); }, 170); };
    bg.querySelector(".cf-y").onclick = () => end(true);
    bg.querySelector(".cf-n").onclick = () => end(false);
    bg.onclick = e => { if (e.target === bg) end(false); };
    const key = e => { if (e.key === "Escape") { document.removeEventListener("keydown", key); end(false); } };
    document.addEventListener("keydown", key);
    requestAnimationFrame(() => bg.classList.add("in"));
    setTimeout(() => { try { bg.querySelector(".cf-y").focus(); } catch (e) {} }, 80);
  });
}
export const skeleton = (n = 4) => `<div class="row g-3">${Array.from({ length: n }, () => '<div class="col-6 col-lg-3"><div class="skel"></div></div>').join("")}</div>`;
export const empty = (icon, t) => `<div class="empty"><i class="bi ${icon}"></i>${t}</div>`;
export function locBadge(v) { const s = LOC_STATUS[v.locationStatus] || LOC_STATUS.matched; const chip = s.label ? `<span class="badge-soft b-${s.cls}">${s.label}</span>` : ""; return chip + (v.lowAccuracy ? ` <span class="badge-soft b-gold" title="Weak GPS accuracy">${t("Low accuracy")}</span>` : ""); }
export function kpi(icon, val, label, cls = "", kind = "") { return `<div class="col-6 col-xl-3"><div class="kpi ${cls} ${kind ? "kpi-click" : ""}" ${kind ? `data-kpi="${kind}" title="${label}"` : ""}><div class="ic"><i class="bi ${icon}"></i></div><div><b>${val}</b><span>${label}</span></div></div></div>`; }

// جدول مع فرز وترقيم صفحات. cols: [{t, render(row), val(row)}]
// bulk: { noun, idOf, warn, onDelete(rows), reload } — وضع «تحديد» لحذف أكثر من عنصر مرة واحدة
export function dataTable(host, cols, rows, { pageSize = 25, onRow, sortIdx = null, sortDir = 1, rowCls = null, bulk = null } = {}) {
  let sIdx = sortIdx, dir = sortDir, page = 0, mode = false;
  const idOf = bulk && bulk.idOf ? bulk.idOf : r => (r && r.id != null ? r.id : "");
  const sel = new Set();
  const noun = (bulk && bulk.noun) || "items";
  const cNoun = (bulk && bulk.confirmNoun) || noun;
  const one = (bulk && bulk.one) || ("1 item");
  const en = getLang() === "en";
  const count = n => (n === 1 ? t(one) : (en ? `${n} ${t(cNoun)}` : `${n} of ${cNoun}`));

  const bar = () => {
    if (!bulk) return "";
    if (!mode) return `<div class="dt-bulk no-print"><button class="btn btn-soft btn-sm" data-bulk="on"><i class="bi bi-check2-square ms-1"></i> ${t("Select")}</button><span class="dt-hint">${t("Tick more than one row to delete them together")}</span></div>`;
    const n = sel.size;
    return `<div class="dt-bulk no-print">
      <button class="btn btn-soft btn-sm" data-bulk="all">${t("Select all")} (${rows.length})</button>
      <button class="btn btn-soft btn-sm" data-bulk="none">${t("Clear selection")}</button>
      <button class="btn btn-danger btn-sm" data-bulk="del" ${n ? "" : "disabled"}><i class="bi bi-trash ms-1"></i> ${t("Delete")} (${n})</button>
      <button class="btn btn-soft btn-sm" data-bulk="off">${t("Exit select mode")}</button>
      <span class="dt-hint">${n ? `${count(n)} ${t("selected")}` : t("Tick what you want to delete")}</span>
    </div>`;
  };

  const draw = () => {
    let L = rows;
    if (sIdx !== null && cols[sIdx].val) {
      const f = cols[sIdx].val; L = [...rows].sort((a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
    }
    const pages = Math.max(1, Math.ceil(L.length / pageSize)); page = Math.min(page, pages - 1);
    const slice = L.slice(page * pageSize, (page + 1) * pageSize);
    const allOn = rows.length > 0 && rows.every(r => sel.has(String(idOf(r))));
    const ck = mode ? `<th class="dt-ck"><input type="checkbox" id="dt-all" ${allOn ? "checked" : ""} title="Select all"></th>` : "";
    host.innerHTML = bar() + (rows.length ? `<div class="tbl-wrap"><table class="dt"><thead><tr>${ck}${cols.map((c, i) => `<th data-i="${i}" class="${c.cls || ""}">${c.t}${sIdx === i ? (dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${slice.map((r, ri) => { const id = String(idOf(r)); const on = sel.has(id);
        return `<tr data-r="${page * pageSize + ri}" class="${[rowCls ? rowCls(r) : "", on ? "dt-sel" : ""].filter(Boolean).join(" ")}" ${onRow && !mode ? 'style="cursor:pointer"' : ""}>${mode ? `<td class="dt-ck"><input type="checkbox" class="form-check-input" data-sel="${esc(id)}" ${on ? "checked" : ""}></td>` : ""}${cols.map(c => `<td class="${c.cls || ""}">${c.render(r)}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>
      <div class="d-flex justify-content-between align-items-center mt-2"><small class="text-secondary">${rows.length} records</small>
      <div class="btn-group btn-group-sm"><button class="btn btn-soft" data-pg="-1" ${page === 0 ? "disabled" : ""}>Previous</button><span class="btn btn-soft disabled">${page + 1} / ${pages}</span><button class="btn btn-soft" data-pg="1" ${page >= pages - 1 ? "disabled" : ""}>Next</button></div></div>`
      : empty("bi-inbox", "No data"));
    host.querySelectorAll("th[data-i]").forEach(th => th.onclick = () => { const i = +th.dataset.i; if (!cols[i].val) return; dir = sIdx === i ? -dir : 1; sIdx = i; draw(); });
    host.querySelectorAll("[data-pg]").forEach(b => b.onclick = () => { page += +b.dataset.pg; draw(); });
    if (bulk) {
      const b = (k) => host.querySelector(`[data-bulk="${k}"]`);
      const on = b("on"), all = b("all"), none = b("none"), del = b("del"), off = b("off");
      if (on) on.onclick = () => { mode = true; sel.clear(); draw(); };
      if (off) off.onclick = () => { mode = false; sel.clear(); draw(); };
      if (none) none.onclick = () => { sel.clear(); draw(); };
      if (all) all.onclick = () => { if (sel.size === rows.length) sel.clear(); else rows.forEach(r => sel.add(String(idOf(r)))); draw(); };
      if (del) del.onclick = async () => {
        const picked = rows.filter(r => sel.has(String(idOf(r))));
        if (!picked.length) return;
        const ok = await confirmBox(`${t("Delete")} ${count(picked.length)} ${t("permanently?")}${bulk.warn ? " " + t(bulk.warn) : ""}`, t("Delete"), true);
        if (!ok) return;
        del.disabled = true;
        try {
          await bulk.onDelete(picked);
          toast(`${t("Deleted")} ${count(picked.length)}`, "ok");
          sel.clear(); mode = false;
          if (bulk.reload) bulk.reload(); else draw();
        } catch (e) {
          toast(bulk.errText ? bulk.errText(e) : t("Could not delete. Try again."), "err");
          del.disabled = false;
        }
      };
      const head = host.querySelector("#dt-all");
      if (head) head.onchange = () => { if (head.checked) rows.forEach(r => sel.add(String(idOf(r)))); else sel.clear(); draw(); };
      host.querySelectorAll("[data-sel]").forEach(c => c.onchange = () => { const id = c.dataset.sel; if (c.checked) sel.add(id); else sel.delete(id); draw(); });
    }
    if (onRow) host.querySelectorAll("tbody tr").forEach(tr => tr.onclick = e => {
      if (e.target.closest("button,a,input")) return;
      const r = L[+tr.dataset.r];
      if (mode) { const id = String(idOf(r)); if (sel.has(id)) sel.delete(id); else sel.add(id); draw(); return; }
      onRow(r);
    });
  };
  draw();
}

export async function exportXlsx(filename, sheets) {
  if (!(await ensureXlsx())) { toast("Could not load the Excel reader. The file vendor/xlsx.full.min.js is missing from the app folder.", "err", 7000); return; }
  // sheets: [{name, headers:[], rows:[[]]}]
  const wb = XLSX.utils.book_new();
  sheets.forEach(s => {
    const ws = XLSX.utils.aoa_to_sheet([s.headers.map(h => tExact(h)), ...s.rows.map(r => r.map(c => tExact(c)))]);
    ws["!cols"] = s.headers.map((h, i) => ({ wch: Math.min(40, Math.max(String(h).length + 4, ...s.rows.slice(0, 50).map(r => String(r[i] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, tExact(s.name).slice(0, 31));
  });
  wb.Workbook = { Views: [{ RTL: getLang() === "ar" }] };
  XLSX.writeFile(wb, filename);
}

const charts = new Map();
export function chart(id, cfg) {
  const c = document.getElementById(id); if (!c) return;
  // لو مكتبة الرسوم ما اتحملتش (إنترنت مقطوع أو CDN محجوب) الصفحة تكمل من غير رسم
  if (typeof window.Chart !== "function") return;
  if (charts.get(id)) charts.get(id).destroy();
  { const dk = document.documentElement.dataset.theme === "dark"; if (Chart.defaults) { Chart.defaults.color = dk ? "#93A2B8" : "#6B7686"; Chart.defaults.borderColor = dk ? "#22314A" : "#E9EDF3"; } }
  if (Chart.defaults && Chart.defaults.font) { Chart.defaults.font.family = "Cairo"; Chart.defaults.locale = dateLoc(); }
  { const T = x => (typeof x === "string" ? t(x) : x); if (cfg.data) { if (cfg.data.labels) cfg.data = { ...cfg.data, labels: cfg.data.labels.map(T) }; if (cfg.data.datasets) cfg.data = { ...cfg.data, datasets: cfg.data.datasets.map(ds => ({ ...ds, label: T(ds.label) })) }; } }
  charts.set(id, new Chart(c, { ...cfg, options: { responsive: true, maintainAspectRatio: false, ...(cfg.options || {}) } }));
}
export function destroyCharts() { charts.forEach(c => c.destroy()); charts.clear(); }

// شريط فلاتر مشترك: المندوب، المنطقة، الفترة
export function filterBar({ reps, areas, f, presets = true, extra = "" }) {
  return `<div class="card-x"><div class="filters">
    <div><label>Rep</label>${picker({ id: "f-rep", allLabel: "All reps", placeholder: "Type a rep name", value: f.rep || "", items: reps.map(r => ({ v: r.id, label: r.name, sub: [r.code, r.area].filter(Boolean).join(" · ") })) })}</div>
    <div><label>Area</label><select class="form-select" id="f-area"><option value="">All areas</option>${areas.map(a => `<option ${f.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></div>
    <div><label>From date</label><input type="date" class="form-control" id="f-from" value="${f.from}"></div>
    <div><label>To date</label><input type="date" class="form-control" id="f-to" value="${f.to}"></div>
    ${presets ? `<div style="flex:none"><label>Quick range</label><div class="btn-group"><button class="btn btn-soft" data-p="today">Today</button><button class="btn btn-soft" data-p="week">Week</button><button class="btn btn-soft" data-p="month">Month</button></div></div>` : ""}
    ${extra}</div></div>`;
}
export function bindFilters(root, f, onChange, today, weekStartOf) {
  const rd = () => { f.rep = $("#f-rep", root).value; f.area = $("#f-area", root).value; f.from = $("#f-from", root).value || f.from; f.to = $("#f-to", root).value || f.to; if (f.from > f.to) f.to = f.from; };
  $$("select,input[type=date]", $(".filters", root)).forEach(i => i.onchange = () => { rd(); onChange(); });
  $$("[data-pk]", $(".filters", root)).forEach(box => bindPicker(root, box.dataset.pk, () => { rd(); onChange(); }));
  $$("[data-p]", root).forEach(b => b.onclick = () => {
    f.to = today; f.from = b.dataset.p === "today" ? today : b.dataset.p === "week" ? weekStartOf(today) : today.slice(0, 8) + "01";
    rd2(); onChange(); function rd2() { f.rep = $("#f-rep", root).value; f.area = $("#f-area", root).value; }
  });
}

export const repAvatar = (r, size = 40) => r.photo
  ? `<img src="${esc(r.photo)}" alt="" class="d-inline-block rounded-circle" style="width:${size}px;height:${size}px;object-fit:cover;flex-shrink:0">`
  : `<span class="avatar-fb" data-nt style="width:${size}px;height:${size}px;font-size:${Math.round(size * .38)}px">${esc((r.name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(""))}</span>`;
export const pageHead = (title, sub = "", actions = "") => `<div class="ph"><div><h2>${title}</h2>${sub ? `<div class="ph-sub">${sub}</div>` : ""}</div><div class="ph-act">${actions}</div></div>`;

/* ===== v1.54: هوية موحدة للمندوب والدكتور ===== */
export const ini = (n) => (n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");
export const whoRep = (name, sub = "") => `<span class="who who-rep"><span class="kd-tag kd-tag-rep"><i class="bi bi-person-badge"></i>${esc(t("Rep"))}</span><span class="kd-av kd-av-rep" data-nt>${esc(ini(name))}</span><span class="who-t"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></span>`;
export const whoDoc = (name, sub = "") => `<span class="who who-doc"><span class="kd-tag kd-tag-doc"><i class="bi bi-person-vcard"></i>${esc(t("Doctor"))}</span><span class="kd-av kd-av-doc" data-nt>${esc(ini(name))}</span><span class="who-t"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></span>`;

/* v1.55: نسخة الجداول — من غير شريحة الدور لأن عمود الجدول نفسه بيقول الدور */
export const whoRepT = (name, sub = "") => `<span class="who who-rep"><span class="kd-av kd-av-rep" data-nt>${esc(ini(name))}</span><span class="who-t"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></span>`;
export const whoDocT = (name, sub = "") => `<span class="who who-doc"><span class="kd-av kd-av-doc" data-nt>${esc(ini(name))}</span><span class="who-t"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></span>`;

/* ===== v1.54: قائمة بحث للمناديب/المديرين بدل القائمة المنسدلة الطويلة ===== */
export function picker({ id, items, value = "", placeholder = "Type to search", allLabel = "", cls = "" }) {
  // نترجم التسميات وقت الإنشاء (القوائم بتتبني بعد الترجمة الأولى)
  placeholder = t(placeholder); allLabel = allLabel ? t(allLabel) : "";
  const cur = items.find(x => x.v === value);
  const label = cur ? cur.label : (!value ? allLabel : "");
  return `<div class="pk ${cls}" data-pk="${id}">
    <input type="hidden" id="${id}" value="${esc(value)}">
    <input type="text" class="form-control pk-in" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(label)}" aria-label="${esc(placeholder)}">
    <i class="bi bi-search pk-ic"></i>
    <div class="pk-list" hidden>
      ${allLabel ? `<button type="button" class="pk-i" data-v=""><span class="pk-t"><span class="pk-nm">${esc(allLabel)}</span></span></button>` : ""}
      ${items.map(x => `<button type="button" class="pk-i" data-v="${esc(x.v)}"><span class="kd-av kd-av-rep" data-nt>${esc(ini(x.label))}</span><span class="pk-t"><span class="pk-nm">${esc(x.label)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span></button>`).join("")}
    </div></div>`;
}

export function bindPicker(root, id, onChange) {
  const box = root.querySelector(`[data-pk="${id}"]`); if (!box) return null;
  const hid = box.querySelector(`#${id}`), inp = box.querySelector(".pk-in"), list = box.querySelector(".pk-list");
  const items = [...list.querySelectorAll(".pk-i")];
  const norm = (s) => String(s || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
  let idx = -1;
  const place = (retry) => {
    let r = inp.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 16;
    // القائمة تفتح تحت الخانة دايمًا. لو مفيش مساحة تحت، بنزوّد الخانة لفوق شوية وبعدين نحسب تاني
    if (below < 130 && !retry) { try { inp.scrollIntoView({ block: "center" }); } catch (e) {} r = inp.getBoundingClientRect(); }
    list.style.position = "fixed"; list.style.insetInline = "auto"; list.style.bottom = "auto";
    list.style.left = r.left + "px"; list.style.width = r.width + "px";
    list.style.top = (r.bottom + 4) + "px";
    list.style.maxHeight = Math.min(240, Math.max(110, window.innerHeight - r.bottom - 16)) + "px";
  };
  const open = () => { place(); list.hidden = false; box.classList.add("on"); };
  window.addEventListener("scroll", () => { if (!list.hidden) place(); }, true);
  window.addEventListener("resize", () => { if (!list.hidden) place(); });
  const close = () => { list.hidden = true; box.classList.remove("on"); idx = -1; items.forEach(x => x.classList.remove("on")); };
  const labelOf = (v) => { const it = items.find(x => x.dataset.v === v); return it ? it.querySelector(".pk-nm").textContent : ""; };
  const setVal = (v) => { hid.value = v; inp.value = labelOf(v); };
  const filter = () => {
    const q = norm(inp.value); let n = 0;
    items.forEach(it => { const ok = !q || norm(it.textContent).includes(q) || norm(t(it.textContent)).includes(q); it.hidden = !ok; if (ok) n++; });
    let emp = list.querySelector(".pk-emp");
    if (!n) { if (!emp) { emp = document.createElement("div"); emp.className = "pk-emp"; emp.textContent = "No results"; list.appendChild(emp); } }
    else if (emp) emp.remove();
    open();
  };
  const choose = (it) => { setVal(it.dataset.v); close(); onChange && onChange(it.dataset.v); };
  inp.addEventListener("focus", () => { if (inp.value === labelOf(hid.value)) inp.value = ""; filter(); });
  inp.addEventListener("input", filter);
  inp.addEventListener("keydown", (e) => {
    const vis = items.filter(x => !x.hidden);
    if (e.key === "Escape") { setVal(hid.value); close(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (list.hidden) return open(); idx = Math.max(0, Math.min(vis.length - 1, idx + (e.key === "ArrowDown" ? 1 : -1))); vis.forEach((x, i) => x.classList.toggle("on", i === idx)); if (vis[idx]) vis[idx].scrollIntoView({ block: "nearest" }); return; }
    if (e.key === "Enter") { e.preventDefault(); const pick = vis[idx >= 0 ? idx : 0]; if (pick) choose(pick); }
  });
  items.forEach(it => it.addEventListener("mousedown", (e) => { e.preventDefault(); choose(it); }));
  box.addEventListener("focusout", () => setTimeout(() => { if (!box.contains(document.activeElement)) { setVal(hid.value); close(); } }, 150));
  setVal(hid.value);
  return { get value() { return hid.value; }, set value(v) { setVal(v); } };
}
