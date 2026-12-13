// Reset data — مسح كل الداتا القديمة بضغطة واحدة من الأدمن، بعد عرض الأرقام وتأكيد صريح.
// يستثني: سجلات الموظفين (employees)، حساب الأدمن اللي داخل بيه، وأي حساب مطابق لسجل موظف بالكود والاسم.
import { state } from "./dash-data.js";
import { db } from "./shared-firebase-config.js";
import { collection, doc, getDocs, writeBatch } from "./shared-fb.js";
import { $, toast, modal } from "./dash-ui.js";
import { esc, normCode } from "./shared-utils.js";
import { ff } from "./shared-ff.js";

const CHUNK = 400;
const nOf = async (c) => (await getDocs(collection(db, c))).size;
const nm = (v) => String(v == null ? "" : v).trim().toLowerCase();

// الحساب اللي يفضل: الأدمن الحالي، أو حساب مطابق لسجل موظف (نفس الكود ونفس الاسم)
function keepAccount(u, adminUid, adminEmail, emps) {
  if (!u) return false;
  if (u.id === adminUid || (u.authUid && u.authUid === adminUid)) return true;
  if (adminEmail && nm(u.email) === nm(adminEmail)) return true;
  return emps.some((e) => normCode(e.code) && normCode(e.code) === normCode(u.code) && nm(e.name) === nm(u.name));
}

async function scan() {
  const adminUid = state.uid || "";
  const adminEmail = (state.me && state.me.email) || "";
  const emps = ff.employees || [];
  const cols = { doctors: [], visits: [], plans: [], notifs: [], outbox: [], logs: [], users: [], profiles: [], perms: [] };
  for (const c of Object.keys(cols)) cols[c] = (await getDocs(collection(db, c))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const keepUsers = cols.users.filter((u) => keepAccount(u, adminUid, adminEmail, emps));
  const delUsers = cols.users.filter((u) => !keepAccount(u, adminUid, adminEmail, emps));
  const delIds = new Set();
  delUsers.forEach((u) => { delIds.add(u.id); if (u.authUid) delIds.add(u.authUid); });
  const delProfiles = cols.profiles.filter((p) => delIds.has(p.id) || delIds.has(p.repId) || delIds.has(p.uid));
  const delPerms = cols.perms.filter((p) => delIds.has(p.id) || delIds.has(p.uid));
  return {
    adminEmail, emps, keepUsers, delUsers,
    del: {
      doctors: cols.doctors.map((x) => x.id), visits: cols.visits.map((x) => x.id), plans: cols.plans.map((x) => x.id),
      notifs: cols.notifs.map((x) => x.id), outbox: cols.outbox.map((x) => x.id), logs: cols.logs.map((x) => x.id),
      users: delUsers.map((x) => x.id), profiles: delProfiles.map((x) => x.id), perms: delPerms.map((x) => x.id)
    }
  };
}

async function wipe(plan, onStep) {
  const refs = [];
  for (const [c, ids] of Object.entries(plan.del)) ids.forEach((id) => refs.push([c, id]));
  let done = 0, batches = 0;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const b = writeBatch(db);
    refs.slice(i, i + CHUNK).forEach(([c, id]) => b.delete(doc(db, c, id)));
    await b.commit();
    done += Math.min(CHUNK, refs.length - i);
    batches += 1;
    onStep(`Deleted ${done} of ${refs.length} (batch ${batches})`);
  }
  return { done, batches };
}

