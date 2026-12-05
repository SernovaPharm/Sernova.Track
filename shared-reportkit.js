// أدوات الطباعة والتصدير المشتركة بين اللوحة وتطبيق المندوب.
// الطباعة تُخرج ورقة A4 منسقة بهوية الشركة، والتصدير يخرج Excel (أو CSV لو الإكسل غير متاح).
import { esc } from "./shared-utils.js";
import { dateLoc } from "./shared-i18n.js";

const CSS = `
#print-root{display:none;font-family:"Cairo",sans-serif;color:#000;line-height:1.45;box-sizing:border-box}
#print-root *{box-sizing:border-box}
#print-root *{line-height:1.45}
@media print{
  body.printing #app,body.printing #toasts,body.printing #sheet-root,body.printing #modal-root,body.printing .modal,body.printing .modal-backdrop{display:none!important}
  body.printing #print-root{display:block!important}
  body.printing{background:#fff!important}
  body.printing .demo-pill,body.printing #inst-bar,body.printing .no-print{display:none!important}

}
#print-root .pr-head{display:flex;align-items:flex-start;gap:14px;border-bottom:2px solid #0F1B33;padding:0 3px 8px;margin-bottom:12px;overflow:hidden}
#print-root .pr-head img{flex:0 0 auto;max-height:60px;max-width:130px;object-fit:contain}
#print-root .pr-head .pr-id{flex:1 1 auto;min-width:0}
#print-root .pr-head .pr-meta{flex:0 0 auto;max-width:45%;text-align:end;padding-top:3px}
#print-root .pr-head h2,#print-root .pr-head h4,#print-root .pr-head .pr-sub{display:block;clear:none}
#print-root .pr-head h2{margin:0;color:#0F1B33;font-size:16pt;font-weight:800;padding-inline-end:2px}
#print-root .pr-head h4{margin:2px 0;color:#8a6410;font-size:12pt;font-weight:700}
#print-root .pr-sub{color:#444;font-size:9.5pt;white-space:nowrap}
#print-root h3{font-size:11pt;font-weight:800;color:#0F1B33;border-right:4px solid #C9962B;padding-right:8px;margin:14px 0 6px;break-after:avoid;page-break-after:avoid}
#print-root .pr-tbl{width:100%;border-collapse:collapse;font-size:9.5pt;border:1px solid #b9c1cd;table-layout:auto}
#print-root .pr-tbl thead{display:table-header-group}
#print-root .pr-tbl th{background:#e6ebf2;color:#0F1B33;font-weight:800;border:1px solid #b9c1cd;border-bottom:2px solid #0F1B33;padding:6px 8px;text-align:right;vertical-align:middle;white-space:nowrap}
#print-root .pr-tbl td{border:1px solid #cfd5df;padding:5px 8px;text-align:right;vertical-align:middle;overflow-wrap:break-word}
#print-root .pr-tbl td.nw{white-space:nowrap}
#print-root .pr-tbl td.n{text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
#print-root .pr-tbl th.n{text-align:center}
#print-root .pr-tbl td.w{min-width:34mm}
#print-root .pr-tbl tr{break-inside:avoid;page-break-inside:avoid}
#print-root .pr-tbl tbody tr:nth-child(even) td{background:#f5f7fa}
#print-root .pr-tbl.pr-wide{font-size:8.3pt}
#print-root .pr-tbl.pr-wide th,#print-root .pr-tbl.pr-wide td{padding:4px 6px}
#print-root bdi{unicode-bidi:isolate}
#print-root .pr-foot{border-top:1px solid #333;color:#333;font-size:8.5pt;margin-top:14px;padding-top:5px;text-align:center}
#print-root .pr-kv td:first-child{width:34%;font-weight:700;background:#f4f4f4}
#print-root .pr-note{font-size:9pt;color:#333;margin:6px 0 0}
`;

