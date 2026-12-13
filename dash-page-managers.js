import { state, listSupervisors, createSupervisor, renameSupervisor, deleteSupervisor, assignTeam, errText } from "./dash-data.js";
import { $, modal, toast, confirmBox, skeleton, pageHead } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { isReady } from "./dash-common.js";

// توحيد النص للبحث: عربي/إنجليزي، تجاهل التشكيل والهمزات والتاء المربوطة والياء
const norm = v => String(v || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
const hit = (hay, q) => { const w = norm(q).split(" ").filter(Boolean); const h = norm(hay); return w.every(k => h.indexOf(k) >= 0); };
const SEARCH = `<input class="form-control tm-q" type="search" autocomplete="off" placeholder="🔍 Search by any part of the name, code or email" style="max-width:420px">`;

// صفحة المديرين (المدير العام فقط): إنشاء حسابات المشرفين وتحديد فريق كل مشرف
export default {
  title: "Managers",
  render(host) {
    if (!isReady("reps")) { host.innerHTML = skeleton(3); return; }
    host.innerHTML = pageHead("Managers", "Every manager signs in with his own account and sees only his team; you stay the top admin", `<button class="btn btn-gold px-3" id="m-add"><i class="bi bi-person-plus ms-1"></i> Add manager</button>`) + `<div class="card-x" id="m-body"><div class="text-secondary small">Loading...</div></div>`;
    $("#m-add", host).onclick = () => addModal(() => this.render(host));
    draw($("#m-body", host), () => this.render(host));
  }
};

async function draw(host, refresh) {
  let sups;
  try { sups = await listSupervisors(); } catch (e) { host.innerHTML = `<div class="alert alert-danger">${esc(errText(e))}</div>`; return; }
  if (!sups.length) { host.innerHTML = `<div class="empty"><i class="bi bi-diagram-3"></i>No managers yet. Add the first one from the button above.</div>`; return; }
  const teamOf = uid => [...state.reps.values()].filter(r => r.managerId === uid);
  host.innerHTML = `<div class="mb-3">${SEARCH}</div><div class="row g-3" id="m-cards">${sups.map(s => { const team = teamOf(s.uid);
    return `<div class="col-md-6 col-xl-4 m-card" data-q="${esc([s.name, s.email, ...team.map(r => r.name + " " + r.code)].join(" "))}"><div class="card-x h-100">
      <div class="d-flex align-items-center gap-2 mb-2"><span class="avatar-fb" style="width:44px;height:44px"><i class="bi bi-person-badge"></i></span>
        <div><b>${esc(s.name || "No name")}</b><br><small class="text-secondary">${esc(s.email || "")}</small></div></div>
      <div class="small mb-3"><i class="bi bi-people ms-1"></i> ${team.length ? team.map(r => esc(r.name)).join(", ") : '<span class="text-secondary">No reps yet</span>'}</div>
      <div class="d-flex gap-2">
        <button class="btn btn-gold btn-sm" data-team="${s.uid}" data-n="${esc(s.name)}"><i class="bi bi-people ms-1"></i> Team</button>
        <button class="btn btn-soft btn-sm" data-ren="${s.uid}" data-n="${esc(s.name)}"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-soft btn-sm text-danger me-auto" data-del="${s.uid}" data-n="${esc(s.name)}"><i class="bi bi-trash"></i></button>
      </div></div></div>`; }).join("")}</div>`;
  host.querySelector(".tm-q").oninput = e => { const q = e.target.value; host.querySelectorAll(".m-card").forEach(c => { c.style.display = hit(c.dataset.q, q) ? "" : "none"; }); };
  host.onclick = async e => {
    const t = e.target.closest("[data-team],[data-ren],[data-del]"); if (!t) return;
    const uid = t.dataset.team || t.dataset.ren || t.dataset.del, name = t.dataset.n || "";
    if (t.dataset.team) teamModal(uid, name, refresh);
    if (t.dataset.ren) {
      modal("Edit manager name", `<label class="form-label">Name</label><input id="rn-name" class="form-control" value="${esc(name)}">`, {
        footer: `<button class="btn btn-gold px-4" id="rn-ok">Save</button>`,
        onMount: (w, api) => { $("#rn-ok", w).onclick = async () => {
          try { await renameSupervisor(uid, $("#rn-name", w).value); api.close(); toast("Name saved", "ok"); refresh(); }
          catch (x) { toast(errText(x), "err"); }
        }; }
      });
    }
    if (t.dataset.del) {
      if (await confirmBox(`Delete supervisor account ${esc(name)}? They will not be able to sign in to the dashboard any more. (A supervisor who still has reps cannot be deleted)`, "Delete", true)) {
        try { await deleteSupervisor(uid); toast("Manager deleted", "ok"); refresh(); }
        catch (x) { toast(errText(x), "err"); }
      }
    }
  };
}

function addModal(refresh) {
  modal("Add new manager", `<div class="row g-3">
    <div class="col-12"><label class="form-label">Full name *</label><input id="sm-name" class="form-control" placeholder="Example: Ahmed Abdullah"></div>
    <div class="col-12"><label class="form-label">Login email *</label><input id="sm-email" type="email" class="form-control" autocomplete="off" placeholder="name@example.com"></div>
    <div class="col-12"><label class="form-label">Password * (at least 6 characters)</label><input id="sm-pass" type="text" class="form-control" autocomplete="off"></div>
    <div class="small text-secondary">The supervisor logs in to the dashboard with this email and password and sees his team only. His name will automatically appear to reps when choosing "with manager" for a double visit.</div>
    <div id="sm-msg"></div></div>`, {
    footer: `<button class="btn btn-gold px-4" id="sm-ok">Create account</button>`,
    onMount: (w, api) => { $("#sm-ok", w).onclick = async () => {
      const b = $("#sm-ok", w); b.disabled = true;
      try {
        await createSupervisor({ name: $("#sm-name", w).value, email: $("#sm-email", w).value, password: $("#sm-pass", w).value });
        api.close(); toast("Manager account created", "ok"); refresh();
      } catch (x) { $("#sm-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(x))}</div>`; b.disabled = false; }
    }; }
  });
}

function teamModal(uid, name, refresh) {
  const reps = [...state.reps.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  modal(`Supervisor team: ${esc(name)}`, `<div class="small text-secondary mb-2">Pick the reps who report to this supervisor. A rep who already belongs to another manager moves here when selected.</div>
    <div class="mb-2">${SEARCH}</div><div style="max-height:320px;overflow:auto" id="tm-list">${reps.map(r => {
      const owner = r.managerId || "", mine = owner === uid;
      return `<label class="d-flex align-items-center gap-2 py-1 tm-row" data-q="${esc([r.name, r.code, r.phone, r.email, r.area].join(" "))}"><input type="checkbox" class="form-check-input tm-cb" value="${r.id}" ${mine ? "checked" : ""}>
        <span>${esc(r.name)} <small class="text-secondary">${esc(r.code)}</small></span>
        ${owner && !mine ? '<small class="badge-soft b-gold">Belongs to another manager</small>' : ""}</label>`; }).join("") || '<div class="empty"><i class="bi bi-people"></i>No reps yet</div>'}</div>
    <div id="tm-msg" class="mt-2"></div>`, {
    footer: `<button class="btn btn-gold px-4" id="tm-ok">Save team</button>`,
    onMount: (w, api) => { w.querySelector(".tm-q").oninput = e => { const q = e.target.value; w.querySelectorAll(".tm-row").forEach(r => { r.style.display = hit(r.dataset.q, q) ? "" : "none"; }); };
      $("#tm-ok", w).onclick = async () => {
      const b = $("#tm-ok", w); b.disabled = true; b.textContent = "Saving...";
      try {
        const ids = [...w.querySelectorAll(".tm-cb:checked")].map(c => c.value);
        await assignTeam(uid, ids);
        api.close(); toast("Team saved", "ok"); refresh();
      } catch (x) { $("#tm-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(x))}</div>`; b.disabled = false; b.textContent = "Save team"; }
    }; }
  });
}
