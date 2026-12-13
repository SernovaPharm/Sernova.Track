import { currentManagerProfiles } from "./shared-manager-roster.js";
// ===== Field Force: Employees / Managers (سجلات بيانات فقط) =====
import { errText, createRep, createSupervisor, authErrText, state } from "./dash-data.js";
import { $, modal, toast, confirmBox, pageHead, skeleton, blockedMsg } from "./dash-ui.js";
import { bulkBar, bulkCell, wireBulk } from "./shared-bulk.js";
import { esc, normCode } from "./shared-utils.js";
import {
  ff, onFF, startFF, ffReady, ffError, TITLES, nextCode, saveEmployee, deleteEmployee, managerUsers,
  comboHtml, dateHtml, wireFF, val
} from "./shared-ff.js";
import { openTeamForm } from "./dash-page-ffteams.js";

const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
// v2.70 (أمني): مفيش باسورد افتراضي. كل حساب جديد بياخد باسورد/PIN عشوائي يظهر للمدير مرة واحدة.
const genPin = () => String(Math.floor(10000000 + Math.random() * 90000000));
const genPw = (n = 10) => { const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; let o = ""; const a = new Uint32Array(n); try { globalThis.crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 1e9); } for (let i = 0; i < n; i++) o += c[a[i] % c.length]; return o; };
const PIN_LEN = 8;                       // طول كود المندوب
// بيانات الدخول اللي المدير بيسلّمها للموظف/المدير بعد الإضافة
function credsBox(name, code, isMgr, pw, retry) {
  credsRetry = retry || null;
  modal("Login ready", `<div class="alert alert-success py-2 mb-3"><b>${esc(name)}</b></div>
    <div class="row g-2"><div class="col-6"><label class="form-label">Code</label><input class="form-control" readonly value="${esc(code)}"></div>
    <div class="col-6"><label class="form-label">Password</label><div class="d-flex gap-2"><input class="form-control" readonly id="pt-creds-pw" value=""><button type="button" class="btn btn-soft" id="pt-creds-show">Show</button></div></div></div>
    <div class="small text-secondary mt-3">Hand these to ${esc(name)}. ${isMgr ? "They sign in to the dashboard with this code and password" : "They sign in to the rep app with this code and password"}, and change the password after the first sign-in.</div>
    <div id="pt-creds-status" class="small mt-2" style="color:#E8D5A3">Creating the login…</div>`,
    { footer: `<button class="btn btn-gold px-4" data-bs-dismiss="modal">Done</button>` });
  // الباسورد مش بيتكتب في الخانة: بيظهر بس لما المدير يدوس Show
  const showBtn = document.getElementById("pt-creds-show");
  if (showBtn) showBtn.onclick = () => {
    const i = document.getElementById("pt-creds-pw");
    if (i) i.value = pw || "";
    showBtn.remove();
  };
}
// تحديث سطر الحالة في نافذة بيانات الدخول بعد ما السيرفر يرد (من غير ما النافذة تستنى)
let credsRetry = null;
function credsStatus(ok, err) {
  const el = document.getElementById("pt-creds-status");
  if (!el) return;
  if (ok) { el.style.color = "#7ee0a2"; el.textContent = "Login created."; return; }
  el.style.color = "#ff8f8f";
  el.textContent = "Login was NOT created: " + (err || "unknown error");
  if (credsRetry && !document.getElementById("pt-creds-retry")) {
    const b = document.createElement("button");
    b.id = "pt-creds-retry"; b.type = "button"; b.className = "btn btn-soft btn-sm mt-2";
    b.textContent = "Retry creating the login";
    b.onclick = async () => {
      b.disabled = true; b.textContent = "Trying again…";
      try { await credsRetry(); credsStatus(true); b.remove(); }
      catch (e) { credsStatus(false, authErrText(e)); b.disabled = false; b.textContent = "Retry creating the login"; }
    };
    el.after(b);
  }
}

