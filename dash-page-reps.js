import { state } from "./dash-data.js";
import { summarize } from "./dash-analytics.js";
import { $, dataTable, skeleton, repAvatar, pageHead } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { L, repsList, today, isReady } from "./dash-common.js";
import { printReport, exportParts } from "./shared-reportkit.js";

export default {
  title: "Reps",
  render(host) {
    if (!isReady("reps", "plans", "visits")) { host.innerHTML = skeleton(4); return; }
    // حالة فاضية واضحة: مفيش بيانات لسه (مش خطأ)
    if (state.reps.size === 0) {
      host.innerHTML = pageHead("Reps", "No reps yet", `<button class="btn btn-gold px-3" id="r-add0"><i class="bi bi-person-plus ms-1"></i> Add the first rep</button>`) + `<div class="card-x"><div class="empty"><i class="bi bi-people"></i>No data yet — add your first rep and their data will appear here</div></div>`;
      $("#r-add0", host).onclick = () => { location.hash = "#/rep-new"; };
      return;
    }
    const t = today(), mo = t.slice(0, 8) + "01";
    host.innerHTML = pageHead("Reps", `<span>${state.reps.size} reps</span> · <span>Tap any rep to open his full profile</span>`, `<div class="d-flex gap-2 no-print"><button class="btn btn-soft px-3" id="r-print"><i class="bi bi-printer ms-1"></i> Print / PDF</button><button class="btn btn-navy px-3" id="r-xls"><i class="bi bi-file-earmark-excel ms-1"></i> Export Excel</button><button class="btn btn-gold px-3" id="r-add"><i class="bi bi-person-plus ms-1"></i> Add rep</button></div>`) + `<div class="card-x"><input id="r-q" class="form-control mb-3" type="search" autocomplete="off" placeholder="🔍 Search by any part of the name, code or phone" style="max-width:420px"><div id="r-tbl"></div></div>`;
    const rows = repsList().map(r => { const s = summarize(state.plans, state.visits, mo, t, t, { rep: r.id }); return { r, rate: s.rate, visits: s.visits.length }; });
    const norm = (v) => String(v || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
    const hay = (x) => norm([x.r.name, x.r.code, x.r.phone, x.r.email, x.r.area, x.r.title].join(" "));
    const draw = (q) => { const w = norm(q).split(" ").filter(Boolean); const list = w.length ? rows.filter((x) => { const h = hay(x); return w.every((k) => h.indexOf(k) >= 0); }) : rows; drawTable(list); };
    const drawTable = (list) => dataTable($("#r-tbl", host), [
      { t: "Rep", render: x => `<span class="d-flex align-items-center gap-2">${repAvatar(x.r, 38)}<span class="rep-name"><b>${esc(x.r.name)}</b><br><small class="text-secondary rep-sub"><span>${esc(x.r.phone || "")}</span><span class="rep-m2"><span>${esc(x.r.title ? x.r.title + " · " + (x.r.area || "—") : (x.r.area || "—"))}</span> · ${x.visits} Visit</span></small></span></span>`, val: x => x.r.name },
      { t: "Code", cls: "c-code", render: x => `<code>${esc(x.r.code)}</code>`, val: x => x.r.code },
      { t: "Area", cls: "c-area", render: x => esc(x.r.area || "—"), val: x => x.r.area || "" },
      { t: "Status", cls: "c-st", render: x => x.r.status === "active" ? '<span class="badge-soft b-success">Active</span>' : '<span class="badge-soft b-danger">Suspended</span>', val: x => x.r.status },
      { t: "Visits this month", cls: "c-vis", render: x => x.visits, val: x => x.visits },
      { t: "Achievement (month)", cls: "c-rate", render: x => `<div class="progress" style="height:8px;min-width:90px"><div class="progress-bar bg-warning" style="width:${x.rate}%"></div></div><small>${x.rate}%</small>`, val: x => x.rate },
      { t: "", cls: "c-chev", render: () => `<i class="bi bi-chevron-left text-secondary"></i>` }
    ], list, { onRow: x => { location.hash = "#/rep/" + x.r.id; } });
    draw("");
    $("#r-q", host).oninput = (e) => draw(e.target.value);
    const rPart = () => ({ name: "Reps", headers: ["Rep", "Code", "Area", "Phone", "Status", "Visits this month", "Completion rate %"],
      rows: rows.map(x => [x.r.name, x.r.code, x.r.area || "", x.r.phone || "", x.r.status === "active" ? "Active" : "Suspended", x.visits, x.rate]) });
    $("#r-print", host).onclick = () => printReport({ title: "Reps", sub: L(`${state.reps.size} reps`, `${state.reps.size} reps`), meta: [L(`Month to date ${t}`, `Month to ${t}`)], parts: [rPart()], brand: state.branding });
    $("#r-xls", host).onclick = () => exportParts({ filename: `${L("Reps","reps")}-${t}.xlsx`, parts: [rPart()] });
    $("#r-add", host).onclick = () => { location.hash = "#/rep-new"; };
  }
};
