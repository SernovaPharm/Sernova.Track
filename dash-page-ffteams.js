// ===== Field Force: Team =====
import { state, subscribe, errText } from "./dash-data.js";
import { $, modal, toast, confirmBox, pageHead, skeleton, blockedMsg } from "./dash-ui.js";
import { bulkBar, bulkCell, wireBulk } from "./shared-bulk.js";
import { esc } from "./shared-utils.js";
import {
  ff, onFF, startFF, ffReady, ffError, SPECS, nextCode, saveTeam, deleteTeam, teamUsers,
  comboHtml, multiHtml, wireFF, val, pickVals
} from "./shared-ff.js";
import { openProductForm } from "./dash-page-ffproducts.js";

const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
const prodNames = () => [...state.products.values()].map((p) => p.name).filter(Boolean).sort((a, b) => a.localeCompare(b, "en"));

export default {
  title: "Team",
  render(host) {
    startFF();
    const draw = () => {
      if (!ffReady("teams")) { host.innerHTML = pageHead("Team", "") + skeleton(3); return; }
      const err = ffError("teams");
      const rows = ff.teams || [];
      host.innerHTML = pageHead("Team", "",
        `<button class="btn btn-gold px-3" id="ff-add"><i class="bi bi-plus-lg ms-1"></i> Add team</button>`)
        + (err ? `<div class="alert alert-danger">${esc(errText(err))}</div>` : "")
        + `<div class="card-x">
            <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
              <input class="form-control ff-q" type="search" placeholder="Search any part of a team name, product or specialty" style="max-width:420px">
              <span class="text-secondary small ms-auto">${rows.length} team${rows.length === 1 ? "" : "s"}</span>
            </div>
            ${bulkBar()}
            <div class="table-responsive"><table class="table align-middle ff-tbl mb-0"><thead><tr>
              <th class="bulk-td"></th><th>Name</th><th>Code</th><th>Products</th><th>Specialty</th><th></th>
            </tr></thead><tbody>${rows.length ? rows.map((r) => `<tr data-q="${esc([r.name, r.code, (r.products || []).join(" "), (r.specialties || []).join(" "), r.specialty].join(" "))}">
              ${bulkCell(esc(r.id))}
              <td><b>${esc(r.name)}</b></td>
              <td><span class="ff-code">${esc(r.code)}</span></td>
              <td>${(r.products || []).length ? (r.products || []).map((p) => `<span class="ff-tag">${esc(p)}</span>`).join(" ") : '<span class="text-secondary">—</span>'}</td>
              <td>${(r.specialties && r.specialties.length ? r.specialties : (r.specialty ? [r.specialty] : [])).map((x) => `<span class="ff-tag">${esc(x)}</span>`).join(" ") || '<span class="text-secondary">—</span>'}</td>
              <td class="text-nowrap text-end"><button class="btn btn-soft btn-sm" data-edit="${esc(r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-soft btn-sm text-danger" data-del="${esc(r.id)}" title="Delete"><i class="bi bi-trash"></i></button></td>
            </tr>`).join("") : `<tr><td colspan="6"><div class="empty"><i class="bi bi-people-fill"></i>No teams yet.</div></td></tr>`}</tbody></table></div>
          </div>`;
      const q = host.querySelector(".ff-q");
      if (q) q.oninput = () => {
        const v = norm(q.value);
        host.querySelectorAll("tbody tr[data-q]").forEach((tr) => { tr.style.display = norm(tr.getAttribute("data-q")).indexOf(v) >= 0 ? "" : "none"; });
      };
      host.querySelector("#ff-add").onclick = () => form(null, draw);
      host.querySelectorAll("[data-edit]").forEach((b) => { b.onclick = () => form(rows.find((r) => r.id === b.getAttribute("data-edit")), draw); });
      wireBulk(host, async (ids) => {
        if (!(await confirmBox(`Delete ${ids.length} selected team${ids.length === 1 ? "" : "s"}?<br><span class="small">Teams still used by employees are skipped.</span>`, "Delete", true))) { draw(); return; }
        let done = 0, skipped = 0;
        for (const id of ids) { try { await deleteTeam(id); done += 1; } catch (e) { skipped += 1; } }
        toast(`Deleted ${done}${skipped ? `, skipped ${skipped} (still used)` : ""}`, skipped ? "inf" : "ok");
        draw();
      });
      host.querySelectorAll("[data-del]").forEach((b) => {
        b.onclick = async () => {
          const r = rows.find((x) => x.id === b.getAttribute("data-del"));
          if (!r) return;
          if (!ffReady("employees")) return blockedMsg("Cannot check references", "Employee records are still loading. Try again in a moment.");
          const used = teamUsers(r.name);
          if (used.length) return blockedMsg("Cannot delete team", `<b>${esc(r.name)}</b> is used by ${used.length} employee record${used.length === 1 ? "" : "s"}. Update them first.`);
          if (!(await confirmBox(`Delete team <b>${esc(r.name)}</b> (${esc(r.code)})?<br><span class="small">This removes the record only. Nothing else is changed.</span>`, "Delete", true))) return;
          try { await deleteTeam(r.id); toast("Deleted", "ok"); } catch (e) { const m = e.message || errText(e); if (/^Cannot|still loading/.test(m)) blockedMsg("Cannot delete team", esc(m)); else toast(m, "err"); }
        };
      });
    };
    draw();
    this._off = onFF(draw);
  },
  destroy() { if (this._off) this._off(); }
};

