import { state, visitsRange } from "./dash-data.js";
import { visitsIn, doneKeySet } from "./dash-analytics.js";
import { $, filterBar, bindFilters, skeleton, modal } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, haversine, weekStartOf, planItems, pct } from "./shared-utils.js";
import { VISIT_KIND, LOC_STATUS } from "./shared-constants.js";
import { repsList, areasList, newFilters, today, isReady } from "./dash-common.js";
import { visitDetail } from "./dash-visitdetail.js";
import { t } from "./shared-i18n.js";
import { printReport, exportParts } from "./shared-reportkit.js";
import { riskForVisit, riskShort, visitSource } from "./shared-risk.js";

const f = newFilters("today");
let focusRep = ""; // المندوب المحدد للتركيز على مساره
let map = null, token = 0;
let allVisits = [];   // كل زيارات الفترة: محتاجة لحساب الشك في الموقع (تاريخ الزيارات)
const riskOf = v => v._risk || riskForVisit(v, allVisits, state.doctors.get(v.doctorId)?.refLocation);

// دبوس بشكل خرائط جوجل
function pin(color, label) {
  return L.divIcon({ className: "gpin", html: `<div class="gpin-b" style="background:${color}"></div>${label ? `<div class="gpin-n">${label}</div>` : ""}`, iconSize: [22, 32], iconAnchor: [11, 30], popupAnchor: [0, -30] });
}
// دبوس دائري بصورة المندوب (أو حرفين من اسمه)
function repPin(color, name, photo, count, risk) {
  const inner = photo ? `<img src="${esc(photo)}" alt="">` : esc((name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(""));
  const badge = count > 1 ? `<div class="gpin-c">${count}</div>` : "";
  // الزيارة المشكوك في موقعها: الدبوس نفسه بياخد حلقة حمرا + علامة تحذير، عشان تبان من غير ما تفتح
  const flag = risk === "suspect"
    ? `<div class="gpin-ring"></div><div class="gpin-risk"><i class="bi bi-exclamation-triangle-fill"></i></div>`
    : risk === "check" ? `<div class="gpin-risk warn"><i class="bi bi-exclamation-circle-fill"></i></div>` : "";
  const border = risk === "suspect" ? "var(--bad)" : risk === "check" ? "var(--gold)" : color;
  return L.divIcon({ className: "gpin", html: `${flag}<div class="gpin-photo" style="border-color:${border}">${inner}</div>${badge}<div class="gpin-n">${esc(name || "")}</div>`, iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -18] });
}
const C = { ok: "#1E8E5A", bad: "#C62F3E", noref: "#E8890C", planned: "#2D6CDF", client: "#1c2433" };
const PALETTE = ["#0d47a1", "#6a1b9a", "#00695c", "#e65100", "#ad1457", "#283593", "#2e7d32", "#00838f", "#4e342e"];
const repColor = new Map();
function colorOf(rid) { if (!repColor.has(rid)) repColor.set(rid, PALETTE[repColor.size % PALETTE.length]); return repColor.get(rid); }

