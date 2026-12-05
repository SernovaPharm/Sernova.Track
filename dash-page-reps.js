import { state } from "./dash-data.js";
import { summarize } from "./dash-analytics.js";
import { $, dataTable, skeleton, repAvatar, pageHead } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { repsList, today, isReady } from "./dash-common.js";
import { printReport, exportParts } from "./shared-reportkit.js";

export default {
  title: "المناديب",
  render(host) {
    if (!isReady("reps", "plans", "visits")) { host.innerHTML = skeleton(4); return; }
    const t = today(), mo = t.slice(0, 8) + "01";
    host.innerHTML = pageHead("المناديب", `${state.reps.size} مندوب · اضغط على أي مندوب لفتح ملفه الكامل`, `<div class="d-flex gap-2 no-print"><button class="btn btn-soft px-3" id="r-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button><button class="btn btn-navy px-3" id="r-xls"><i class="bi bi-file-earmark-excel ms-1"></i> تصدير Excel</button><button class="btn btn-gold px-3" id="r-add"><i class="bi bi-person-plus ms-1"></i> إضافة مندوب</button></div>`) + `<div class="card-x"><input id="r-q" class="form-control mb-3" type="search" autocomplete="off" placeholder="🔍 ابحث بأي جزء من الاسم أو الكود أو الهاتف · Search" style="max-width:420px"><div id="r-tbl"></div></div>`;
    const rows = repsList().map(r => { const s = summarize(state.plans, state.visits, mo, t, t, { rep: r.id }); return { r, rate: s.rate, visits: s.visits.length }; });
    const norm = (v) => String(v || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
    const hay = (x) => norm([x.r.name, x.r.code, x.r.phone, x.r.email, x.r.area].join(" "));
    const draw = (q) => { const w = norm(q).split(" ").filter(Boolean); const list = w.length ? rows.filter((x) => { const h = hay(x); return w.every((k) => h.indexOf(k) >= 0); }) : rows; drawTable(list); };
    const drawTable = (list) => dataTable($("#r-tbl", host), [
      { t: "المندوب", render: x => `<span class="d-flex align-items-center gap-2">${repAvatar(x.r, 38)}<span><b>${esc(x.r.name)}</b><br><small class="text-secondary">${esc(x.r.phone || "")}</small></span></span>`, val: x => x.r.name },
      { t: "الكود", render: x => `<code>${esc(x.r.code)}</code>`, val: x => x.r.code },
      { t: "المنطقة", render: x => esc(x.r.area || "—"), val: x => x.r.area || "" },
      { t: "الحالة", render: x => x.r.status === "active" ? '<span class="badge-soft b-success">نشط</span>' : '<span class="badge-soft b-danger">موقوف</span>', val: x => x.r.status },
      { t: "زيارات الشهر", render: x => x.visits, val: x => x.visits },
      { t: "الإنجاز (الشهر)", render: x => `<div class="progress" style="height:8px;min-width:90px"><div class="progress-bar bg-warning" style="width:${x.rate}%"></div></div><small>${x.rate}%</small>`, val: x => x.rate },
      { t: "", render: () => `<i class="bi bi-chevron-left text-secondary"></i>` }
    ], list, { onRow: x => { location.hash = "#/rep/" + x.r.id; } });
    draw("");
    $("#r-q", host).oninput = (e) => draw(e.target.value);
    const rPart = () => ({ name: "المناديب", headers: ["المندوب", "الكود", "المنطقة", "الهاتف", "الحالة", "زيارات الشهر", "نسبة الإنجاز %"],
      rows: rows.map(x => [x.r.name, x.r.code, x.r.area || "", x.r.phone || "", x.r.status === "active" ? "نشط" : "موقوف", x.visits, x.rate]) });
    $("#r-print", host).onclick = () => printReport({ title: "المناديب", sub: `${state.reps.size} مندوب`, meta: [`الشهر حتى ${t}`], parts: [rPart()], brand: state.branding });
    $("#r-xls", host).onclick = () => exportParts({ filename: `المناديب-${t}.xlsx`, parts: [rPart()] });
    $("#r-add", host).onclick = () => { location.hash = "#/rep-new"; };
  }
};
