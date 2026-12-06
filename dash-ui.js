import { esc } from "./shared-utils.js";
import { LOC_STATUS } from "./shared-constants.js";

import { translateTree, t, dateLoc } from "./shared-i18n.js";
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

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
  const ms = modal ? Math.min(7000, Math.max(3000, 1750 + len * 45)) : Math.min(4500, Math.max((o.ms || 3500) / 2, 1300 + len * 30));
  bg.querySelector(".note-bar i").style.animationDuration = ms + "ms";
  document.body.appendChild(bg);
  translateTree(bg);
  let done = false;
  const close = () => { if (done) return; done = true; bg.classList.add("out"); setTimeout(() => { bg.remove(); after(); }, 450); };
  bg.querySelector(".note-box").onclick = close; setTimeout(close, ms);
}
export function noteBox(text, from) { showPop(text, { type: "note", head: from, modal: true }); }
export function toast(msg, type = "inf", ms = 1900) { showPop(msg, { type, ms }); }

// نافذة منبثقة منظمة (Bootstrap Modal)
export function modal(title, body, { size = "", footer = "", onMount } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "modal fade"; wrap.tabIndex = -1;
  wrap.innerHTML = `<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable ${size}"><div class="modal-content">
    <div class="modal-header"><h5 class="modal-title">${title}</h5><button type="button" class="btn-close ms-0 me-auto" data-bs-dismiss="modal"></button></div>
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
export function confirmBox(msg, okText = "تأكيد", danger = false) {
  return new Promise(res => {
    let ok = false;
    const api = modal("تأكيد", `<p class="fw-bold mb-0">${msg}</p>`, {
      footer: `<button class="btn btn-soft" data-bs-dismiss="modal">إلغاء</button><button class="btn ${danger ? "btn-danger" : "btn-navy"}" id="cf-ok">${okText}</button>`,
      onMount: w => { $("#cf-ok", w).onclick = () => { ok = true; api.close(); }; w.addEventListener("hidden.bs.modal", () => res(ok)); }
    });
  });
}
export const skeleton = (n = 4) => `<div class="row g-3">${Array.from({ length: n }, () => '<div class="col-6 col-lg-3"><div class="skel"></div></div>').join("")}</div>`;
export const empty = (icon, t) => `<div class="empty"><i class="bi ${icon}"></i>${t}</div>`;
export function locBadge(v) { const s = LOC_STATUS[v.locationStatus] || LOC_STATUS.matched; return `<span class="badge-soft b-${s.cls}">${s.label}</span>${v.lowAccuracy ? ` <span class="badge-soft b-gold" title="دقة GPS ضعيفة">${t("دقة ضعيفة")}</span>` : ""}`; }
export function kpi(icon, val, label, cls = "", kind = "") { return `<div class="col-6 col-xl-3"><div class="kpi ${cls} ${kind ? "kpi-click" : ""}" ${kind ? `data-kpi="${kind}" title="${label}"` : ""}><div class="ic"><i class="bi ${icon}"></i></div><div><b>${val}</b><span>${label}</span></div></div></div>`; }

// جدول مع فرز وترقيم صفحات. cols: [{t, render(row), val(row)}]
export function dataTable(host, cols, rows, { pageSize = 25, onRow, sortIdx = null, sortDir = 1 } = {}) {
  let sIdx = sortIdx, dir = sortDir, page = 0;
  const draw = () => {
    let L = rows;
    if (sIdx !== null && cols[sIdx].val) {
      const f = cols[sIdx].val; L = [...rows].sort((a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
    }
    const pages = Math.max(1, Math.ceil(L.length / pageSize)); page = Math.min(page, pages - 1);
    const slice = L.slice(page * pageSize, (page + 1) * pageSize);
    host.innerHTML = rows.length ? `<div class="tbl-wrap"><table class="dt"><thead><tr>${cols.map((c, i) => `<th data-i="${i}" class="${c.cls || ""}">${c.t}${sIdx === i ? (dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${slice.map((r, ri) => `<tr data-r="${page * pageSize + ri}" ${onRow ? 'style="cursor:pointer"' : ""}>${cols.map(c => `<td class="${c.cls || ""}">${c.render(r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="d-flex justify-content-between align-items-center mt-2"><small class="text-secondary">${rows.length} سجل</small>
      <div class="btn-group btn-group-sm"><button class="btn btn-soft" data-pg="-1" ${page === 0 ? "disabled" : ""}>السابق</button><span class="btn btn-soft disabled">${page + 1} / ${pages}</span><button class="btn btn-soft" data-pg="1" ${page >= pages - 1 ? "disabled" : ""}>التالي</button></div></div>`
      : empty("bi-inbox", "لا توجد بيانات");
    host.querySelectorAll("th").forEach(th => th.onclick = () => { const i = +th.dataset.i; if (!cols[i].val) return; dir = sIdx === i ? -dir : 1; sIdx = i; draw(); });
    host.querySelectorAll("[data-pg]").forEach(b => b.onclick = () => { page += +b.dataset.pg; draw(); });
    if (onRow) host.querySelectorAll("tbody tr").forEach(tr => tr.onclick = e => { if (e.target.closest("button,a")) return; onRow(L[+tr.dataset.r]); });
  };
  draw();
}

export function exportXlsx(filename, sheets) {
  // sheets: [{name, headers:[], rows:[[]]}]
  const wb = XLSX.utils.book_new();
  sheets.forEach(s => {
    const ws = XLSX.utils.aoa_to_sheet([s.headers, ...s.rows]);
    ws["!cols"] = s.headers.map((h, i) => ({ wch: Math.min(40, Math.max(String(h).length + 4, ...s.rows.slice(0, 50).map(r => String(r[i] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  });
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(wb, filename);
}

const charts = new Map();
export function chart(id, cfg) {
  const c = document.getElementById(id); if (!c) return;
  if (charts.get(id)) charts.get(id).destroy();
  { const dk = document.documentElement.dataset.theme === "dark"; Chart.defaults.color = dk ? "#93A2B8" : "#6B7686"; Chart.defaults.borderColor = dk ? "#22314A" : "#E9EDF3"; }
  Chart.defaults.font.family = "Cairo"; Chart.defaults.locale = dateLoc();
  { const T = x => (typeof x === "string" ? t(x) : x); if (cfg.data) { if (cfg.data.labels) cfg.data = { ...cfg.data, labels: cfg.data.labels.map(T) }; if (cfg.data.datasets) cfg.data = { ...cfg.data, datasets: cfg.data.datasets.map(ds => ({ ...ds, label: T(ds.label) })) }; } }
  charts.set(id, new Chart(c, { ...cfg, options: { responsive: true, maintainAspectRatio: false, ...(cfg.options || {}) } }));
}
export function destroyCharts() { charts.forEach(c => c.destroy()); charts.clear(); }

// شريط فلاتر مشترك: المندوب، المنطقة، الفترة
export function filterBar({ reps, areas, f, presets = true, extra = "" }) {
  return `<div class="card-x"><div class="filters">
    <div><label>المندوب</label><select class="form-select" id="f-rep"><option value="">كل المناديب</option>${reps.map(r => `<option value="${r.id}" ${f.rep === r.id ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></div>
    <div><label>المنطقة</label><select class="form-select" id="f-area"><option value="">كل المناطق</option>${areas.map(a => `<option ${f.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></div>
    <div><label>من تاريخ</label><input type="date" class="form-control" id="f-from" value="${f.from}"></div>
    <div><label>إلى تاريخ</label><input type="date" class="form-control" id="f-to" value="${f.to}"></div>
    ${presets ? `<div style="flex:none"><label>فترة سريعة</label><div class="btn-group"><button class="btn btn-soft" data-p="today">اليوم</button><button class="btn btn-soft" data-p="week">الأسبوع</button><button class="btn btn-soft" data-p="month">الشهر</button></div></div>` : ""}
    ${extra}</div></div>`;
}
export function bindFilters(root, f, onChange, today, weekStartOf) {
  const rd = () => { f.rep = $("#f-rep", root).value; f.area = $("#f-area", root).value; f.from = $("#f-from", root).value || f.from; f.to = $("#f-to", root).value || f.to; if (f.from > f.to) f.to = f.from; };
  $$("select,input", $(".filters", root)).forEach(i => i.onchange = () => { rd(); onChange(); });
  $$("[data-p]", root).forEach(b => b.onclick = () => {
    f.to = today; f.from = b.dataset.p === "today" ? today : b.dataset.p === "week" ? weekStartOf(today) : today.slice(0, 8) + "01";
    rd2(); onChange(); function rd2() { f.rep = $("#f-rep", root).value; f.area = $("#f-area", root).value; }
  });
}

export const repAvatar = (r, size = 40) => r.photo
  ? `<img src="${esc(r.photo)}" alt="" class="d-inline-block rounded-circle" style="width:${size}px;height:${size}px;object-fit:cover;flex-shrink:0">`
  : `<span class="avatar-fb" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .38)}px">${esc((r.name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(""))}</span>`;
export const pageHead = (title, sub = "", actions = "") => `<div class="ph"><div><h2>${title}</h2>${sub ? `<div class="ph-sub">${sub}</div>` : ""}</div><div class="ph-act">${actions}</div></div>`;
