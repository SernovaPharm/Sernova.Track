// نوافذ تفاصيل بطاقات الملخص (الكرات) في الرئيسية — بنفس أسلوب نافذة تفاصيل الموقع
import { state } from "./dash-data.js";
import { modal } from "./dash-ui.js";
import { visitDetail } from "./dash-visitdetail.js";
import { esc, fmtShortDate, fmtTime, fmtDist } from "./shared-utils.js";
import { LOC_STATUS, VISIT_KIND } from "./shared-constants.js";
import { t } from "./shared-i18n.js";
import { printReport, exportParts, periodLine } from "./shared-reportkit.js";

const ICONS = {
  reps: "bi-people", activeReps: "bi-person-check", doctors: "bi-person-vcard", planned: "bi-calendar-check",
  executed: "bi-check2-circle", overdue: "bi-alarm", rate: "bi-speedometer2", mismatch: "bi-geo-alt"
};
const TITLES = {
  reps: "إجمالي المناديب", activeReps: "المناديب النشطون", doctors: "إجمالي الأطباء المسجلين", planned: "الزيارات المخططة",
  executed: "الزيارات المنفذة", overdue: "الزيارات المتأخرة", rate: "نسبة تنفيذ الخطة", mismatch: "زيارات غير مطابقة للموقع"
};