let safety = null;
function endPrint() { document.body.classList.remove("printing"); clearTimeout(safety); }

function ensureRoot() {
  let root = document.getElementById("print-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "print-root"; root.dir = "rtl";
    document.body.appendChild(root);
  }
  if (!document.getElementById("pr-kit-css")) {
    const s = document.createElement("style"); s.id = "pr-kit-css"; s.textContent = CSS;
    document.head.appendChild(s);
  }
  return root;
}

const cell = c => esc(String(c == null ? "" : c));
// عزل التواريخ بصيغة ISO حتى لا يعكسها اتجاه النص العربي
const bidi = s2 => String(s2).replace(/\d{4}-\d{2}-\d{2}/g, m => "\u2066" + m + "\u2069");

const NUM = /^[+-]?[\d\u0660-\u0669.,]+\s?%?$/;
const SHORT = /^[\d\u0660-\u0669:\/\-.\s]*(?:[صمPAMpam]{1,2})?$/;
// سطر الفترة للورق: يوم واحد = تاريخ واحد، وإلا من - إلى (سطر واحد نظيف)
export function periodLine(from, to) { return from === to || !to ? `الفترة: ${from}` : `الفترة: من ${from} إلى ${to}`; }

function tableHtml(part) {
  const nc = part.headers.length;
  // قرار لكل عمود: رقمي (يتوسّط) / قصير (لا يلتف) / نصي طويل (يلتف داخل عرض معقول)
  const kind = part.headers.map((h, i) => {
    const vals = part.rows.map(r => String(r[i] == null ? "" : r[i]));
    if (vals.length && vals.every(v => v === "" || v === "—" || NUM.test(v.trim()))) return "n";
    const mx = Math.max(0, ...vals.map(v => v.length));
    return mx <= 24 ? "nw" : "w";
  });
  const fmt = (c, k) => { const v = cell(c); return /\d/.test(v) && k !== "w" ? `<bdi>${v}</bdi>` : v; };
  const head = `<tr>${part.headers.map((h, i) => `<th${kind[i] === "n" ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr>`;
  const body = part.rows.length
    ? part.rows.map(rw => `<tr>${rw.map((c, i) => `<td class="${kind[i]}">${fmt(c, kind[i])}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${nc}" style="text-align:center;color:#777">لا توجد بيانات</td></tr>`;
  const cls = nc >= 9 ? "pr-tbl pr-wide" : "pr-tbl";
  return `<table class="${cls}"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

// يطبع ورقة منسقة. parts: [{name, headers, rows}] — أو {name, html} لمحتوى جاهز
export function printReport({ title, sub = "", meta = [], parts = [], brand = {}, note = "" }) {
  const br = brand && brand.name ? brand : { name: "PharmaTrack", logo: "" };
  const root = ensureRoot();
  // الجداول العريضة تُطبع بالعرض (landscape) حتى لا تتكسر الأعمدة
  const wide = parts.some(p => p.headers && p.headers.length >= 9);
  let pageCss = document.getElementById("pr-page");
  if (!pageCss) { pageCss = document.createElement("style"); pageCss.id = "pr-page"; document.head.appendChild(pageCss); }
  // عرض ثابت داخل هوامش A4 حتى لا يخرج المحتوى عن حدود الورقة في أي متصفح
  pageCss.textContent = wide
    ? "@media print{@page{size:A4 landscape;margin:10mm}#print-root{width:277mm!important;margin:0 auto}body.printing #print-root.pr-fit{min-height:190mm;display:flex!important;flex-direction:column}#print-root.pr-fit .pr-foot{margin-top:auto}}"
    : "@media print{@page{size:A4 portrait;margin:12mm}#print-root{width:186mm!important;margin:0 auto}body.printing #print-root.pr-fit{min-height:273mm;display:flex!important;flex-direction:column}#print-root.pr-fit .pr-foot{margin-top:auto}}";
  const issued = new Date().toLocaleString(dateLoc());
  root.innerHTML = `
    <div class="pr-head">${br.logo ? `<img src="${esc(br.logo)}" alt="">` : ""}
      <div class="pr-id"><h2>${esc(br.name)}</h2><h4>${esc(title)}</h4></div>
      ${(sub || meta.length) ? `<div class="pr-meta">${sub ? `<div class="pr-sub">${esc(bidi(sub))}</div>` : ""}${meta.length ? `<div class="pr-sub">${esc(bidi(meta.join(" · ")))}</div>` : ""}</div>` : ""}
    </div>
    ${parts.map(p => p.html ? `<h3>${esc(p.name)}</h3>${p.html}` : `<h3>${esc(p.name)} (${p.rows.length})</h3>${tableHtml(p)}`).join("")}
    ${note ? `<div class="pr-note">${esc(note)}</div>` : ""}
    <div class="pr-foot">${esc(br.name)} — نظام متابعة المناديب · ${esc(issued)}</div>`;
  // لو التقرير بيسع صفحة واحدة، نثبّت التذييل في آخر الورقة بدل ما يسيب فراغ تحته
  root.classList.remove("pr-fit");
  root.style.width = wide ? "277mm" : "186mm";
  if (root.scrollHeight <= (wide ? 700 : 1000)) root.classList.add("pr-fit");
  document.body.classList.add("printing");
  window.onafterprint = endPrint;
  clearTimeout(safety);
  safety = setTimeout(endPrint, 4000);
  setTimeout(() => { try { window.print(); } catch (e) {} }, 80);
}

// جدول بندين (البند / القيمة) للطباعة — مناسب لتفاصيل زيارة أو ملف مندوب
export function kvPart(name, pairs) {
  return { name, headers: ["البند", "القيمة"], rows: pairs.filter(p => p && p[1] !== undefined) };
}

function csvDownload(filename, headers, rows) {
  const q = v => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "\uFEFF" + [headers, ...rows].map(r => r.map(q).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = filename.replace(/\.xlsx$/i, "") + ".csv";
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

function loadXlsx() {
  if (window.XLSX) return Promise.resolve(true);
  return new Promise(res => {
    const s = document.createElement("script");
    s.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    s.onload = () => res(!!window.XLSX);
    s.onerror = () => res(false);
    document.head.appendChild(s);
    setTimeout(() => res(!!window.XLSX), 6000);
  });
}

// يصدّر Excel. لو المكتبة غير متاحة (بدون إنترنت) ينزل CSV يفتح في إكسل.
export async function exportParts({ filename, parts }) {
  const ok = await loadXlsx();
  if (!ok) { csvDownload(filename, parts[0].headers, parts[0].rows); return "csv"; }
  const wb = XLSX.utils.book_new();
  parts.forEach(p => {
    const ws = XLSX.utils.aoa_to_sheet([p.headers, ...p.rows]);
    ws["!cols"] = p.headers.map((h, i) => ({ wch: Math.min(40, Math.max(String(h).length + 4, ...p.rows.slice(0, 60).map(r => String(r[i] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, (p.name || "ورقة").slice(0, 31));
  });
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(wb, filename);
  return "xlsx";
}

export const exportSheet = opts => exportParts({ filename: opts.filename, parts: [{ name: opts.sheet || "البيانات", headers: opts.headers, rows: opts.rows }] });

// زرّان جاهزان (طباعة + تصدير) لأي شاشة
export const printButtons = (printId, xlsId, labels = ["طباعة / PDF", "تصدير Excel"]) => `
  <div class="d-flex gap-2 no-print">
    <button class="btn btn-soft" id="${printId}"><i class="bi bi-printer ms-1"></i> ${esc(labels[0])}</button>
    <button class="btn btn-navy" id="${xlsId}"><i class="bi bi-file-earmark-excel ms-1"></i> ${esc(labels[1])}</button>
  </div>`;
