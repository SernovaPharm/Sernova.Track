import { SECTION_FLAGS, sectionEnabled, saveSections } from "./shared-sections.js";
import { state, saveProduct, deleteProduct, subscribe as stateSub, errText, updateBranding } from "./dash-data.js";
import { $, $$, toast, confirmBox, dataTable, skeleton, modal } from "./dash-ui.js";
import { esc, toDate } from "./shared-utils.js";
import { compressLogo } from "./shared-branding.js";

const ACTIONS = { create_rep: "Create rep", update_rep: "Edit rep", rep_status: "Change rep status", reset_pin: "Reset PIN", add_doctor: "Add doctor", edit_doctor: "Edit doctor", delete_doctor: "Delete doctor", import_doctors: "Import doctors", reset_ref: "Reset reference location", reopen_plan: "Reopen plan", approve_plan: "Approve plan", delete_plan: "Delete plan", delete_visit: "Delete visit", delete_rep: "Delete rep", send_note: "Send note", save_product: "Save product", save_branding: "Save company identity", delete_product: "Delete product", seed_demo: "Load demo data", visit: "Log visit", submit_plan: "Approve plan", save_draft: "Save draft", add_doctor_rep: "Add doctor", change_pin: "Change PIN" };
export default {
  title: "Settings",
  async render(host) {
    if (host.dataset.built === "1" && host.querySelector("#pr-list")) return;
    host.dataset.built = "1";
    host.innerHTML = `<div class="row g-3"><div class="col-12"><div class="card-x"><h6>Company identity (shown on login screens, the top of the app and printed reports)</h6>
      <div class="row g-3 align-items-end">
        <div class="col-md-5"><label class="form-label">Company / app name</label><input id="br-name" class="form-control" maxlength="60" value="${esc(state.branding.name)}" placeholder="Example: Sernova Pharma"></div>
        <div class="col-md-4"><label class="form-label">Logo (PNG or JPG, compressed automatically)</label><input type="file" id="br-file" accept="image/*" class="form-control"></div>
        <div class="col-md-3"><button class="btn btn-gold w-100" id="br-save"><i class="bi bi-check2 ms-1"></i> Save identity</button></div></div>
      <div class="d-flex align-items-center gap-3 mt-3"><span id="br-prev">${state.branding.logo ? `<img src="${state.branding.logo}" alt="" style="max-height:56px;max-width:110px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:4px">` : '<span class="text-secondary small">No saved logo</span>'}</span>
      <small class="text-secondary">To remove the logo: save with no image selected — an empty file field will not change the logo. To remove it press <a href="#" id="br-clear">Remove logo</a>.</small></div></div></div>
      </div>
      <div class="card-x"><h6>Enabled sections</h6><p class="small text-secondary">These switches apply to the manager dashboard and corresponding sections in the rep app. Turning a section off does not delete records.</p><div class="row g-2">${SECTION_FLAGS.map(([key, label]) => `<div class="col-12 col-md-6"><label class="form-check"><input class="form-check-input" type="checkbox" data-section-key="${key}" ${sectionEnabled(key) ? "checked" : ""}> <span class="form-check-label">${label}</span></label></div>`).join("")}</div><button class="btn btn-gold mt-3" type="button" id="sections-save">Save enabled sections</button></div>
      <div class="card-x"><div class="d-flex justify-content-between align-items-center mb-2"><h6 class="mb-0">Products the reps present</h6>
      <button class="btn btn-gold btn-sm" id="pr-add"><i class="bi bi-plus-lg ms-1"></i> Add product</button></div>
      <p class="small text-secondary">These products appear to the rep as ready suggestions while logging a visit.</p><div id="pr-list"></div></div>
      <div class="card-x"><div class="d-flex justify-content-between align-items-center mb-2"><h6 class="mb-0">Managers (for Double visits)</h6>
      </div>
      <p class="small text-secondary">The list is built from current manager and supervisor accounts. It cannot be edited here.</p><div id="mg-list"><div class="text-secondary small">Loading...</div></div></div>`;
    $("#sections-save", host).onclick = async e => {
      const button = e.currentTarget; button.disabled = true;
      try { await saveSections(Object.fromEntries($$("[data-section-key]", host).map(input => [input.dataset.sectionKey, input.checked]))); toast("Section settings saved", "ok"); }
      catch (err) { toast(errText(err), "err"); }
      finally { button.disabled = false; }
    };
    const drawProducts = () => {
      if (!$("#pr-list", host)) { if (unsub) unsub(); return; } // غادرنا الصفحة: أوقف الاشتراك
      const L = [...state.products.values()].sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
      $("#pr-list", host).innerHTML = L.length ? `<div class="d-flex flex-wrap gap-2">${L.map(x => `<span class="chip-x"><i class="bi bi-box-seam me-1"></i>${esc(x.name)}<button class="chip-del" data-pd="${x.id}" title="Delete"><i class="bi bi-x-lg"></i></button></span>`).join("")}</div>` : '<div class="text-secondary small">No products yet. Add the first one.</div>';
      $$("[data-pd]", host).forEach(b => b.onclick = async () => { if (await confirmBox("Delete this product?", "Delete", true)) { try { await deleteProduct(b.dataset.pd); drawProducts(); toast("Product deleted", "ok"); } catch (e) { toast(errText(e), "err"); } } });
    };
    const unsub = stateSub(drawProducts);
    drawProducts();
    const box = $("#mg-list", host);
    const drawManagers = () => {
      if (!box.isConnected) { unsubscribeManagers(); return; }
      box.textContent = state.managerDirectoryReady ? (state.managers.map(m => m.name).join(" · ") || "No active managers.") : "Waiting for the current manager directory.";
    };
    const unsubscribeManagers = stateSub(drawManagers); drawManagers();
    $("#pr-add", host).onclick = () => modal("Add product", `<label class="form-label">Product name *</label><input id="pn" class="form-control" maxlength="80"><div id="pn-msg" class="mt-2"></div>`,
      { footer: `<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="pn-ok">Save</button>`,
        onMount: (w, api) => $("#pn-ok", w).onclick = async () => {
          const b = $("#pn-ok", w); b.disabled = true;
          try { await saveProduct($("#pn", w).value); api.close(); drawProducts(); toast("Product saved", "ok"); }
          catch (e) { $("#pn-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
        } });
    let brLogo = state.branding.logo;
    $("#br-file", host).onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try { brLogo = await compressLogo(f); $("#br-prev", host).innerHTML = `<img src="${brLogo}" alt="" style="max-height:56px;max-width:110px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:4px">`; }
      catch (x) { toast("Could not read image", "err"); }
    };
    $("#br-clear", host).onclick = e => { e.preventDefault(); brLogo = ""; $("#br-prev", host).innerHTML = '<span class="text-secondary small">The logo will be removed on save</span>'; };
    $("#br-save", host).onclick = async () => {
      const b = $("#br-save", host); b.disabled = true;
      try {
        await updateBranding({ name: $("#br-name", host).value, logo: brLogo });
        document.title = state.branding.name + " | Dashboard";
        window.dispatchEvent(new Event("pt-brand"));
        toast("Company identity saved", "ok");
      } catch (x) { toast(errText(x), "err"); }
      b.disabled = false;
    };
  }
};
