// نوافذ تفاصيل بطاقات الملخص (الكرات) في الرئيسية — بنفس أسلوب نافذة تفاصيل الموقع
import { state } from "./dash-data.js";
import { modal } from "./dash-ui.js";
import { visitDetail } from "./dash-visitdetail.js";
import { esc, fmtShortDate, fmtTime, fmtDist } from "./shared-utils.js";
import { LOC_STATUS, VISIT_KIND } from "./shared-constants.js";
import { t } from "./shared-i18n.js";

const ICONS = {
  reps: "bi-people", activeReps: "bi-person-check", doctors: "bi-person-vcard", planned: "bi-calendar-check",
  executed: "bi-check2-circle", overdue: "bi-alarm", rate: "bi-speedometer2", mismatch: "bi-geo-alt"
};
const TITLES = {
  reps: "إجمالي المناديب", activeReps: "المناديب النشطون", doctors: "إجمالي الأطباء المسجلين", planned: "الزيارات المخططة",
  executed: "الزيارات المنفذة", overdue: "الزيارات المتأخرة", rate: "نسبة تنفيذ الخطة", mismatch: "زيارات غير مطابقة للموقع"
};

const chip = st => `<span class="badge-soft b-${LOC_STATUS[st]?.cls || "secondary"}">${esc(t(LOC_STATUS[st]?.label || ""))}</span>`;
const row = (icon, color, main, sub, val, btn) => `<div class="kd-row">
    <div class="kd-ic kd-${color}"><i class="bi ${icon}"></i></div>
    <div class="kd-main"><b>${main}</b>${sub ? `<div class="kd-sub">${sub}</div>` : ""}</div>
    ${val ? `<div class="kd-val">${val}</div>` : ""}
    ${btn ? `<div class="kd-act"><button class="btn btn-soft btn-sm" data-vid="${btn}">${esc(t("تفاصيل الزيارة"))}</button></div>` : ""}
  </div>`;
const emptyRow = msg => `<div class="empty"><i class="bi bi-inbox"></i>${esc(t(msg))}</div>`;