export default {
  title: "Reset data",
  async render(host) {
    host.innerHTML = `<div class="card-x">
      <h6 class="mb-2">Reset data (start clean)</h6>
      <p class="small text-secondary mb-2">Deletes every doctor, visit, weekly plan, notification and old login account. Keeps the employee records, the admin account you are signed in with, and any account that matches an employee by the same code and name. Nothing is deleted until you press the delete button and type DELETE.</p>
      <div class="d-flex gap-2 align-items-center flex-wrap">
        <button class="btn btn-soft" id="rs-scan"><i class="bi bi-list-check me-1"></i>Show counts</button>
        <span class="small text-secondary" id="rs-note">Nothing has been read yet.</span>
      </div>
      <div id="rs-out" class="mt-3"></div>
    </div>`;
    let plan = null;
    let lastRun = null;

    const rowsHtml = (p) => {
      const d = p.del;
      const line = (l, v, cls = "") => `<tr><td>${l}</td><td class="text-end ${cls}">${v}</td></tr>`;
      return `<table class="table table-sm mb-2"><tbody>
        ${line("Doctors to delete", d.doctors.length)}
        ${line("Visits to delete", d.visits.length)}
        ${line("Weekly plans to delete", d.plans.length)}
        ${line("Notifications to delete", d.notifs.length)}
        ${line("Pending outbox items", d.outbox.length)}
        ${line("Log entries", d.logs.length)}
        ${line("Login accounts to delete", d.users.length + d.profiles.length + d.perms.length)}
        ${line("Login accounts kept", p.keepUsers.length + " (" + (p.keepUsers.map((u) => esc(u.name || u.email || u.id)).join(", ") || "—") + ")", "text-success")}
        ${line("Employee records kept", (p.emps.length || 0) + " (" + (p.emps.map((e) => esc(e.name + " " + (e.code || ""))).join(", ") || "—") + ")", "text-success")}
        ${line("Admin account kept", esc(p.adminEmail || "—"), "text-success")}
      </tbody></table>`;
    };

    const draw = () => {
      const total = Object.values(plan.del).reduce((a, b) => a + b.length, 0);
      const doneMsg = lastRun
        ? `<div class="alert alert-success py-2 small mb-2">Deleted ${lastRun.done} document(s) in ${lastRun.batches} batch(es) of up to ${CHUNK} each.</div>`
        : "";
      $("#rs-out", host).innerHTML = `${doneMsg}${rowsHtml(plan)}
        <div class="alert alert-warning py-2 small mb-2">This cannot be undone. ${total} document(s) will be deleted from Firebase.</div>
        <button class="btn btn-danger" id="rs-go" ${total ? "" : "disabled"}><i class="bi bi-trash3 me-1"></i>${total ? "Delete everything" : "Nothing to delete"}</button>
        <div class="small text-secondary mt-2" id="rs-prog"></div>`;
      const go = $("#rs-go", host);
      if (go) go.onclick = () => confirmRun(total);
    };

    const confirmRun = (total) => {
      modal("Delete all data?",
        `<p class="mb-2">This deletes <b>${total}</b> document(s) from Firebase and cannot be undone.</p>
         <label class="form-label">Type DELETE to confirm</label><input id="rs-word" class="form-control" autocomplete="off" placeholder="DELETE"><div id="rs-msg" class="mt-2"></div>`,
        {
          footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-danger px-4" id="rs-ok" disabled>Delete now</button>`,
          onMount: (w, api) => {
            const inp = $("#rs-word", w), ok = $("#rs-ok", w);
            inp.oninput = () => { ok.disabled = inp.value.trim().toUpperCase() !== "DELETE"; };
            ok.onclick = async () => {
              ok.disabled = true;
              const prog = $("#rs-prog", host);
              try {
                const res = await wipe(plan, (t) => { if (prog) prog.textContent = t; });
                api.close();
                lastRun = res;
                toast(`Deleted ${res.done} document(s) in ${res.batches} batch(es)`, "ok");
                await scanThen(true);
              } catch (e) {
                const m = (e && e.message) || String(e);
                $("#rs-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">Delete failed: ${esc(m)}</div>`;
                ok.disabled = false;
                if (prog) prog.textContent = "Stopped: " + m;
              }
            };
          }
        });
    };

    const scanThen = async (after) => {
      const note = $("#rs-note", host);
      note.textContent = "Reading Firebase...";
      try {
        plan = await scan();
        const total = Object.values(plan.del).reduce((a, b) => a + b.length, 0);
        note.textContent = after
          ? `Re-checked after reset: ${total} document(s) left to delete.`
          : `Read at ${new Date().toLocaleTimeString()}. Nothing deleted yet.`;
        draw();
      } catch (e) {
        note.textContent = "Could not read Firebase: " + ((e && e.message) || e);
      }
    };

    $("#rs-scan", host).onclick = async () => { const b = $("#rs-scan", host); b.disabled = true; await scanThen(false); b.disabled = false; };
    await scanThen(false);
  }
};