// نافذة تفاصيل المكان: تفتح عند الضغط على دبوس المندوب
function openPlace(at, order) {
  const first = at[0];
  const rr = state.reps.get(first.repId);
  const d = state.doctors.get(first.doctorId);
  const initials = (first.repName || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");
  const iniDoc = (first.doctorName || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");
  const av = rr && rr.photo ? `<img src="${esc(rr.photo)}" alt="">` : esc(initials);
  const chip = v => LOC_STATUS[v.locationStatus]?.label ? `<span class="badge-soft b-${LOC_STATUS[v.locationStatus].cls || "secondary"}">${esc(t(LOC_STATUS[v.locationStatus].label))}</span>` : "";
  // الشك في الموقع + المسافة + مصدر التسجيل: نفس معلومات تفاصيل الزيارة مختصرة
  const riskPill = r => r.level === "suspect"
    ? `<span class="risk-pill"><i class="bi bi-exclamation-triangle-fill"></i> <span dir="ltr">Fake GPS visit</span><span class="risk-score">${r.score}</span></span>`
    : r.level === "check" ? `<span class="risk-pill warn"><i class="bi bi-exclamation-circle-fill"></i> يحتاج مراجعة<span class="risk-score">${r.score}</span></span>` : "";
  const riskLine = v => {
    const r = riskOf(v);
    const dist = (v.refDistance != null || v.distance != null) ? `<span class="pm-tag">${esc(t("المسافة"))}: ${fmtDist(v.refDistance ?? v.distance)}</span>` : "";
    const src = `<span class="pm-tag">${esc(visitSource(v).label)}</span>`;
    const pill = riskPill(r);
    const why = pill ? `<span class="risk-why">${esc(riskShort(r))}</span>` : (r.level === "unknown" ? `<span class="risk-why" style="color:var(--mut)">${esc(t("مفيش بيانات موقع"))}</span>` : "");
    return `<div class="pm-line">${pill}${why}${dist}${src}</div>`;
  };
  const last = at[at.length - 1];
  // الزيارة المزدوجة واسم المدير الذي كان معه: يظهران بجانب اسم المندوب
  const doubles = at.filter(v => v.visitType === "double");
  const mgrs = [...new Set(doubles.map(v => (v.withManager || "").trim()).filter(Boolean))];
  const allDouble = doubles.length === at.length && at.length > 0;
  const tags = [
    doubles.length ? `<span class="pm-tag pm-tag-d"><i class="bi bi-people-fill"></i>${esc(t("زيارة مزدوجة"))}${allDouble ? "" : ` (${doubles.length}/${at.length})`}</span>` : "",
    mgrs.length ? `<span class="pm-tag pm-tag-m"><i class="bi bi-person-badge"></i>${esc(mgrs.join(" · "))}</span>` : ""
  ].join("");
  const head = `<div class="pm-head">
      <div class="pm-av">${av}</div>
      <div class="pm-id"><div class="pm-name"><span class="kd-tag kd-tag-rep"><i class="bi bi-person-badge"></i>${esc(t("المندوب"))}</span><b>${esc(first.repName)}</b>${tags}</div>
        <div class="kd-visit-line"><span class="kd-tag kd-tag-doc"><i class="bi bi-person-vcard"></i>${esc(t("الدكتور"))}</span><span class="kd-av kd-av-doc" data-nt>${esc(iniDoc)}</span><b class="kd-nm">${esc(first.doctorName)}</b><span class="kd-sub2">${esc([first.specialty, d && d.area].filter(Boolean).join(" · "))}</span></div>
        ${d && d.address ? `<div class="pm-sub">${esc(d.address)}</div>` : ""}</div>
      <div class="pm-cnt"><b>${at.length}</b><span>${esc(t("زيارة"))}</span></div>
    </div>
    <div class="pm-stats">
      <div><span>${esc(t("آخر زيارة"))}</span><b>${esc(fmtShortDate(last.dayKey))} · ${fmtTime(last.deviceTime)}</b></div>
      <div><span>${esc(t("الموقع"))}</span><b>${chip(last)}</b></div>
      <div><span>${esc(t("النوع"))}</span><b>${esc(t(VISIT_KIND[last.kind] || ""))}</b></div>
      <div><span>${esc(t("الشك في الموقع"))}</span><b>${riskPill(riskOf(last)) || `<span style="color:var(--mut)">${esc(riskOf(last).level === "unknown" ? t("مفيش بيانات موقع") : t("سليم"))}</span>`}</b></div>
    </div>`;
  const list = at.map(v => {
    const seq = order.get(v.id);
    const prods = (v.products || []).map(x => `<span class="pm-tag">${esc(x)}</span>`).join("");
    const samples = (v.samples || []).map(x => `<span class="pm-tag pm-tag-g">${esc(x)}</span>`).join("");
    return `<div class="pm-row">
      <div class="pm-when"><b>${esc(fmtShortDate(v.dayKey))}</b><span>${fmtTime(v.deviceTime)}</span>${seq ? `<span class="pm-seq">${seq}/${order.size}</span>` : ""}</div>
      <div class="pm-body">
        <div class="pm-line">${chip(v)}${v.lowAccuracy ? ` <span class="pm-tag pm-tag-d">${esc(t("دقة ضعيفة"))}</span>` : ""} <span class="pm-kind">${esc(t(VISIT_KIND[v.kind] || ""))}</span></div>
        ${riskLine(v)}
        ${prods ? `<div class="pm-line"><small>${esc(t("المنتجات"))}:</small> ${prods}</div>` : ""}
        ${samples ? `<div class="pm-line"><small>${esc(t("العينات"))}:</small> ${samples}</div>` : ""}
        ${v.notes ? `<div class="pm-note">${esc(v.notes)}</div>` : ""}
      </div>
      <div class="pm-act"><button class="btn btn-soft btn-sm" data-vid="${v.id}">${esc(t("تفاصيل الزيارة"))}</button></div>
    </div>`;
  }).join("");
  const api = modal(esc(t("تفاصيل الموقع")), head + `<div class="kd-bar no-print"><button class="btn btn-soft btn-sm" id="pm-print"><i class="bi bi-printer ms-1"></i>${esc(t("طباعة / PDF"))}</button><button class="btn btn-navy btn-sm" id="pm-xls"><i class="bi bi-file-earmark-excel ms-1"></i>${esc(t("تصدير Excel"))}</button></div><div class="pm-list">${list}</div>`, {
    size: "modal-lg",
    onMount: (wrap) => {
      const part = { name: "زيارات المكان",
        headers: ["التاريخ", "الوقت", "المندوب", "الطبيب", "المنطقة", "نوع الزيارة", "حالة الموقع", "دقة GPS (م)", "المسافة (م)", "الملاحظات"],
        rows: at.map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area || "", VISIT_KIND[v.kind] || "", LOC_STATUS[v.locationStatus]?.label || "", v.accuracy ?? "", v.refDistance != null ? Math.round(v.refDistance) : "", v.notes || ""]) };
      wrap.querySelector("#pm-print").onclick = () => printReport({ title: "تفاصيل المكان", sub: `${first.doctorName} · ${d && d.area ? d.area : ""}`, meta: [`${at.length} زيارة`, `المندوب: ${first.repName}`], parts: [part], brand: state.branding });
      wrap.querySelector("#pm-xls").onclick = () => exportParts({ filename: `زيارات-${first.doctorName}.xlsx`, parts: [part] });
      wrap.querySelectorAll("[data-vid]").forEach(b => {
        b.onclick = () => { const v = at.find(x => x.id === b.dataset.vid); if (v) { api.close(); setTimeout(() => visitDetail(v), 250); } };
      });
    }
  });
}