export function openKpi(kind, ctx) {
  const { S, f, reps } = ctx;
  const inPeriod = `${esc(fmtShortDate(f.from))} — ${esc(fmtShortDate(f.to))}`;
  const scope = [f.rep ? (state.reps.get(f.rep)?.name || f.rep) : t("كل المناديب"), f.area ? f.area : t("كل المناطق")].join(" · ");
  const doneSet = new Set();
  S.visits.forEach(v => { if (v.planDate) doneSet.add(v.repId + "|" + v.planDate + "|" + v.doctorId); });
  let value = 0, rows = "", sub = "";

  if (kind === "reps" || kind === "activeReps") {
    const list = reps.filter(r => !f.rep || r.id === f.rep).map(r => {
      const vs = S.visits.filter(v => v.repId === r.id);
      const last = vs.slice().sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""))[0];
      return { r, n: vs.length, last };
    }).filter(x => kind === "activeReps" ? x.n > 0 : true).sort((a, b) => b.n - a.n);
    value = kind === "activeReps" ? S.activeReps : list.length;
    sub = kind === "activeReps" ? "مندوب سجّل زيارة واحدة على الأقل في الفترة" : "مندوب مسجّل في النظام";
    rows = list.length ? list.map(x => row("bi-person", "navy", esc(x.r.name),
      `${esc(x.r.area || "—")} · ${esc(x.r.status === "active" ? t("نشط") : t("موقوف"))}${x.last ? ` · ${esc(t("آخر زيارة"))}: ${esc(fmtShortDate(x.last.dayKey))}` : ""}`,
      `<b>${x.n}</b><span>${esc(t("زيارة"))}</span>`, "")).join("") : emptyRow("لا توجد بيانات في الفترة");
  } else if (kind === "doctors") {
    const docs = [...state.doctors.values()].filter(d => (!f.rep || d.repId === f.rep) && (!f.area || d.area === f.area))
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
    value = docs.length;
    sub = "طبيب مسجّل مطابق للفلتر";
    rows = docs.length ? docs.map(d => row("bi-person-vcard", "gold", esc(d.name),
      `${esc(d.area || "—")}${d.specialty ? ` · ${esc(d.specialty)}` : ""}${d.repId ? ` · ${esc(state.reps.get(d.repId)?.name || "")}` : ""}`,
      `<b>${S.visits.filter(v => v.doctorId === d.id).length}</b><span>${esc(t("زيارة"))}</span>`, "")).join("") : emptyRow("لا يوجد أطباء");
  } else if (kind === "planned") {
    const items = S.items.slice().sort((a, b) => (a.dayKey || "").localeCompare(b.dayKey || ""));
    value = S.planned;
    sub = "بند مخطط داخل الفترة (خطط معتمدة أو مرسلة)";
    rows = items.length ? items.map(it => {
      const ok = doneSet.has(`${it.repId}|${it.dayKey}|${it.doctorId}`);
      const late = !ok && it.dayKey < ctx.t;
      return row("bi-calendar-check", ok ? "ok" : late ? "bad" : "gold", esc(it.doctorName),
        `${esc(it.repName || "")} · ${esc(fmtShortDate(it.dayKey))}`,
        `<span class="badge-soft b-${ok ? "success" : late ? "danger" : "secondary"}">${esc(t(ok ? "تمت" : late ? "متأخرة" : "قادمة"))}</span>`, "");
    }).join("") : emptyRow("لا توجد زيارات مخططة في الفترة");
  } else if (kind === "executed") {
    const vs = S.visits.slice().sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
    value = S.executed;
    sub = `منفّذة من ${S.due} زيارة مستحقة داخل الفترة`;
    rows = vs.length ? vs.map(v => row("bi-check2-circle", v.locationStatus === "mismatch" ? "bad" : "ok", esc(v.doctorName),
      `${esc(v.repName)} · ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)} · ${esc(t(VISIT_KIND[v.kind] || ""))}`,
      chip(v.locationStatus), v.id)).join("") : emptyRow("لا توجد زيارات منفذة في الفترة");
  } else if (kind === "overdue") {
    const items = S.overdue.slice().sort((a, b) => (a.dayKey || "").localeCompare(b.dayKey || ""));
    value = items.length;
    sub = "بند مخطط مضى يومه ولم تُسجّل زيارته";
    rows = items.length ? items.map(it => row("bi-alarm", "bad", esc(it.doctorName),
      `${esc(it.repName || "")} · ${esc(fmtShortDate(it.dayKey))}`,
      `<span class="badge-soft b-danger">${esc(t("متأخرة"))}</span>`, "")).join("") : emptyRow("لا توجد زيارات متأخرة");
  } else if (kind === "rate") {
    value = S.rate + "%";
    sub = `${S.executed} منفّذة من ${S.due} مستحقة`;
    const per = reps.filter(r => !f.rep || r.id === f.rep).map(r => {
      const planned = S.items.filter(i => i.repId === r.id);
      const due = planned.filter(i => i.dayKey <= ctx.t);
      const ex = due.filter(i => doneSet.has(`${i.repId}|${i.dayKey}|${i.doctorId}`)).length;
      return { r, planned: planned.length, due: due.length, ex, pct: due.length ? Math.round(ex / due.length * 100) : 0 };
    }).sort((a, b) => b.pct - a.pct);
    rows = per.length ? per.map(x => `<div class="kd-row">
        <div class="kd-ic kd-gold"><i class="bi bi-speedometer2"></i></div>
        <div class="kd-main"><b>${esc(x.r.name)}</b>
          <div class="kd-sub">${x.ex} / ${x.due} ${esc(t("منفذة من المستحق"))} · ${esc(t("مخطط"))}: ${x.planned}</div>
          <div class="kd-prog"><i style="width:${x.pct}%"></i></div></div>
        <div class="kd-val"><b>${x.pct}%</b></div>
      </div>`).join("") : emptyRow("لا توجد خطط في الفترة");
  } else if (kind === "mismatch") {
    const vs = S.visits.filter(v => v.locationStatus === "mismatch").sort((a, b) => (b.deviceTime || "").localeCompare(a.deviceTime || ""));
    value = vs.length;
    sub = "زيارة سُجّلت بعيدًا عن موقع العيادة";
    rows = vs.length ? vs.map(v => row("bi-geo-alt", "bad", esc(v.doctorName),
      `${esc(v.repName)} · ${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}${v.refDistance != null ? ` · ${esc(t("المسافة"))}: ${fmtDist(v.refDistance)}` : ""}`,
      chip(v.locationStatus), v.id)).join("") : emptyRow("لا توجد زيارات غير مطابقة");
  }

  const head = `<div class="pm-head">
      <div class="pm-av kd-av"><i class="bi ${ICONS[kind]}"></i></div>
      <div class="pm-id"><div class="pm-name"><b>${esc(t(TITLES[kind]))}</b></div>
        <div class="pm-sub">${esc(sub)}</div>
        <div class="pm-sub">${inPeriod} · ${esc(scope)}</div></div>
      <div class="pm-cnt"><b>${esc(String(value))}</b><span>${esc(t(kind === "rate" ? "النسبة" : "الإجمالي"))}</span></div>
    </div>`;
  const api = modal(esc(t(TITLES[kind])), head + `<div class="pm-list">${rows}</div>`, {
    size: "modal-lg",
    onMount: (wrap) => {
      wrap.querySelectorAll("[data-vid]").forEach(b => {
        b.onclick = () => { const v = state.visits.find(x => x.id === b.dataset.vid); if (v) { api.close(); setTimeout(() => visitDetail(v), 250); } };
      });
    }
  });
}
