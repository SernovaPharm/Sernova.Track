// Login accounts — كل حسابات الدخول، مع تفعيل/إيقاف وتصفير PIN وإصلاح أي حساب مش مربوط.
// v2.26: الصفحة بتعرض سجلات الموظفين (employees) كمان، وأي موظف عنده كود ومفيش له حساب
// بيظهر بحالة "No login yet" مع زر تجهيز، وزرار واحد "جهّز كل الحسابات" بيعملهم كلهم مرة واحدة.
import { state, subscribe as stateSub, setRepStatus, resetPin, prepareRepLogin, prepareAllLogins, errText, randomPin, linkLoginIndexUids } from "./dash-data.js";
import { db } from "./shared-firebase-config.js";
import { collection, doc, getDocs, setDoc, serverTimestamp } from "./shared-fb.js";
import { $, $$, toast, confirmBox, modal } from "./dash-ui.js";
import { esc, normCode, repEmail } from "./shared-utils.js";
import { ff, startFF, onFF } from "./shared-ff.js";
import { PIN_LENGTH } from "./shared-constants.js";

const nm = (v) => String(v == null ? "" : v).trim().toLowerCase();
const BLOCKED = new Set(["inactive", "stopped", "suspended", "disabled", "blocked", "paused", "off", "deleted"]);
const isBlocked = (d) => { if (!d) return false; if (d.active === false) return true; const st = nm(d.status); return !!st && BLOCKED.has(st); };
// سجل الموظف المطابق: الأولوية للكود، وبعدين الاسم (حسابات قديمة اسمها = الكود)
const empOf = (r) => {
  const c = normCode(r.code);
  const list = ff.employees || [];
  if (!c) return null;
  return list.find((e) => normCode(e.code) === c && nm(e.name) === nm(r.name))
    || list.find((e) => normCode(e.code) === c)
    || null;
};