export default {
  title: "خريطة المتابعة",
  async render(host) {
    if (!isReady("reps", "doctors", "visits", "plans")) { host.innerHTML = skeleton(2); return; }
    const t = today();
    host.innerHTML = filterBar({ reps: repsList(), areas: areasList(), f }) + `
      <div class="map-sum" id="m-sum"></div>
      <div class="rep-strip" id="m-reps"></div>
      <div class="card-x">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div class="legend">
            <span><i class="lip" style="background:${C.ok}"></i>داخل المنطقة</span>
            <span><i class="lip" style="background:${C.bad}"></i>خارج المنطقة</span>
            <span><i class="lip" style="background:${C.noref}"></i>بدون موقع مرجعي</span>
            <span><i class="lip" style="background:${C.bad}"></i>⚠ <span dir="ltr">Fake GPS visit</span></span>
          </div>
          <small class="text-secondary">كل دبوس = موقع سجّله المندوب (بصورته واسمه). اضغط على اسم مندوب بالأعلى للتركيز على مساره.</small>
        </div>
        <div class="map-wrap"><div id="map"></div>
          <div class="map-lock" id="map-lock"><span class="ml-b"><i class="bi bi-hand-index-thumb"></i><b>الخريطة مقفولة</b><span>اضغط عليها عشان تتحرك فيها</span></span></div>
          <button type="button" class="map-unlock-btn" id="map-unlock-btn" hidden><i class="bi bi-lock-fill ms-1"></i>قفل الخريطة</button>
        </div></div>`;
    bindFilters(host, f, () => this.render(host), t, weekStartOf);
    const my = ++token;
    if (map) { map.remove(); map = null; }
    // v1.53: الخريطة مقفولة — ما بتزومش وما بتتحركش بالماوس غير لما يضغط عليها بنفسه
    map = L.map("map", { scrollWheelZoom: false, dragging: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false }).setView([27.2579, 33.8116], 6);
    { const lockEl = $("#map-lock", host), unlockBtn = $("#map-unlock-btn", host);
      const setMapLive = (on) => {
        if (!map) return;
        ["scrollWheelZoom", "dragging", "touchZoom", "doubleClickZoom", "boxZoom", "keyboard"].forEach((k) => { const h = map[k]; if (h && h.enable && h.disable) { if (on) h.enable(); else h.disable(); } });
        if (lockEl) lockEl.hidden = on;
        if (unlockBtn) unlockBtn.hidden = !on;
      };
      if (lockEl) lockEl.onclick = () => setMapLive(true);
      if (unlockBtn) unlockBtn.onclick = () => setMapLive(false);
    }
    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap", className: "tl-osm" });
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri" });
    const satLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 });
    const hybrid = L.layerGroup([sat, satLabels]);
    osm.addTo(map);
    L.control.layers({ "خريطة": osm, "قمر صناعي": sat, "هجين (قمر + أسماء)": hybrid }, null, { position: "topleft" }).addTo(map);

    const base = await visitsRange(f.from, f.to);
    if (my !== token || !map) return;
    const vs = visitsIn(base, f.from, f.to, f);
    allVisits = vs;
    const pts = [];

    // شريط ملخص يشرح الخريطة
    const matched = vs.filter(v => v.locationStatus === "matched").length;
    const activeReps = new Set(vs.map(v => v.repId)).size;
    $("#m-sum", host).innerHTML = `
      <div class="ms"><b>${vs.length}</b><span>زيارة في الفترة</span></div>
      <div class="ms"><b>${matched}</b><span>داخل المنطقة</span></div>
      <div class="ms"><b>${vs.length - matched}</b><span>تحتاج مراجعة</span></div>
      <div class="ms"><b>${activeReps}</b><span>مندوب نشط</span></div>`;

    // شريط المناديب للتركيز
    const repIds = [...new Set(vs.map(v => v.repId))];
    const repsInFilter = repsList().filter(r => !f.rep || r.id === f.rep);
    $("#m-reps", host).innerHTML = repIds.length
      ? repIds.map(rid => { const r = state.reps.get(rid); const cnt = vs.filter(v => v.repId === rid).length;
          return `<button class="rep-chip ${focusRep === rid ? "on" : ""}" data-r="${rid}"><span class="dot" style="background:${colorOf(rid)}"></span>${esc(r?.name || rid)}<small>${cnt} زيارة</small></button>`; }).join("")
      : `<small class="text-secondary">لا توجد زيارات في هذه الفترة${repsInFilter.length ? "" : ""}.</small>`;
    $("#m-reps", host).onclick = e => { const c = e.target.closest("[data-r]"); if (!c) return; focusRep = focusRep === c.dataset.r ? "" : c.dataset.r; this.render(host); };

    const showV = v => !focusRep || v.repId === focusRep;
    const docById = id => state.doctors.get(id);

    // زيارات المندوب المحدد فقط (أو الكل) + خط المسار
    const shown = vs.filter(showV);

    // ترتيب زيارات المندوب المحدد في مساره
    const order = new Map();
    if (focusRep) shown.slice().sort((a, b) => (a.deviceTime || "").localeCompare(b.deviceTime || "")).forEach((v, i) => order.set(v.id, i + 1));

    // الزيارات في نفس المكان تُدمج في دبوس واحد (نفس المندوب أو أكثر) مع عدد الزيارات
    const placeKey = v => `${v.repId}|${v.doctorId}`;
    const places = new Map();
    shown.forEach(v => { const k = placeKey(v); if (!places.has(k)) places.set(k, []); places.get(k).push(v); });

    const labelEls = [];
    places.forEach(arr => {
      const at = arr.slice().sort((a, b) => (a.deviceTime || "").localeCompare(b.deviceTime || ""));
      const first = at[0];
      const repIds = [...new Set(at.map(v => v.repId))];
      const rr = state.reps.get(repIds[0]);
      const bad = at.some(v => v.locationStatus === "mismatch"), noref = at.some(v => v.locationStatus === "reference");
      const col = bad ? C.bad : noref ? C.noref : C.ok;
      const names = repIds.map(id => state.reps.get(id)?.name || at.find(v => v.repId === id).repName || id);
      const label = names[0] + (names.length > 1 ? ` +${names.length - 1}` : "");
      pts.push([first.lat, first.lng]);
      const placeRisk = at.some(v => riskOf(v).level === "suspect") ? "suspect" : at.some(v => riskOf(v).level === "check") ? "check" : "";
      const m = L.marker([first.lat, first.lng], { icon: repPin(col, label, rr && rr.photo, at.length, placeRisk), zIndexOffset: placeRisk === "suspect" ? 900 : at.length > 1 ? 600 : 300 }).addTo(map)
        .bindTooltip(`${esc(names.join(" · "))}${at.length > 1 ? ` · ${at.length}` : ""}`, { direction: "top", offset: [0, -20] });
      m.on("click", () => openPlace(at, order));
      const lbl = m.getElement()?.querySelector(".gpin-n");
      if (lbl) labelEls.push({ el: lbl, ll: [first.lat, first.lng], n: at.length });
    });

    // لا نكرر الأسماء فوق بعضها: نخفي اسم الدبوس المتراكم تحته اسم آخر (الأكثر زيارات يظهر)
    const declutter = () => {
      if (!map) return;
      const shownPts = [];
      labelEls.slice().sort((a, b) => b.n - a.n).forEach(o => {
        const p = map.latLngToContainerPoint(o.ll);
        const w = ((o.el.offsetWidth || 70) / 2) + 4;
        const clash = shownPts.some(q => Math.abs(q.x - p.x) < q.w + w && Math.abs(q.y - p.y) < 28);
        o.el.style.display = clash ? "none" : "block";
        if (!clash) shownPts.push({ x: p.x, y: p.y, w });
      });
    };
    map.on("zoomend moveend", declutter);
    declutter();

    // مسار كل مندوب في كل يوم: خط يربط زياراته بترتيب الوقت، مع نقطة في المنتصف تبيّن المسافة بين الزيارتين
    {
      const groups = new Map();
      shown.forEach(v => { const k = v.repId + "|" + (v.dayKey || ""); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); });
      groups.forEach(arr => {
        arr.sort((a, b) => (a.deviceTime || "").localeCompare(b.deviceTime || ""));
        const col = colorOf(arr[0].repId);
        for (let i = 1; i < arr.length; i++) {
          const a = arr[i - 1], b = arr[i];
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: "#ffffff", weight: focusRep ? 7 : 5, opacity: .55 }).addTo(map);
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: col, weight: focusRep ? 4 : 3, opacity: .95, dashArray: "8 8" }).addTo(map);
          const d = haversine(a.lat, a.lng, b.lat, b.lng), mid = [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2];
          L.circleMarker(mid, { radius: 5, color: "#fff", weight: 1.5, fillColor: col, fillOpacity: 1 }).addTo(map)
            .bindTooltip(`${esc(a.doctorName)} ← ${esc(b.doctorName)}: ${fmtDist(d)} · ${fmtTime(a.deviceTime)} إلى ${fmtTime(b.deviceTime)}`, { direction: "top" });
        }
      });
    }

    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: focusRep ? 15 : 16 });
  },
  destroy() { if (map) { map.remove(); map = null; } }
};
