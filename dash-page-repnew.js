import { state, createRep, updateRep, errText } from "./dash-data.js";
import { $, toast, skeleton, repAvatar } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { PIN_LENGTH } from "./shared-constants.js";
import { isReady } from "./dash-common.js";
import { comboHtml, wireFF, JOB_TITLES } from "./shared-ff.js";

export default {
  title: "Reps",
  noLive: true,
  render(host, id) {
    if (!isReady("reps")) { host.innerHTML = skeleton(2); return; }
    const r = id ? state.reps.get(id) : null;
    if (id && !r) { host.innerHTML = `<a href="#/reps" class="back-link"><i class="bi bi-arrow-right"></i> All reps</a><div class="card-x"><div class="empty"><i class="bi bi-person-x"></i>This rep was not found</div></div>`; return; }
    const back = r ? "#/rep/" + r.id : "#/reps";
    host.innerHTML = `<a href="${back}" class="back-link"><i class="bi bi-arrow-right"></i> ${r ? "Back to the rep profile" : "All reps"}</a>
      <div class="ph"><div><h2>${r ? "Edit rep details" : "Add a new rep"}</h2><div class="ph-sub">${r ? "Edit the details then press save" : "Fill in the basic details; the rep will log in with the code and PIN"}</div></div></div>
      <div class="row g-3"><div class="col-lg-8"><div class="card-x"><div class="row g-3">
        <div class="col-md-6"><label class="form-label">Full name *</label><input id="rf-name" class="form-control" value="${esc(r?.name || "")}"></div>
        <div class="col-md-6"><label class="form-label">Rep code * ${r ? "(cannot change)" : ""}</label><input id="rf-code" class="form-control" ${r ? "disabled" : ""} value="${esc(r?.code || "")}" placeholder="Example: R001"></div>
        <div class="col-md-6"><label class="form-label">Phone</label><input id="rf-phone" type="tel" class="form-control" value="${esc(r?.phone || "")}"></div>
        <div class="col-md-6"><label class="form-label">Area responsible for</label><input id="rf-area" class="form-control" value="${esc(r?.area || "")}"></div>
        <div class="col-md-6"><label class="form-label">Job title</label><div id="rf-title">${comboHtml(JOB_TITLES, "Search job title", "")}</div></div>
        <div class="col-md-6"><label class="form-label">Email (optional)</label><input id="rf-email" type="email" class="form-control" value="${esc(r?.email || "")}"></div></div>
        ${r ? "" : `<div class="ff-gap"></div><div class="row g-3"><div class="col-md-6"><label class="form-label">Initial PIN * (${PIN_LENGTH} digits)</label><input id="rf-pin" class="form-control" inputmode="numeric" maxlength="${PIN_LENGTH}"></div></div>`}
        <div id="rf-msg" class="mt-3"></div>
        <div class="d-flex gap-2 mt-4"><button class="btn btn-gold px-4" id="rf-ok"><i class="bi bi-check2 ms-1"></i> ${r ? "Save changes" : "Save and create account"}</button><a class="btn btn-soft" href="${back}">Cancel</a></div></div></div>
      <div class="col-lg-4"><div class="card-x text-center">${r ? repAvatar(r, 84) : '<span class="avatar-fb" style="width:84px;height:84px;font-size:2rem"><i class="bi bi-person-plus"></i></span>'}
        <div class="fw-bold mt-3" style="color:var(--title)">${r ? esc(r.name) : "New rep"}</div>
        <p class="small text-secondary mt-2 mb-0">${r ? "The rep adds their photo from their menu inside the app." : "After saving, give the rep the code and PIN. He can add his own photo from the app."}</p></div></div></div>`;
    wireFF(host);
    const titleBox = $("#rf-title .ff-combo", host);
    if (r && r.title && titleBox) { titleBox.querySelector(".ff-in").value = r.title; titleBox.dataset.value = r.title; }
    $("#rf-ok", host).onclick = async () => {
      const b = $("#rf-ok", host), v = k => $("#" + k, host)?.value || ""; b.disabled = true;
      try {
        const titleV = titleBox ? (titleBox.dataset.value || titleBox.querySelector(".ff-in").value || "").trim() : "";
        const form = { name: v("rf-name"), code: v("rf-code"), phone: v("rf-phone"), area: v("rf-area"), email: v("rf-email"), pin: v("rf-pin"), title: titleV };
        if (r) { await updateRep(r.id, form); toast("Rep updated", "ok"); location.hash = "#/rep/" + r.id; }
        else { await createRep(form); toast("Rep created. Give him the code and PIN", "ok"); location.hash = "#/reps"; }
      } catch (e) { $("#rf-msg", host).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; b.disabled = false; }
    };
  }
};