export default {
  title: "Login accounts",
  async render(host) {
    if (host.dataset.built === "1" && host.querySelector("#ac-tb")) return;
    host.dataset.built = "1";
    host.innerHTML = `<div class="card-x">
      <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
        <div><h6 class="mb-1">Login accounts</h6><p class="small text-secondary mb-0">Every rep who can sign in to the rep app, taken from the login accounts and from the employee records. An employee with a code and no login yet shows <b>No login yet</b>. Activate or stop an account, or set a new PIN.</p></div>
        <div class="d-flex gap-2 flex-wrap">
          <button class="btn btn-gold btn-sm" id="ac-all" title="Set up all accounts"><i class="bi bi-lightning-charge-fill me-1"></i>Prepare all logins</button>
          <button class="btn btn-soft btn-sm" id="ac-link" title="Security step: link every login code to its own account"><i class="bi bi-shield-lock me-1"></i>Link codes to accounts</button>
          <button class="btn btn-soft btn-sm" id="ac-refresh"><i class="bi bi-arrow-clockwise me-1"></i>Refresh</button>
        </div>
      </div>
      <div id="ac-sum"></div>
      <div id="ac-tb"></div>
    </div>`;

    let profs = [];
    const loadProfs = async () => {
      try { profs = (await getDocs(collection(db, "profiles"))).docs.map((d) => ({ id: d.id, ...d.data() })); }
      catch (e) { profs = []; }
    };
    // الحساب مربوط لو فيه profile بيرجّع لنفس users doc، أو profile بنفس uid الحساب
    const isLinked = (u) => profs.some((p) => p.repId === u.id) || (u.authUid && profs.some((p) => p.id === u.authUid));

    const badge = (r) => isBlocked(r)
      ? '<span class="badge text-bg-danger">Stopped</span>'
      : (nm(r.status) === "active" ? '<span class="badge text-bg-success">Active</span>' : '<span class="badge text-bg-secondary">No status (works)</span>');
    const linkBadge = (r) => isLinked(r)
      ? '<span class="badge text-bg-success">Login OK</span>'
      : '<span class="badge text-bg-warning">Needs fix</span>';

    // صفوف الجدول: حسابات الدخول (users) + سجلات الموظفين اللي ملهاش حساب بنفس الكود
    const rows = () => {
      const users = [...state.reps.values()].sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));
      const out = users.map((u) => ({ kind: "user", id: u.id, code: u.code, name: u.name, area: u.area, user: u, emp: empOf(u) }));
      const taken = new Set(users.map((u) => normCode(u.code)).filter(Boolean));
      (ff.employees || []).forEach((e) => {
        const c = normCode(e.code);
        if (!c || taken.has(c)) return;
        out.push({ kind: "emp", id: "emp:" + e.id, code: String(e.code || "").toUpperCase(), name: e.name, area: e.area, user: null, emp: e });
      });
      return out.sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));
    };

    const draw = () => {
      const box = $("#ac-tb", host);
      if (!box) { if (unsub) unsub(); return; }
      const list = rows();
      if (!list.length) {
        box.innerHTML = '<div class="text-secondary small">No login accounts yet. Add an employee record with a rep code (Field Force → Employees) and it will appear here to prepare its login.</div>';
        return;
      }
      box.innerHTML = `<div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr>
        <th>Code</th><th>Name</th><th>Employee record</th><th>Status</th><th>Login link</th><th class="text-end">Actions</th></tr></thead><tbody>
        ${list.map((r) => r.kind === "user"
          ? `<tr data-id="${esc(r.id)}">
          <td><b>${esc(r.code || "—")}</b></td>
          <td>${esc(r.name || "—")}${r.area ? `<div class="small text-secondary">${esc(r.area)}</div>` : ""}</td>
          <td>${r.emp ? esc(r.emp.name) + " " + esc(r.emp.code || "") : '<span class="text-secondary">Not linked to an employee</span>'}</td>
          <td>${badge(r.user)}</td>
          <td>${linkBadge(r.user)}</td>
          <td class="text-end">
            <button class="btn btn-sm ${isBlocked(r.user) ? "btn-gold" : "btn-soft"}" data-act="${isBlocked(r.user) ? "on" : "off"}">${isBlocked(r.user) ? "Activate" : "Stop"}</button>
            <button class="btn btn-sm btn-soft" data-pin="1">Reset PIN</button>
          </td></tr>`
          : `<tr data-emp="${esc(r.emp ? r.emp.id : "")}">
          <td><b>${esc(r.code || "—")}</b></td>
          <td>${esc(r.name || "—")}${r.area ? `<div class="small text-secondary">${esc(r.area)}</div>` : ""}</td>
          <td>${esc(r.name || "")} ${esc(r.code || "")}</td>
          <td><span class="badge text-bg-warning">No login yet</span></td>
          <td><span class="text-secondary">—</span></td>
          <td class="text-end"><button class="btn btn-sm btn-gold" data-prep="1">Prepare login</button></td></tr>`).join("")}
      </tbody></table></div>
      <p class="small text-secondary mt-2 mb-0">The rep signs in with the code and PIN; the app links everything by itself on first sign-in. "Needs fix" here just means the link was not created yet (it is created automatically at the next rep sign-in).</p>`;

      $$("[data-act]", box).forEach((b) => b.onclick = async () => {
        const tr = b.closest("tr"), id = tr.dataset.id, r = state.reps.get(id);
        const on = b.dataset.act === "on";
        if (!on && !(await confirmBox(`Stop ${r.code || r.name}? The rep will not be able to sign in until you activate it again.`, "Stop account", true))) return;
        b.disabled = true;
        try { await setRepStatus(id, on ? "active" : "suspended"); toast(on ? "Account activated" : "Account stopped", "ok"); draw(); }
        catch (e) { toast(errText(e), "err"); b.disabled = false; }
      });

      // Reset PIN للحسابات اللي عندها users doc، وتجهيز كامل للموظف اللي لسه ملهوش حساب
      $$("[data-pin]", box).forEach((b) => b.onclick = () => {
        const tr = b.closest("tr"), r = state.reps.get(tr.dataset.id);
        pinModal(r, `New PIN for <b>${esc(r.name || "")} ${esc(r.code || "")}</b>. The old PIN stops working.`, async (pin) => {
          await resetPin(r, pin);
          await loadProfs();
          draw();
          toast(`New PIN for ${r.code || r.name}: ${pin}`, "ok");
        });
      });

      $$("[data-prep]", box).forEach((b) => b.onclick = () => {
        const tr = b.closest("tr");
        const row = rows().find((x) => x.kind === "emp" && x.emp && x.emp.id === tr.dataset.emp);
        if (!row) return;
        pinModal(row, `Prepare the login for <b>${esc(row.name || "")} ${esc(row.code || "")}</b>. A login account is created and linked to this employee record.`, async (pin) => {
          const r = await prepareRepLogin({ code: row.code, name: row.name, area: row.area, employeeId: row.emp.id, pin });
          await loadProfs();
          draw();
          toast(`Login prepared for ${row.code}: ${r.email} — PIN ${pin}`, "ok");
        });
      });
    };

    const pinModal = (r, intro, run) => {
      modal("PIN", `<p class="small mb-2">${intro}</p>
        <label class="form-label">PIN (${PIN_LENGTH} digits)</label><input id="ac-pin" class="form-control" inputmode="numeric" autocomplete="off" maxlength="${PIN_LENGTH}" value="${randomPin()}">
        <div id="ac-pin-msg" class="mt-2"></div>`,
        {
          footer: `<button class="btn btn-soft px-3" data-bs-dismiss="modal">Cancel</button><button class="btn btn-gold px-4" id="ac-pin-ok">Save</button>`,
          onMount: (w, api) => {
            const ok = $("#ac-pin-ok", w);
            ok.onclick = async () => {
              const pin = String($("#ac-pin", w).value || "").replace(/\D/g, "");
              if (pin.length !== PIN_LENGTH) { $("#ac-pin-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">The PIN must be exactly ${PIN_LENGTH} digits.</div>`; return; }
              ok.disabled = true;
              try { await run(pin); api.close(); }
              catch (e) { $("#ac-pin-msg", w).innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(errText(e))}</div>`; ok.disabled = false; }
            };
          }
        });
    };

    // v2.26: تجهيز كل الحسابات مرة واحدة — زر واحد + تأكيد + ملخّص (اتعمل / اتخطّى / فشل)
    const prepareAll = async () => {
      const sum = $("#ac-sum", host), btn = $("#ac-all", host);
      const todo = rows().filter((r) => r.kind === "emp" || (r.user && !isLinked(r.user)));
      if (!todo.length) { toast("Every employee with a code already has a working login.", "inf"); return; }
      const ok = await confirmBox(
        `Prepare ${todo.length} login(s) now?<br><span class="small">Each employee with a code and no working login gets a login account, a rep profile and a login record, each with its own random PIN (shown once when it finishes). Accounts that already work are skipped. One failure does not stop the rest.</span>`,
        "Prepare now", false);
      if (!ok) return;
      btn.disabled = true;
      sum.innerHTML = `<div class="alert alert-info py-2 small mb-2" id="ac-prog">Starting…</div>`;
      try {
        const res = await prepareAllLogins({
          onProgress: (p) => {
            const el = $("#ac-prog", host);
            if (el) el.innerHTML = `Preparing… ${p.index} / ${p.total}${p.code ? " — <b>" + esc(p.code) + "</b>" : ""} · done ${p.prepared.length} · skipped ${p.skipped.length} · failed ${p.failed.length}`;
          }
        });
        const failRows = res.failed.length
          ? `<div class="mt-2 small"><b>Failed (${res.failed.length}):</b><table class="table table-sm mb-0"><thead><tr><th>Code</th><th>Name</th><th>Reason</th></tr></thead><tbody>
              ${res.failed.map((f) => `<tr><td><b>${esc(String(f.code || "").toUpperCase())}</b></td><td>${esc(f.name || "—")}</td><td class="text-danger">${esc(f.reason)}</td></tr>`).join("")}
            </tbody></table></div>`
          : "";
        sum.innerHTML = `<div class="alert ${res.failed.length ? "alert-warning" : "alert-success"} py-2 mb-2">
          <b>Done.</b> Prepared ${res.prepared.length} · Skipped ${res.skipped.length} · Failed ${res.failed.length}
          <div class="small mt-1">${res.prepared.length ? `Each new account has its own PIN. Hand each one to its rep — it is shown here only once.` : ""}</div>
          ${res.prepared.length ? `<div class="table-responsive mt-2"><table class="table table-sm mb-0"><thead><tr><th>Code</th><th>Name</th><th>PIN</th></tr></thead><tbody>
            ${res.prepared.map((p) => `<tr><td><b>${esc(String(p.code || "").toUpperCase())}</b></td><td>${esc(p.name || "—")}</td><td><b>${esc(String(p.pin || ""))}</b></td></tr>`).join("")}
          </tbody></table></div>` : ""}
          ${failRows}</div>`;
        await loadProfs();
        draw();
        toast(`Prepared ${res.prepared.length} · skipped ${res.skipped.length} · failed ${res.failed.length}`, res.failed.length ? "err" : "ok", 6000);
      } catch (e) {
        sum.innerHTML = `<div class="alert alert-danger py-2 mb-2">Prepare stopped: ${esc(errText(e))}</div>`;
      } finally { btn.disabled = false; }
    };

    // v2.70 (أمني): ربط أكواد الدخول بالحسابات — لازم يتشغّل قبل نشر القواعد الجديدة.
    const linkCodes = async () => {
      const sum = $("#ac-sum", host), btn = $("#ac-link", host);
      const ok = await confirmBox(
        `Link every login code to its own account now?<br><span class="small">This writes the account id inside each code record. Run it once, <b>before</b> the new security rules are published. Nothing is deleted and no PIN changes.</span>`,
        "Link now", false);
      if (!ok) return;
      btn.disabled = true;
      sum.innerHTML = `<div class="alert alert-info py-2 small mb-2" id="ac-prog">Linking…</div>`;
      try {
        const res = await linkLoginIndexUids((step) => { const el = $("#ac-prog", host); if (el) el.textContent = "Linking… " + step; });
        sum.innerHTML = `<div class="alert ${res.errors ? "alert-warning" : "alert-success"} py-2 mb-2">
          <b>Done.</b> Linked ${res.linked} · Created ${res.created} · Skipped ${res.skipped} · Failed ${res.errors}
          <div class="small mt-1">Every code now points at its own account. Publish the new rules after this step.</div></div>`;
        toast(`Codes linked: ${res.linked + res.created}`, res.errors ? "err" : "ok", 5000);
      } catch (e) {
        sum.innerHTML = `<div class="alert alert-danger py-2 mb-2">Linking stopped: ${esc(errText(e))}</div>`;
      } finally { btn.disabled = false; }
    };

    // v2.23: خريطة الكود → سجل المندوب (loginIndex) عشان المندوب يقدر يتربط بسجله القديم من شاشة الدخول.
    // بتتكتب مرة واحدة للحسابات القديمة اللي سجلها مش متخزن بنفس uid الحساب. مفيش أي لمس للـPIN ولا للحسابات.
    const syncIndex = async () => {
      try {
        const idx = new Set((await getDocs(collection(db, "loginIndex"))).docs.map((d) => d.id));
        for (const r of [...state.reps.values()]) {
          const code = normCode(r.code || "");
          if (!code || idx.has(code)) continue;
          if (r.authUid && r.authUid === r.id) continue;   // حسابه متخزن بنفس uid → مش محتاج خريطة
          await setDoc(doc(db, "loginIndex", code), { email: repEmail(code), repId: r.id, uid: String(r.authUid || r.id || ""), legacy: true, createdAt: serverTimestamp() }, { merge: true });
        }
      } catch (e) { /* مش مشكلة لو القواعد رفضت: الدخول هيشتغل للحسابات العادية */ }
    };

    const unsub = stateSub(draw);
    onFF(draw);
    startFF();
    await loadProfs();
    draw();
    syncIndex();
    $("#ac-refresh", host).onclick = async () => { await loadProfs(); draw(); toast("Refreshed", "ok"); };
    $("#ac-link", host).onclick = linkCodes;
    $("#ac-all", host).onclick = prepareAll;
  }
};