export function ffPeoplePage(kind) {
  const isMgr = kind === "managers";
  const label = isMgr ? "Managers" : "Employees";
  const one = isMgr ? "manager" : "employee";
  const titles = TITLES[kind];

  return {
    title: label,
    render(host) {
      startFF();
      const draw = () => {
        if (!ffReady(kind)) { host.innerHTML = pageHead(label, "") + skeleton(3); return; }
        const err = ffError(kind);
        const rows = ff[kind] || [];
        const teams = ff.teams.map((t) => t.name).filter(Boolean);
        const mgrs = currentManagerProfiles(ff.managers.map(m => ({ ...m, uid: m.id, role: "manager" }))).map(m => m.name);
        host.innerHTML = pageHead(
          label,
          isMgr ? "These Field Force records do not change login accounts or the rep directory. Use Manager accounts to make those changes." : "",
          `<button class="btn btn-gold px-3" id="ff-add"><i class="bi bi-plus-lg ms-1"></i> Add ${one}</button>${isMgr ? ' <a class="btn btn-soft" href="#/managers">Manager accounts</a>' : ""}`
        ) + (err ? `<div class="alert alert-danger">${esc(errText(err))}</div>` : "")
          + `<div class="card-x">
              <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
                <input class="form-control ff-q" type="search" placeholder="Search any part of a name, code, team or area" style="max-width:420px">
                <span class="text-secondary small ms-auto">${rows.length} record${rows.length === 1 ? "" : "s"}</span>
              </div>
              ${bulkBar()}
              <div class="table-responsive"><table class="table align-middle ff-tbl mb-0"><thead><tr>
                <th class="bulk-td"></th><th>Full name</th><th>Code</th><th>Job title</th><th>Team</th>${isMgr ? "" : "<th>Manager</th>"}<th>Area</th><th>Hiring date</th><th></th>
              </tr></thead><tbody>${rows.length ? rows.map((r) => `<tr data-q="${esc([r.name, r.code, r.title, r.team, r.manager, r.area, r.hiredAt].join(" "))}">
                ${bulkCell(esc(r.id))}
                <td><b>${esc(r.name)}</b></td>
                <td><span class="ff-code">${esc(r.code)}</span></td>
                <td><span class="ff-tag">${esc(r.title)}</span></td>
                <td>${esc(r.team || "—")}</td>${isMgr ? "" : `
                <td>${esc(r.manager || "—")}</td>`}
                <td>${esc(r.area || "—")}</td>
                <td>${esc(r.hiredAt || "—")}</td>
                <td class="text-nowrap text-end"><button class="btn btn-soft btn-sm" data-edit="${esc(r.id)}" title="Edit"><i class="bi bi-pencil"></i></button>
                  <button class="btn btn-soft btn-sm text-danger" data-del="${esc(r.id)}" title="Delete"><i class="bi bi-trash"></i></button></td>
              </tr>`).join("") : `<tr><td colspan="9"><div class="empty"><i class="bi bi-people"></i>No ${one} records yet.</div></td></tr>`}</tbody></table></div>
            </div>`;

        const q = host.querySelector(".ff-q");
        if (q) q.oninput = () => {
          const v = norm(q.value);
          host.querySelectorAll("tbody tr[data-q]").forEach((tr) => { tr.style.display = norm(tr.getAttribute("data-q")).indexOf(v) >= 0 ? "" : "none"; });
        };
        const add = host.querySelector("#ff-add");
        if (add) add.onclick = () => form(null, teams, mgrs, draw);
        host.querySelectorAll("[data-edit]").forEach((b) => { b.onclick = () => form(rows.find((r) => r.id === b.getAttribute("data-edit")), teams, mgrs, draw); });
        wireBulk(host, async (ids) => {
          if (!(await confirmBox(`Delete ${ids.length} selected record${ids.length === 1 ? "" : "s"}?<br><span class="small">Records still referenced by others are skipped.</span>`, "Delete", true))) { draw(); return; }
          let done = 0, skipped = 0;
          for (const id of ids) { try { await deleteEmployee(kind, id); done += 1; } catch (e) { skipped += 1; } }
          toast(`Deleted ${done}${skipped ? `, skipped ${skipped}` : ""}`, skipped ? "inf" : "ok");
          draw();
        });
        host.querySelectorAll("[data-del]").forEach((b) => {
          b.onclick = async () => {
            const r = rows.find((x) => x.id === b.getAttribute("data-del"));
            if (!r) return;
            if (kind === "managers") {
              if (!ffReady("employees")) return blockedMsg("Cannot check references", "Employee records are still loading. Try again in a moment.");
              const used = managerUsers(r.name);
              if (used.length) return blockedMsg("Cannot delete manager", `<b>${esc(r.name)}</b> is named by ${used.length} employee record${used.length === 1 ? "" : "s"}. Update them first.`);
            }
            if (!(await confirmBox(`Delete ${one} <b>${esc(r.name)}</b> (${esc(r.code)})?<br><span class="small">${isMgr ? "This removes only the Field Force record; the login and rep directory do not change." : "This removes the record only."}</span>`, "Delete", true))) return;
            try { await deleteEmployee(kind, r.id); toast("Deleted", "ok"); } catch (e) { const m = e.message || errText(e); if (/^Cannot|still loading/.test(m)) blockedMsg("Cannot delete", esc(m)); else toast(m, "err"); }
          };
        });
      };
      draw();
      const off = onFF(draw);
      this._off = off;
    },
    destroy() { if (this._off) this._off(); }
  };

  function form(row, teams, mgrs, refresh) {
    const isEdit = !!row;
    let code = row ? row.code : nextCode(kind);
    // كود الموظف لازم مايتعارضش مع كود مندوب موجود بالفعل (حساب دخول قديم بنفس الكود)
    if (!row && kind === "employees") {
      const used = new Set([...state.reps.values()].map((r) => normCode(r.code)));
      let n = Number(String(code).replace(/^R-/, "")) || 1;
      while (used.has(normCode("R-" + String(n).padStart(4, "0")))) n += 1;
      code = "R-" + String(n).padStart(4, "0");
    }
    const body = `<div class="ff-gap"></div>
      <div class="row g-3">
        <div class="col-12 col-md-6"><label class="form-label">Full name</label><input class="form-control" id="ff-name" placeholder="e.g. Ahmed Abdallah" value="${esc(row ? row.name : "")}"></div>
        <div class="col-12 col-md-6"><label class="form-label">Code (auto)</label><input class="form-control" id="ff-code" readonly value="${esc(code)}"></div>
        <div class="col-12"><label class="form-label">Job title</label>${comboHtml(titles, "Search job title", "")}</div>
      </div>
      <div class="ff-gap"></div>
      <div class="row g-3">
        <div class="col-12 col-md-6"><label class="form-label">Team</label>${comboHtml(teams, "Search team", "", { text: "No teams yet", btn: "Add team", act: "team" })}</div>
        ${isMgr ? "" : `<div class="col-12 col-md-6"><label class="form-label">Manager</label>${comboHtml(mgrs, "Search manager", "", { text: "No managers yet", btn: "Add manager", act: "manager" })}</div>`}
        <div class="col-12 col-md-6"><label class="form-label">Area</label><input class="form-control" id="ff-area" placeholder="e.g. Dahar" value="${esc(row ? row.area : "")}"></div>
        <div class="col-12 col-md-6"><label class="form-label">Hiring date</label>${dateHtml()}</div>
      </div>
`;

    modal(`${isEdit ? "Edit" : "Add"} ${one}`, body, {
      size: "modal-lg",
      footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="ff-save">Save</button>`,
      onMount: (w, api) => {
        // ليستة الفرق والمدراء بتتحدّث لايف، ولو فاضية بيظهر زرار يفتح فورم الإضافة
        const combosLive = w.querySelectorAll(".ff-combo");
        const teamBox = combosLive[1];
        const mgrBox = isMgr ? null : combosLive[2];
        const refreshLists = () => {
          if (teamBox && teamBox._ffSetItems) { teamBox._ffSetItems((ff.teams || []).map((t) => t.name)); teamBox._ffRepaint(); }
          if (mgrBox && mgrBox._ffSetItems) { mgrBox._ffSetItems(currentManagerProfiles(ff.managers.map(m => ({ ...m, uid: m.id, role: "manager" }))).map(m => m.name)); mgrBox._ffRepaint(); }
        };
        w.addEventListener("ff:empty-action", (ev) => {
          if (ev.detail === "team") openTeamForm(refreshLists);
          else if (ev.detail === "manager") { location.hash = "#/managers"; }
        });
        const offLists = onFF(refreshLists);
        w.addEventListener("hidden.bs.modal", offLists);
        if (row) {
          const combos = w.querySelectorAll(".ff-combo");
          const setC = (el, v) => { if (!el) return; el.querySelector(".ff-in").value = v || ""; el.dataset.value = v || ""; };
          setC(combos[0], row.title);
          setC(combos[1], row.team);
          if (!isMgr) setC(combos[2], row.manager);
          const d = w.querySelector(".ff-din"); if (d) { d.value = row.hiredAt || ""; w.querySelector(".ff-date").dataset.value = row.hiredAt || ""; }
        }
        wireFF(w);
        $("#ff-save", w).onclick = async () => {
          const b = $("#ff-save", w); b.disabled = true;
          const combos = w.querySelectorAll(".ff-combo");
          const f = {
            name: val(w, "#ff-name"), code: val(w, "#ff-code"),
            title: combos[0] ? (combos[0].dataset.value || combos[0].querySelector(".ff-in").value) : "",
            team: combos[1] ? (combos[1].dataset.value || combos[1].querySelector(".ff-in").value) : "",
            manager: (!isMgr && combos[2]) ? (combos[2].dataset.value || combos[2].querySelector(".ff-in").value) : "",
            area: val(w, "#ff-area"), hiredAt: w.querySelector(".ff-date").dataset.value || val(w, ".ff-din")
          };
          // فحص محلي سريع قبل ما نقفل النافذة (من غير شبكة)
          if (!f.name) { toast("Full name is required", "err"); b.disabled = false; return; }
          if (!f.title) { toast("Job title is required", "err"); b.disabled = false; return; }
          if (!f.hiredAt) { toast("Hiring date is required", "err"); b.disabled = false; return; }
          // باسورد عشوائي لكل حساب جديد، بيظهر للمدير مرة واحدة في نافذة بيانات الدخول
          if (!isEdit) f.pw = isMgr ? genPw() : genPin();
          // النافذة والرسالة والكود بيظهروا فورًا، والكتابة على السيرفر بتحصل بعدها
          api.close();
          // في الإضافة النافذة اللي بتظهر هي نفسها التأكيد، فمفيش توست فوقها
          const makeLogin = () => isMgr
            ? createSupervisor({ name: f.name, email: String(f.code || "").toLowerCase() + "@pharmatrack.local", password: f.pw || genPw() })
            : createRep({ name: f.name, code: f.code, pin: f.pw || genPin(), area: f.area, phone: "" });
          if (isEdit) toast("Saved", "ok"); else credsBox(f.name, f.code, isMgr, f.pw, makeLogin);
          refresh();
          saveEmployee(kind, f, row ? row.id : null)
            .then(() => {
              if (isEdit) return null;
              // كل سجل جديد بياخد حساب دخول بكلمة سر افتراضية، وصاحبه يغيّرها بعد كده
              return makeLogin().then(() => credsStatus(true)).catch((e) => credsStatus(false, authErrText(e)));
            })
            .catch((e) => toast(errText(e) || e.message, "err", 8000));
        };
      }
    });
  }
}

export default ffPeoplePage("employees");
