// شاشة الصلاحيات (المدير العام فقط): مصفوفة صلاحيات لكل مستخدم — تابات، صفحات، تقارير، أزرار، ومناطق.
// تُحفظ في Firestore في مجموعة perms/{uid}، وتوصل للمستخدم لحظيًا بدون إعادة تسجيل دخول.
import { state, listPerms, savePerms, clearPerms, listSupervisors } from "./dash-data.js";
import { $, toast, skeleton } from "./dash-ui.js";
import { esc, S } from "./shared-utils.js";
import { GROUPS, can, areaList, restrictedCount, rangeOf, rangeState } from "./shared-perms.js";

const st = { uid: "", users: [], all: new Map(), ready: false, areas: [], q: "" };

// توحيد النص للبحث: عربي/إنجليزي، تجاهل التشكيل والهمزات والتاء المربوطة والياء
const norm = (t) => String(t || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
const matches = (u, q) => { const n = norm(q); if (!n) return true; return n.split(" ").every((w) => u.q.indexOf(w) >= 0); };

function css() {
  if (document.getElementById("pm-css")) return;
  const s = document.createElement("style"); s.id = "pm-css";
  s.textContent = `.pm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
.pm-row{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--soft,rgba(255,255,255,.04));border:1px solid var(--line,rgba(255,255,255,.08));border-radius:12px;padding:10px 12px;cursor:pointer;margin:0}
.pm-row span{font-size:.92rem}
.pm-row input{width:20px;height:20px;cursor:pointer;flex:none}
.pm-row.off{opacity:.55}
.pm-sec{margin-top:14px}
.pm-sec h6{display:flex;align-items:center;gap:8px;margin:0 0 10px}
.pm-sec h6 .badge-soft{font-weight:700}
.pm-areas{display:flex;flex-wrap:wrap;gap:8px}
.pm-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line,rgba(255,255,255,.12));border-radius:999px;padding:7px 12px;cursor:pointer;font-size:.9rem;margin:0}
.pm-chip input{width:16px;height:16px}
.pm-top{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
.pm-top>div{flex:1;min-width:220px}
.pm-rng{display:flex;gap:6px;align-items:center;flex-wrap:wrap;width:100%;font-size:.78rem;color:var(--muted,#9aa7bd)}
.pm-rng input[type=date]{flex:1;min-width:120px;padding:3px 6px;font-size:.8rem;height:30px}
.pm-row{flex-wrap:wrap}
.pm-row .pm-h{display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px}
.pm-tag{font-size:.7rem;border-radius:999px;padding:1px 8px;margin-inline-start:6px}
.pm-tag.act{background:rgba(201,162,75,.18);color:var(--gold,#C9A24B)}.pm-tag.exp{background:rgba(220,80,80,.18);color:#e07a7a}.pm-tag.bef{background:rgba(120,150,220,.18);color:#8fb0ee}
.pm-cb{position:relative}
.pm-btn{text-align:start;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pm-panel{position:absolute;z-index:50;inset-inline:0;top:100%;margin-top:4px;background:var(--card,#101c33);border:1px solid var(--gold,#C9A24B);border-radius:12px;padding:10px;box-shadow:0 12px 32px rgba(0,0,0,.45)}
.pm-panel[hidden]{display:none}
.pm-cnt{font-size:.78rem;color:var(--muted,#9aa7bd);min-height:16px;margin:4px 2px}
.pm-list{max-height:260px;overflow:auto}
.pm-item{padding:8px 10px;border-radius:8px;cursor:pointer;display:flex;flex-direction:column}
.pm-item small{color:var(--muted,#9aa7bd)}
.pm-item:hover,.pm-item.cur{background:rgba(201,162,75,.16)}
.pm-note{font-size:.85rem;color:var(--muted,#9aa7bd);margin-top:8px}`;
  document.head.appendChild(s);
}

async function load() {
  const [sups, all] = await Promise.all([listSupervisors().catch(() => []), listPerms().catch(() => new Map())]);
  st.all = all;
  // معرّف حساب الدخول للمندوب = authUid (وهو نفس معرّف مستند users في النسخة الحقيقية)
  const reps = [...state.reps.values()].map((r) => ({ uid: r.id, alt: r.authUid && r.authUid !== r.id ? r.authUid : "", name: r.name, role: "rep", sub: `rep · ${r.code || ""}${r.area ? " · " + r.area : ""}`, extra: `${r.code || ""} ${r.email || ""} ${r.phone || ""} ${r.area || ""}` }));
  const mgrs = [{ uid: state.uid, name: (state.me?.name || "Manager") + " (you)", role: "manager", sub: "General manager" }]
    .concat(sups.map((s) => ({ uid: s.uid, name: s.name || s.email || "Supervisor", role: "supervisor", sub: "Team manager · " + (s.email || "") })));
  st.users = mgrs.concat(reps);
  st.users.forEach((u) => { u.q = norm([u.name, u.sub, u.extra || "", u.role === "rep" ? "rep" : "manager"].join(" ")); });
  st.areas = [...new Set([...state.doctors.values()].map((d) => S(d.area)).concat([...state.reps.values()].map((r) => S(r.area))).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  if (!st.uid || !st.users.some((u) => u.uid === st.uid)) st.uid = reps[0]?.uid || st.users[0].uid;
  st.ready = true;
}

const userOf = () => st.users.find((u) => u.uid === st.uid) || st.users[0] || { role: "rep", name: "" };
const permsOf = (uid) => { const u = st.users.find((x) => x.uid === uid); return st.all.get(uid) || (u && u.alt && st.all.get(u.alt)) || null; };

function bodyHtml() {
  const u = userOf(), p = permsOf(st.uid);
  const groups = GROUPS.filter((g) => g.who === "any" || g.who === (u.role === "rep" ? "rep" : "mgr"));
  const areasSel = areaList(p) || [];
  const secs = groups.map((g) => {
    const off = g.items.filter((it) => !can(p, g.g, it.k)).length;
    return `<div class="pm-sec"><h6>${esc(g.l)}<span class="badge-soft b-${off ? "danger" : "success"}">${off ? off + " blocked" : "All allowed"}</span></h6>
      <div class="pm-grid">${g.items.map((it) => {
        const on = p && p[g.g] && p[g.g][it.k] === false ? false : true;
        const rg = rangeOf(p, g.g, it.k), rs = rangeState(p, g.g, it.k);
        const tag = rs === "active" ? `<span class="pm-tag act">Timed</span>` : rs === "expired" ? `<span class="pm-tag exp">Expired</span>` : rs === "before" ? `<span class="pm-tag bef">Not started</span>` : "";
        return `<div class="pm-row ${can(p, g.g, it.k) ? "" : "off"}"><label class="pm-h" style="margin:0;cursor:pointer"><span>${esc(it.l)}${tag}</span><input type="checkbox" class="form-check-input" data-g="${g.g}" data-k="${it.k}" ${on ? "checked" : ""}></label>
          <div class="pm-rng"><span>From</span><input type="date" class="form-control" data-rg="from" data-g="${g.g}" data-k="${it.k}" value="${rg.from}"><span>To</span><input type="date" class="form-control" data-rg="to" data-g="${g.g}" data-k="${it.k}" value="${rg.to}"></div></div>`;
      }).join("")}</div></div>`;
  }).join("");
  const note = `<div class="pm-note">The "from / to" fields are optional: if you set them, the permission (while enabled) applies only inside the range and locks itself outside it without changing back. Leave them empty for no date limit.</div>`;
  const areaSec = `<div class="pm-sec"><h6>Allowed areas<span class="badge-soft b-${areasSel.length ? "gold" : "success"}">${areasSel.length ? areasSel.length + " areas" : "All areas"}</span></h6>
    <div class="pm-areas">${st.areas.length ? st.areas.map((a) => `<label class="pm-chip"><input type="checkbox" class="form-check-input" data-area="${esc(a)}" ${areasSel.includes(a) ? "checked" : ""}>${esc(a)}</label>`).join("") : `<span class="pm-note">No areas registered yet (they are added with doctors and reps).</span>`}</div>
    <div class="pm-note">If you pick no area, all areas are allowed and the filter lists show everything.</div></div>`;
  return note + secs + areaSec;
}

function readForm(host) {
  const data = {};
  data.ranges = {};
  GROUPS.forEach((g) => { data[g.g] = {}; data.ranges[g.g] = {}; g.items.forEach((it) => { data.ranges[g.g][it.k] = { from: "", to: "" }; }); });
  host.querySelectorAll("input[type=checkbox][data-g]").forEach((cb) => { data[cb.dataset.g][cb.dataset.k] = !!cb.checked; });
  host.querySelectorAll("input[data-rg]").forEach((i) => { if (data.ranges[i.dataset.g] && data.ranges[i.dataset.g][i.dataset.k]) data.ranges[i.dataset.g][i.dataset.k][i.dataset.rg] = i.value || ""; });
  for (const g of GROUPS) for (const it of g.items) { const r = data.ranges[g.g][it.k]; if (r.from && r.to && r.from > r.to) throw new Error("In permission \"" + it.l + "\": the start date is after the end date"); }
  data.areas = [...host.querySelectorAll("input[data-area]")].filter((c) => c.checked).map((c) => c.dataset.area);
  return data;
}

function paint(host) {
  const u = userOf(), p = permsOf(st.uid), n = restrictedCount(p);
  host.innerHTML = `<div class="card-x"><div class="pm-top">
      <div class="pm-cb"><label class="form-label fw-bold">User</label>
        <button type="button" id="pm-btn" class="form-select pm-btn">${esc(u.name)} — ${esc(u.sub)}</button>
        <div id="pm-panel" class="pm-panel" hidden>
          <input id="pm-q" class="form-control" type="search" autocomplete="off" placeholder="🔍 Search by any part of the name or code">
          <div class="pm-cnt" id="pm-cnt"></div>
          <div id="pm-list" class="pm-list"></div></div></div>
      <div style="flex:none"><button class="btn btn-gold px-4" id="pm-save"><i class="bi bi-check2-circle ms-1"></i> Save permissions</button></div>
      <div style="flex:none"><button class="btn btn-soft" id="pm-reset"><i class="bi bi-arrow-counterclockwise ms-1"></i> Reset to default</button></div>
    </div>
    <div class="pm-note" id="pm-state">${n ? `<b style="color:var(--gold,#C9A24B)">This user is restricted now (${n} items)</b>` : "This user has no restrictions — they see everything as it is now."} · Changes reach the user immediately without signing in again.</div></div>
    <div class="card-x mt-3" id="pm-body">${bodyHtml()}</div>`;
  const panel = $("#pm-panel", host), qi = $("#pm-q", host), list = $("#pm-list", host);
  const fill = () => {
    const shown = st.users.filter((x) => matches(x, qi.value));
    $("#pm-cnt", host).textContent = qi.value ? (shown.length ? shown.length + " results" : "No results") : "";
    list.innerHTML = shown.map((x) => `<div class="pm-item ${x.uid === st.uid ? "cur" : ""}" data-uid="${esc(x.uid)}"><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></div>`).join("");
    list.querySelectorAll(".pm-item").forEach((el) => el.onclick = () => { st.uid = el.dataset.uid; paint(host); });
  };
  $("#pm-btn", host).onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) { qi.value = ""; fill(); qi.focus(); } };
  qi.oninput = fill;
  qi.onkeydown = (e) => {
    if (e.key === "Escape") panel.hidden = true;
    if (e.key === "Enter") { e.preventDefault(); const f = list.querySelector(".pm-item"); if (f) f.click(); }
  };
  if (!window.__pmOut) { window.__pmOut = true; document.addEventListener("click", (e) => { const pn = document.getElementById("pm-panel"); if (pn && !pn.hidden && !e.target.closest(".pm-cb")) pn.hidden = true; }); }
  host.querySelectorAll("input[type=checkbox][data-g]").forEach((cb) => cb.onchange = () => { cb.closest(".pm-row").classList.toggle("off", !cb.checked); });
  $("#pm-save", host).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const data = readForm(host);
      await savePerms(st.uid, data);
      st.all.set(st.uid, data);
      const alt = userOf().alt;
      if (alt) { st.all.delete(alt); clearPerms(alt).catch(() => {}); } // نظّف المستند القديم لو كان على معرّف حساب الدخول
      paint(host);
      toast("Permissions saved and updated for the user immediately", "ok");
    } catch (x) { toast(x.message || String(x), "err", 5000); b.disabled = false; }
  };
  $("#pm-reset", host).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      await clearPerms(st.uid);
      st.all.delete(st.uid);
      const alt2 = userOf().alt;
      if (alt2) { st.all.delete(alt2); clearPerms(alt2).catch(() => {}); }
      paint(host);
      toast("User returned to default permissions (everything allowed)", "ok");
    } catch (x) { toast(x.message || String(x), "err", 5000); b.disabled = false; }
  };
}

export default {
  title: "Permissions",
  async render(host) {
    css();
    if (!st.ready) {
      host.innerHTML = skeleton(3);
      try { await load(); } catch (e) { host.innerHTML = `<div class="alert alert-danger">Could not load permissions: ${esc(e.message)}</div>`; return; }
    }
    paint(host);
  }
};