export function openTeamForm(refresh, row) { return form(row, refresh); }

function form(row, refresh) {
  const isEdit = !!row;
  const body = `<div class="ff-gap"></div>
    <div class="row g-3">
      <div class="col-12 col-md-6"><label class="form-label">Name</label><input class="form-control" id="ff-name" placeholder="e.g. Gamma" value="${esc(row ? row.name : "")}"></div>
      <div class="col-12 col-md-6"><label class="form-label">Code (auto)</label><input class="form-control" id="ff-code" readonly value="${esc(row ? row.code : nextCode("teams"))}"></div>
    </div>
    <div class="ff-gap"></div>
    <div class="row g-3">
      <div class="col-12"><label class="form-label">Products</label>${multiHtml(prodNames(), "Search product", "", "", { text: "No products yet", btn: "Add product", act: "product" })}</div>
      <div class="col-12"><label class="form-label">Specialty</label>${multiHtml(SPECS, "Pick specialties", "", "ff-multi-sp", { text: "No specialties" })}</div>
    </div>
`;

  modal(`${isEdit ? "Edit" : "Add"} team`, body, {
    size: "modal-lg",
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="ff-save">Save</button>`,
    onMount: (w, api) => {
      // لو مفيش منتجات في النظام: زرار «Add product» جوه الدروب داون بيفتح فورم المنتج
      const prodBox = w.querySelector(".ff-multi:not(.ff-multi-sp)");
      const refreshProds = () => { if (!prodBox) return; if (prodBox._ffSetItems) prodBox._ffSetItems(prodNames()); if (prodBox._ffRepaint) prodBox._ffRepaint(); };
      w.addEventListener("ff:empty-action", (ev) => { if (ev.detail === "product") openProductForm(refreshProds); });
      const offProds = subscribe(refreshProds);
      w.addEventListener("hidden.bs.modal", offProds);
      // القيم الحالية تتكتب قبل ربط المكوّنات عشان الشيبس تترسم بالمعالجات الصح
      if (row) {
        const multi = w.querySelector(".ff-multi");
        if (multi) multi.dataset.values = JSON.stringify(row.products || []);
        const sp = w.querySelector(".ff-multi-sp");
        if (sp) sp.dataset.values = JSON.stringify(row.specialties || (row.specialty ? String(row.specialty).split(" · ") : []));
      }
      wireFF(w);
      $("#ff-save", w).onclick = async () => {
        const b = $("#ff-save", w); b.disabled = true;
        try {
          const f = {
            name: val(w, "#ff-name"), code: val(w, "#ff-code"),
            products: pickVals(w, ".ff-multi:not(.ff-multi-sp)") ,
            specialties: pickVals(w, ".ff-multi-sp")
          };
          if (!f.name) { toast("Team name is required", "err"); b.disabled = false; return; }
          if (!f.specialties || !f.specialties.length) { toast("Specialty is required", "err"); b.disabled = false; return; }
          // النافذة والرسالة فورًا، والكتابة على السيرفر بعدها
          api.close(); toast(isEdit ? "Saved" : "Added", "ok"); refresh();
          saveTeam(f, row ? row.id : null).catch((e) => toast(e.message || errText(e), "err", 8000));
        } catch (e) { const m = e.message || errText(e); if (/^Cannot|still loading/.test(m)) { b.disabled = false; blockedMsg("Cannot save team", esc(m)); } else { toast(m, "err"); b.disabled = false; } }
      };
    }
  });
}