const chip = st => LOC_STATUS[st]?.label ? `<span class="badge-soft b-${LOC_STATUS[st].cls || "secondary"}">${esc(t(LOC_STATUS[st].label))}</span>` : "";
const ini = s => (s || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");
const emptyRow = msg => `<div class="empty"><i class="bi bi-inbox"></i>${esc(t(msg))}</div>`;

// لون ثابت لكل مندوب (من معرّفه) لإطار بطاقة الزيارة
const REP_HUES = [212, 38, 152, 286, 8, 180, 330, 86];
function repColor(id) { let h = 0; const k = String(id || "?"); for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return REP_HUES[h % REP_HUES.length]; }
// سطر زيارة: سطر للمندوب وسطر للدكتور بعلامات واضحة + تفاصيل الزيارة
function visitRow(v) {
  const kind = VISIT_KIND[v.kind] || "";
  const gps = v.accuracy != null ? `${v.accuracy} م` : "";
  return `<div class="kd-visit" style="--rc:${repColor(v.repId || v.repName)}">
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
      <span class="badge-soft b-navy">${esc(t(kind))}</span>
      ${chip(v.locationStatus)}
      ${v.lowAccuracy ? `<span class="badge-soft b-gold">${esc(t("دقة ضعيفة"))}</span>` : ""}
    </div>
    <div class="kd-visit-meta">
      ${gps ? `<span class="kd-mini"><i class="bi bi-crosshair"></i> ${esc(t("دقة GPS"))}: ${gps}</span>` : ""}
      ${v.refDistance != null ? `<span class="kd-mini"><i class="bi bi-geo"></i> ${esc(t("المسافة"))}: ${fmtDist(v.refDistance)}</span>` : ""}
      <button class="btn btn-soft btn-sm ms-auto" data-vid="${v.id}">${esc(t("تفاصيل الزيارة"))}</button>
    </div>
  </div>`;
}

function personRow({ name, sub, val, icon = "bi-person", color = "navy", tag = "" }) {
  return `<div class="kd-row">
    <div class="kd-ic kd-${color}"><i class="bi ${icon}"></i></div>
    <div class="kd-main">
      ${tag ? `<span class="kd-tag kd-tag-${color}">${esc(t(tag))}</span>` : ""}
      <b>${esc(name)}</b>${sub ? `<div class="kd-sub">${sub}</div>` : ""}
    </div>
    ${val ? `<div class="kd-val">${val}</div>` : ""}
  </div>`;
}

export function openKpi(kind, ctx) {
  const { S, f, reps } = ctx;
  const inPeriod = `${esc(fmtShortDate(f.from))} — ${esc(fmtShortDate(f.to))}`;
  const scope = [f.rep ? (state.reps.get(f.rep)?.name || f.rep) : t("كل المناديب"), f.area ? f.area : t("كل المناطق")].join(" · ");
  const doneSet = new Set();
  S.visits.forEach(v => { if (v.planDate) doneSet.add(v.repId + "|" + v.planDate + "|" + v.doctorId); });
  let value = 0, html = "", sub = "", headers = [], rows = [];

  if (kind === "reps" || kind === "activeReps") {
    const list = reps.filter(r => !f.rep || r.id === f.rep).map(r => {
      const vs = S.visits.filter(v => v.repId === r.id);
      const last = vs.slice().sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""))[0];
      return { r, n: vs.length, last };
    }).filter(x => kind === "activeReps" ? x.n > 0 : true).sort((a, b) => b.n - a.n);
    value = kind === "activeReps" ? S.activeReps : list.length;
    sub = kind === "activeReps" ? "مندوب سجّل زيارة واحدة على الأقل في الفترة" : "مندوب مسجّل في النظام";
    headers = ["المندوب", "المنطقة", "الحالة", "عدد الزيارات", "آخر زيارة"];
    rows = list.map(x => [x.r.name, x.r.area || "—", x.r.status === "active" ? "نشط" : "موقوف", x.n, x.last ? x.last.dayKey : "—"]);
    html = list.length ? list.map(x => personRow({
      name: x.r.name, icon: "bi-person-badge", color: "navy", tag: "المندوب",
      sub: `${esc(x.r.area || "—")} · ${esc(x.r.status === "active" ? t("نشط") : t("موقوف"))}${x.last ? ` · ${esc(t("آخر زيارة"))}: ${esc(fmtShortDate(x.last.dayKey))}` : ""}`,
      val: `<b>${x.n}</b><span>${esc(t("زيارة"))}</span>`
    })).join("") : emptyRow("لا توجد بيانات في الفترة");
  } else if (kind === "doctors") {
    const docs = [...state.doctors.values()].filter(d => (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area))
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
    value = docs.length;
    sub = "طبيب مسجّل مطابق للفلتر";
    headers = ["الطبيب", "التخصص", "المنطقة", "المندوب", "عدد الزيارات"];
    rows = docs.map(d => [d.name, d.specialty || "—", d.area || "—", state.reps.get(d.repId)?.name || "غير مسند", S.visits.filter(v => v.doctorId === d.id).length]);
    html = docs.length ? docs.map(d => personRow({
      name: d.name, icon: "bi-person-vcard", color: "gold", tag: "الدكتور",
      sub: `${esc(d.area || "—")}${d.specialty ? ` · ${esc(d.specialty)}` : ""}${d.repId ? ` · ${esc(t("المندوب"))}: ${esc(state.reps.get(d.repId)?.name || "")}` : ""}`,
      val: `<b>${S.visits.filter(v => v.doctorId === d.id).length}</b><span>${esc(t("زيارة"))}</span>`
    })).join("") : emptyRow("لا يوجد أطباء");
  } else if (kind === "planned") {
    const items = S.items.slice().sort((a, b) => (a.dayKey || "").localeCompare(b.dayKey || ""));
    value = S.planned;
    sub = "بند مخطط داخل الفترة (خطط معتمدة أو مرسلة)";
    headers = ["التاريخ", "المندوب", "الطبيب", "المنطقة", "الحالة"];
    rows = items.map(it => { const ok = doneSet.has(`${it.repId}|${it.dayKey}|${it.doctorId}`); const late = !ok && it.dayKey < ctx.t;
      return [it.dayKey, it.repName || "", it.doctorName, it.area || "", ok ? "تمت" : late ? "متأخرة" : "قادمة"]; });
    html = items.length ? items.map(it => {
      const ok = doneSet.has(`${it.repId}|${it.dayKey}|${it.doctorId}`);
      const late = !ok && it.dayKey < ctx.t;
      return `<div class="kd-visit">
        <div class="kd-visit-line">
          <span class="kd-tag kd-tag-rep"><i class="bi bi-person-badge"></i>${esc(t("المندوب"))}</span>
          <span class="kd-av kd-av-rep" data-nt>${esc(ini(it.repName))}</span><b class="kd-nm">${esc(it.repName || "—")}</b>
          <span class="kd-when">${esc(fmtShortDate(it.dayKey))}</span>
        </div>
        <div class="kd-visit-line">
          <span class="kd-tag kd-tag-doc"><i class="bi bi-person-vcard"></i>${esc(t("الدكتور"))}</span>
          <span class="kd-av kd-av-doc" data-nt>${esc(ini(it.doctorName))}</span><b class="kd-nm">${esc(it.doctorName)}</b>
          <span class="kd-sub2">${esc(it.area || "")}</span>
        </div>
        <div class="kd-visit-foot"><span class="badge-soft b-${ok ? "success" : late ? "danger" : "secondary"}">${esc(t(ok ? "تمت" : late ? "متأخرة" : "قادمة"))}</span></div>
      </div>`;
    }).join("") : emptyRow("لا توجد زيارات مخططة في الفترة");
  } else if (kind === "executed") {
    const vs = S.visits.slice().sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
    value = S.visits.length;
    const fromPlan = S.visits.filter(v => v.planDate).length;
    sub = S.due
      ? `${S.visits.length} زيارة مسجّلة في الفترة · منها ${fromPlan} من ${S.due} بند مخطط مستحق · والزيارات غير المخططة تُحسب هنا كزيارات منفذة`
      : `${S.visits.length} زيارة مسجّلة في الفترة · لا توجد بنود خطط مستحقة في هذه الفترة (نسبة تنفيذ الخطة تُحسب من الخطط وحدها)`;
    headers = ["التاريخ", "الوقت", "المندوب", "الطبيب", "المنطقة", "نوع الزيارة", "حالة الموقع", "دقة GPS (م)", "المسافة (م)"];
    rows = vs.map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area || "", VISIT_KIND[v.kind] || "", LOC_STATUS[v.locationStatus]?.label || "", v.accuracy ?? "", v.refDistance != null ? Math.round(v.refDistance) : ""]);
    html = vs.length ? vs.map(visitRow).join("") : emptyRow("لا توجد زيارات منفذة في الفترة");
  } else if (kind === "overdue") {
    const items = S.overdue.slice().sort((a, b) => (a.dayKey || "").localeCompare(b.dayKey || ""));
    value = items.length;
    sub = "بند مخطط مضى يومه ولم تُسجّل زيارته";
    headers = ["تاريخ الخطة", "المندوب", "الطبيب", "المنطقة", "أيام التأخير"];
    rows = items.map(it => [it.dayKey, it.repName || "", it.doctorName, it.area || "", Math.round((new Date(ctx.t) - new Date(it.dayKey)) / 864e5)]);
    html = items.length ? items.map(it => `<div class="kd-visit">
        <div class="kd-visit-line"><span class="kd-tag kd-tag-rep"><i class="bi bi-person-badge"></i>${esc(t("المندوب"))}</span>
          <span class="kd-av kd-av-rep" data-nt>${esc(ini(it.repName))}</span><b class="kd-nm">${esc(it.repName || "—")}</b>
          <span class="kd-when">${esc(fmtShortDate(it.dayKey))}</span></div>
        <div class="kd-visit-line"><span class="kd-tag kd-tag-doc"><i class="bi bi-person-vcard"></i>${esc(t("الدكتور"))}</span>
          <span class="kd-av kd-av-doc" data-nt>${esc(ini(it.doctorName))}</span><b class="kd-nm">${esc(it.doctorName)}</b>
          <span class="kd-sub2">${esc(it.area || "")}</span></div>
        <div class="kd-visit-foot"><span class="badge-soft b-danger">${esc(t("متأخرة"))}</span></div></div>`).join("") : emptyRow("لا توجد زيارات متأخرة");
  } else if (kind === "rate") {
    value = S.rate + "%";
    sub = S.due
      ? `${S.executed} بند مخطط منفّذ من ${S.due} مستحق — النسبة تُحسب من بنود الخطط فقط، لا من الزيارات غير المخططة`
      : "لا توجد بنود خطط مستحقة في هذه الفترة، فالنسبة تظهر 0% — الزيارات المسجّلة تظهر في بطاقة «الزيارات المنفذة»";
    headers = ["المندوب", "مخطط", "مستحق", "منفّذ", "النسبة %"];
    const per = reps.filter(r => !f.rep || r.id === f.rep).map(r => {
      const planned = S.items.filter(i => i.repId === r.id);
      const due = planned.filter(i => i.dayKey <= ctx.t);
      const ex = due.filter(i => doneSet.has(`${i.repId}|${i.dayKey}|${i.doctorId}`)).length;
      return { r, planned: planned.length, due: due.length, ex, pct: due.length ? Math.round(ex / due.length * 100) : 0 };
    }).sort((a, b) => b.pct - a.pct);
    rows = per.map(x => [x.r.name, x.planned, x.due, x.ex, x.pct + "%"]);
    html = per.length ? per.map(x => `<div class="kd-row">
        <div class="kd-ic kd-gold"><i class="bi bi-speedometer2"></i></div>
        <div class="kd-main"><span class="kd-tag kd-tag-gold">${esc(t("المندوب"))}</span><b>${esc(x.r.name)}</b>
          <div class="kd-sub">${x.ex} / ${x.due} ${esc(t("منفذة من المستحق"))} · ${esc(t("مخطط"))}: ${x.planned}</div>
          <div class="kd-prog"><i style="width:${x.pct}%"></i></div></div>
        <div class="kd-val"><b>${x.pct}%</b></div>
      </div>`).join("") : emptyRow("لا توجد خطط في الفترة");
  } else if (kind === "mismatch") {
    const vs = S.visits.filter(v => v.locationStatus === "mismatch").sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
    value = vs.length;
    sub = "زيارة سُجّلت بعيدًا عن موقع العيادة";
    headers = ["التاريخ", "الوقت", "المندوب", "الطبيب", "المنطقة", "المسافة (م)", "دقة GPS (م)"];
    rows = vs.map(v => [v.dayKey, fmtTime(v.deviceTime), v.repName, v.doctorName, v.area || "", v.refDistance != null ? Math.round(v.refDistance) : "", v.accuracy ?? ""]);
    html = vs.length ? vs.map(visitRow).join("") : emptyRow("لا توجد زيارات غير مطابقة");
  }

  const title = t(TITLES[kind]);
  const head = `<div class="pm-head">
      <div class="pm-av kd-av"><i class="bi ${ICONS[kind]}"></i></div>
      <div class="pm-id">${kind === "executed" || kind === "mismatch" ? "" : `<div class="pm-name"><b>${esc(title)}</b></div>`}
        ${kind === "executed" || !sub ? "" : `<div class="pm-sub">${esc(sub)}</div>`}</div>
      <div class="pm-cnt"><b>${esc(String(value))}</b><span>${esc(t(kind === "rate" ? "النسبة" : "الإجمالي"))}</span></div>
    </div>`;
  const bar = `<div class="kd-bar no-print">
      <button class="btn btn-soft btn-sm" id="kd-print"><i class="bi bi-printer ms-1"></i>${esc(t("طباعة / PDF"))}</button>
      <button class="btn btn-navy btn-sm" id="kd-xls"><i class="bi bi-file-earmark-excel ms-1"></i>${esc(t("تصدير Excel"))}</button>
    </div>`;
  const api = modal(esc(title), head + bar + `<div class="pm-list">${html}</div>`, {
    size: "modal-lg",
    onMount: (wrap) => {
      wrap.querySelectorAll("[data-vid]").forEach(b => {
        b.onclick = () => { const v = state.visits.find(x => x.id === b.dataset.vid); if (v) { api.close(); setTimeout(() => visitDetail(v), 250); } };
      });
      const part = { name: TITLES[kind], headers, rows };
      wrap.querySelector("#kd-print").onclick = () => printReport({ title: TITLES[kind], sub: kind === "executed" ? "" : sub, meta: [periodLine(f.from, f.to), [f.rep ? (state.reps.get(f.rep)?.name || f.rep) : "", f.area || ""].filter(Boolean).join(" · ")].filter(Boolean), parts: [part], brand: state.branding });
      wrap.querySelector("#kd-xls").onclick = () => exportParts({ filename: `${TITLES[kind]}-${f.from}.xlsx`, parts: [part] });
    }
  });
}
