// ===== Field Force: Products =====
import { state, subscribe, saveProduct, deleteProduct, errText } from "./dash-data.js";
import { $, modal, toast, confirmBox, pageHead, skeleton, blockedMsg } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { startFF, freshProductRefs } from "./shared-ff.js";
import { bulkBar, bulkCell, wireBulk } from "./shared-bulk.js";

const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
const list = () => [...state.products.values()].map((p) => ({ id: p.id, name: p.name || "" })).sort((a, b) => a.name.localeCompare(b.name, "en"));

export default {
  title: "Products",
  render(host) {
    startFF();
    const draw = () => {
      if (!state.ready.reps && !state.products.size) { host.innerHTML = pageHead("Products", "") + skeleton(2); return; }
      const rows = list();
      host.innerHTML = pageHead("Products", "",
        `<button class="btn btn-gold px-3" id="ff-add"><i class="bi bi-plus-lg ms-1"></i> Add product</button>`)
        + `<div class="card-x">
            <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
              <input class="form-control ff-q" type="search" placeholder="Search any part of a product name" style="max-width:420px">
              <span class="text-secondary small ms-auto">${rows.length} product${rows.length === 1 ? "" : "s"}</span>
            </div>
            ${bulkBar()}
            <div class="table-responsive"><table class="table align-middle ff-tbl mb-0"><thead><tr><th class="bulk-td"></th><th>Name</th><th></th></tr></thead>
              <tbody>${rows.length ? rows.map((r) => `<tr data-q="${esc(r.name)}">${bulkCell(esc(r.id))}<td><b>${esc(r.name)}</b></td><td class="text-nowrap text-end"><button class="btn btn-soft btn-sm" data-edit="${esc(r.id)}" title="Edit"><i class="bi bi-pencil"></i></button><button class="btn btn-soft btn-sm text-danger" data-del="${esc(r.id)}" title="Delete"><i class="bi bi-trash"></i></button></td></tr>`).join("")
                : `<tr><td colspan="3"><div class="empty"><i class="bi bi-box-seam"></i>No products yet.</div></td></tr>`}</tbody></table></div>
          </div>`;
      const q = host.querySelector(".ff-q");
      if (q) q.oninput = () => {
        const v = norm(q.value);
        host.querySelectorAll("tbody tr[data-q]").forEach((tr) => { tr.style.display = norm(tr.getAttribute("data-q")).indexOf(v) >= 0 ? "" : "none"; });
      };
      host.querySelector("#ff-add").onclick = () => form(draw);
      host.querySelectorAll("[data-edit]").forEach((b) => { b.onclick = () => form(draw, rows.find((r) => r.id === b.getAttribute("data-edit"))); });
      wireBulk(host, async (ids) => {
        if (!(await confirmBox(`Delete ${ids.length} selected product${ids.length === 1 ? "" : "s"}?<br><span class="small">Products still used by a team are skipped.</span>`, "Delete", true))) { draw(); return; }
        let done = 0, skipped = 0;
        for (const id of ids) {
          const p = rows.find((x) => x.id === id);
          try { const refs = await freshProductRefs(p.name); if (refs.teams.length) throw new Error("used"); await deleteProduct(id); done += 1; }
          catch (e) { skipped += 1; }
        }
        toast(`Deleted ${done}${skipped ? `, skipped ${skipped} (still used)` : ""}`, skipped ? "inf" : "ok");
        draw();
      });
      host.querySelectorAll("[data-del]").forEach((b) => {
        b.onclick = async () => {
          const r = rows.find((x) => x.id === b.getAttribute("data-del"));
          if (!r) return;
          let refs;
          try { refs = await freshProductRefs(r.name); }
          catch (e) { return blockedMsg("Cannot check references", "Could not read the records that use this product, so it was not deleted."); }
          // الفرق مرجع حيّ للاسم، أما الزيارات فسجل تاريخي محفوظ بالاسم ومش بيتغيّر
          if (refs.teams.length) return blockedMsg("Cannot delete product", `<b>${esc(r.name)}</b> is used by ${refs.teams.length} team${refs.teams.length === 1 ? "" : "s"}: ${refs.teams.map((t) => esc(t)).join(", ")}. Remove it from those teams first.`);
          const hist = refs.visits ? `<br><span class="small">Recorded visits keep the product name as history and are not changed.</span>` : "";
          if (!(await confirmBox(`Delete product <b>${esc(r.name)}</b>?<br><span class="small">This removes the record only. Nothing else is changed.</span>${hist}`, "Delete", true))) return;
          try { await deleteProduct(r.id); toast("Deleted", "ok"); } catch (e) { toast(e.message || errText(e), "err"); }
        };
      });
    };
    draw();
    this._un = subscribe(draw);
  },
  destroy() { if (this._un) this._un(); }
};

export function openProductForm(refresh, row) { return form(refresh, row); }

function form(refresh, row) {
  
  const body = `<div class="ff-gap"></div>
    <div class="row g-3"><div class="col-12"><label class="form-label">Name</label><input class="form-control" id="ff-name" placeholder="e.g. Cardio Plus" value="${esc(row ? row.name : "")}"></div></div>
`;
  modal(`${row ? "Edit" : "Add"} product`, body, {
    footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="ff-save">Save</button>`,
    onMount: (w, api) => {
      $("#ff-save", w).onclick = async () => {
        const b = $("#ff-save", w); b.disabled = true;
        try {
          const nm = $("#ff-name", w).value.trim();
          // تغيير اسم المنتج بيكسر الفرق اللي شايلاه — بنمنعه وبنقول السبب
          if (row && nm !== String(row.name || "").trim()) {
            let refs;
            try { refs = await freshProductRefs(row.name); }
            catch (e) { b.disabled = false; return blockedMsg("Cannot check references", "Could not read the records that use this product, so the name was not changed."); }
            if (refs.teams.length) {
              b.disabled = false;
              return blockedMsg("Cannot rename product", `<b>${esc(row.name)}</b> is used by ${refs.teams.length} team${refs.teams.length === 1 ? "" : "s"}: ${refs.teams.map((t) => esc(t)).join(", ")}. Remove it from those teams first.`);
            }
          }
          if (!nm) { toast("Product name is required", "err"); b.disabled = false; return; }
          // النافذة والرسالة فورًا، والكتابة على السيرفر بعدها
          api.close(); toast(row ? "Saved" : "Added", "ok"); refresh();
          saveProduct(nm, row ? row.id : null).catch((e) => toast(e.message || errText(e), "err", 8000));
        } catch (e) { toast(e.message || errText(e), "err"); b.disabled = false; }
      };
    }
  });
}
