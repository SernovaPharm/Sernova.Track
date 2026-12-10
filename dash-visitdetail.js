import { dateLoc, t } from "./shared-i18n.js";
import { modal, locBadge, toast } from "./dash-ui.js";
import { esc, fmtShortDate, fmtTime, fmtDist, mapsLink, toDate } from "./shared-utils.js";
import { VISIT_KIND, VISIT_TYPE, LOC_STATUS, REVIEW_STATUS } from "./shared-constants.js";
import { state, reviewVisit, errText } from "./dash-data.js";
import { riskForVisit, visitSource } from "./shared-risk.js";
import { printReport, kvPart, exportParts } from "./shared-reportkit.js";

const ini = s => (s || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");

export function visitDetail(v, onDone) {
  const doc = state.doctors.get(v.doctorId), ref = doc?.refLocation;
  const risk = v._risk || riskForVisit(v, state.visits || [], ref);
  const flagged = risk.level === "suspect" || risk.level === "check";
  const rvNow = v.review && REVIEW_STATUS[v.review.status]
    ? `<span class="badge-soft ${v.review.status === "approved" ? "b-success" : v.review.status === "rejected" ? "b-danger" : "b-gold"}">${esc(REVIEW_STATUS[v.review.status])}${v.review.byName ? " · " + esc(v.review.byName) : ""}</span>` : "";
  const riskBanner = flagged
    ? `<div class="risk-banner${risk.level === "check" ? " warn" : ""}">
        <div class="rb-h"><i class="bi bi-exclamation-triangle-fill"></i> ${risk.level === "suspect" ? 'موقع الزيارة مشكوك فيه <span dir="ltr">· Fake GPS visit</span>' : "موقع الزيارة يحتاج مراجعة"}<span class="risk-score">درجة الخطورة ${risk.score} من 100</span></div>
        <ul>${(risk.flags || []).map(f => `<li>${esc(f.label)}</li>`).join("")}</ul>
        <div class="risk-note"><i class="bi bi-info-circle ms-1"></i> دي مؤشرات احتمالية مش دليل قاطع. راجع مع المندوب قبل ما تعتمد أو ترفض.</div>
        ${rvNow ? `<div class="risk-meta">${rvNow}${v.review.at ? `<span>${toDate(v.review.at).toLocaleString(dateLoc())}</span>` : ""}</div>` : ""}
      </div>`
    : risk.level === "unknown"
      ? `<div class="risk-banner info"><div class="rb-h"><i class="bi bi-info-circle"></i> مفيش بيانات موقع مفصّلة للزيارة دي</div><div class="risk-note">الزيارة اتسجلت قبل ما يتفعّل كاشف الفيك لوكيشن، فمفيش قراءة كاملة (ارتفاع/سرعة/وقت القراءة) نحكم منها. المسافة عن العيادة لسه متاحة تحت.</div></div>`
      : (rvNow ? `<div class="mb-3">${rvNow}</div>` : "");
  const attempts = v.attempts || 1;
  const gpsTxt = `${v.accuracy} م (${attempts} ${attempts >= 3 && attempts <= 10 ? "محاولات" : "محاولة"})`;
  const rows = [
    ["المندوب", v.repName],
    ["كود المندوب", v.repCode || "—"],
    ["الطبيب", v.doctorName + (v.specialty ? " (" + v.specialty + ")" : "")],
    ["المنطقة", v.area],
    ["العنوان", v.address || "—"],
    ["نوع الزيارة", (VISIT_TYPE[v.visitType] || VISIT_TYPE.single) + (v.visitType === "double" ? (v.withManager ? " — مع المدير: " + v.withManager : "") : "")],
    ["حالة الزيارة", VISIT_KIND[v.kind] || ""],
    ["التاريخ والوقت", `${fmtShortDate(v.dayKey)} ${fmtTime(v.deviceTime)}`],
    ["وقت السيرفر", v.serverTime ? toDate(v.serverTime).toLocaleString(dateLoc()) : "—"],
    ...(LOC_STATUS[v.locationStatus]?.label ? [["حالة الموقع", LOC_STATUS[v.locationStatus].label]] : []),
    ["الشك في الموقع", risk.level === "unknown" ? "مفيش بيانات موقع" : `${risk.label}${risk.score ? ` — درجة ${risk.score} من 100` : ""}`],
    ["المسافة عن العيادة", `${fmtDist(v.refDistance)} (الحد ${v.radius || 150} م)`],
    ["مصدر التسجيل", visitSource(v).label + (v.geo && v.geo.mock && v.geo.mock.model ? ` — ${v.geo.mock.model}` : "")],
    ...(v.geo && v.geo.mock ? [["تطبيقات تغيير الموقع", (v.geo.mock.apps || []).length ? (v.geo.mock.apps || []).join("، ") : "مفيش"]] : []),
    ["دقة GPS", gpsTxt + (v.lowAccuracy ? " — دقة ضعيفة" : "")],
    ["خط العرض / الطول", `${v.lat}, ${v.lng}`],
    ["المنتجات", (v.products || []).join("، ") || "—"],
    ["العينات", (v.samples || []).join("، ") || "—"],
    ["الملاحظات", v.notes]
  ];

  modal("تفاصيل الزيارة", `
    ${riskBanner}
    <div class="kd-visit mb-3">
      <div class="kd-visit-line">
        <span class="kd-tag kd-tag-rep"><i class="bi bi-person-badge"></i>${esc(t("المندوب"))}</span>
        <span class="kd-av kd-av-rep" data-nt>${esc(ini(v.repName))}</span>
        <b class="kd-nm">${esc(v.repName)}</b>
        <span class="kd-when">${esc(fmtShortDate(v.dayKey))} · ${fmtTime(v.deviceTime)}</span>
      </div>
      <div class="kd-visit-line">
        <span class="kd-tag kd-tag-doc"><i class="bi bi-person-vcard"></i>${esc(t("الدكتور"))}</span>
        <span class="kd-av kd-av-doc" data-nt>${esc(ini(v.doctorName))}</span>
        <b class="kd-nm">${esc(v.doctorName)}</b>
        <span class="kd-sub2">${esc([v.specialty, v.area].filter(Boolean).join(" · "))}</span>
      </div>
      <div class="kd-visit-foot">
        ${locBadge(v)} <span class="badge-soft b-navy">${esc(VISIT_KIND[v.kind] || "")}</span>
        <span class="badge-soft b-gold">${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" && v.withManager ? " مع " + esc(v.withManager) : ""}</span>
      </div>
    </div>
    <div class="row g-3"><div class="col-md-6"><table class="table table-sm"><tbody>
      <tr><th>المندوب</th><td>${esc(v.repName)}</td></tr><tr><th>الطبيب</th><td>${esc(v.doctorName)} ${v.specialty ? "(" + esc(v.specialty) + ")" : ""}</td></tr>
      <tr><th>المنطقة</th><td>${esc(v.area)}</td></tr><tr><th>نوع الزيارة</th><td>${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" ? (v.withManager ? " — مع المدير: " + esc(v.withManager) : "") : ""}</td></tr><tr><th>التاريخ والوقت</th><td>${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}</td></tr>
      <tr><th>وقت السيرفر</th><td>${v.serverTime ? toDate(v.serverTime).toLocaleString(dateLoc()) : "—"}</td></tr>
      <tr><th>المسافة عن العيادة</th><td>${fmtDist(v.refDistance)} (الحد ${v.radius || 150} م)</td></tr><tr><th>دقة GPS</th><td>${esc(gpsTxt)}${v.lowAccuracy ? ' <span class="badge-soft b-gold">دقة ضعيفة</span>' : ""}</td></tr>
      <tr><th>المنتجات</th><td>${esc((v.products || []).join("، ") || "—")}</td></tr><tr><th>العينات</th><td>${esc((v.samples || []).join("، ") || "—")}</td></tr>
      <tr><th>الملاحظات</th><td>${esc(v.notes)}</td></tr></tbody></table>
      <a class="btn btn-navy w-100" target="_blank" rel="noopener" href="${mapsLink(v.lat, v.lng)}"><i class="bi bi-geo-alt ms-1"></i> فتح في Google Maps</a></div>
      <div class="col-md-6"><div id="vd-map" style="height:300px;border-radius:14px"></div></div></div>`,
    {
      size: "modal-xl",
      footer: `${flagged ? `<button class="btn btn-soft" id="vd-confirm"><i class="bi bi-geo-alt ms-1"></i> تأكيد الموقع</button>
               <button class="btn btn-gold" id="vd-approve"><i class="bi bi-check2-circle ms-1"></i> اعتماد الزيارة</button>` : ""}
               <button class="btn btn-soft" id="vd-print"><i class="bi bi-printer ms-1"></i> ${esc(t("طباعة / PDF"))}</button>
               <button class="btn btn-navy" id="vd-xls"><i class="bi bi-file-earmark-excel ms-1"></i> ${esc(t("تصدير Excel"))}</button>`,
      onMount: w => {
        const doReview = async (st) => {
          const b = w.querySelector(st === "approved" ? "#vd-approve" : "#vd-confirm");
          if (b) { b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span>'; }
          try {
            await reviewVisit(v.id, st);
            toast(st === "approved" ? "تم اعتماد الزيارة" : "تم تأكيد الموقع", "ok");
            const inst = window.bootstrap?.Modal.getInstance(w); if (inst) inst.hide();
            if (onDone) onDone();
          } catch (e) {
            toast(errText(e), "err");
            if (b) { b.disabled = false; b.innerHTML = st === "approved" ? "اعتماد الزيارة" : "تأكيد الموقع"; }
          }
        };
        const bc = w.querySelector("#vd-confirm"), ba = w.querySelector("#vd-approve");
        if (bc) bc.onclick = () => doReview("confirmed");
        if (ba) ba.onclick = () => doReview("approved");
        const part = kvPart("بيانات الزيارة", rows);
        w.querySelector("#vd-print").onclick = () => printReport({ title: "تفاصيل الزيارة", sub: `${v.doctorName} · ${fmtShortDate(v.dayKey)} ${fmtTime(v.deviceTime)}`, meta: [`المندوب: ${v.repName}`, v.area || ""], parts: [part], brand: state.branding });
        w.querySelector("#vd-xls").onclick = () => exportOne(v, rows);
        w.addEventListener("shown.bs.modal", () => {
          const m = L.map(w.querySelector("#vd-map")).setView([v.lat, v.lng], 16);
          L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
          const col = v.locationStatus === "mismatch" ? "#C62F3E" : v.locationStatus === "reference" ? "#C9A24B" : "#1E8E5A";
          const pts = [[v.lat, v.lng]];
          L.circleMarker([v.lat, v.lng], { radius: 9, color: "#fff", weight: 2, fillColor: col, fillOpacity: 1 }).addTo(m).bindPopup("موقع تسجيل الزيارة");
          L.circle([v.lat, v.lng], { radius: v.accuracy, color: col, weight: 1, fillOpacity: .08 }).addTo(m);
          if (ref && v.locationStatus !== "reference") {
            pts.push([ref.lat, ref.lng]);
            L.circleMarker([ref.lat, ref.lng], { radius: 9, color: "#fff", weight: 2, fillColor: "#C9A24B", fillOpacity: 1 }).addTo(m).bindPopup("الموقع المرجعي للعيادة");
            L.circle([ref.lat, ref.lng], { radius: v.radius || 150, color: "#C9A24B", dashArray: "5", fillOpacity: .05 }).addTo(m);
            L.polyline(pts, { color: "#888", dashArray: "4" }).addTo(m);
          }
          if (pts.length > 1) m.fitBounds(pts, { padding: [40, 40] });
          m.invalidateSize();
        });
      }
    });
}

function exportOne(v, rows) {
  return exportParts({ filename: `زيارة-${v.doctorName}-${v.dayKey}.xlsx`, parts: [{ name: "الزيارة", headers: ["البند", "القيمة"], rows }] });
}
