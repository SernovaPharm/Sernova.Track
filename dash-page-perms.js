// شاشة الصلاحيات (المدير العام فقط): مصفوفة صلاحيات لكل مستخدم — تابات، صفحات، تقارير، أزرار، ومناطق.
// تُحفظ في Firestore في مجموعة perms/{uid}، وتوصل للمستخدم لحظيًا بدون إعادة تسجيل دخول.
import { state, listPerms, savePerms, clearPerms, listSupervisors } from "./dash-data.js";
import { $, toast, skeleton } from "./dash-ui.js";
import { esc, S } from "./shared-utils.js";
import { GROUPS, can, areaList, restrictedCount } from "./shared-perms.js";

const st = { uid: "", users: [], all: new Map(), ready: false, areas: [] };

function css() {
  if (document.getElementById("pm-css")) return;
  const s = document.createElement("style"); s.id = "pm-css";
  s.textContent = `.pm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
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
.pm-note{font-size:.85rem;color:var(--muted,#9aa7bd);margin-top:8px}`;
  document.head.appendChild(s);
}

async function load() {
  const [sups, all] = await Promise.all([listSupervisors().catch(() => []), listPerms().catch(() => new Map())]);
  st.all = all;
  // معرّف حساب الدخول للمندوب = authUid (وهو نفس معرّف مستند users في النسخة الحقيقية)
  const reps = [...state.reps.values()].map((r) => ({ uid: r.authUid || r.id, name: r.name, role: "rep", sub: `مندوب · ${r.code || ""}${r.area ? " · " + r.area : ""}` }));
  const mgrs = [{ uid: state.uid, name: (state.me?.name || "المدير") + " (أنت)", role: "manager", sub: "المدير العام" }]
    .concat(sups.map((s) => ({ uid: s.uid, name: s.name || s.email || "مشرف", role: "supervisor", sub: "مدير فريق · " + (s.email || "") })));
  st.users = mgrs.concat(reps);
  st.areas = [...new Set([...state.doctors.values()].map((d) => S(d.area)).concat([...state.reps.values()].map((r) => S(r.area))).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  if (!st.uid || !st.users.some((u) => u.uid === st.uid)) st.uid = reps[0]?.uid || st.users[0].uid;
  st.ready = true;
}

const userOf = () => st.users.find((u) => u.uid === st.uid) || st.users[0] || { role: "rep", name: "" };
const permsOf = (uid) => st.all.get(uid) || null;

function bodyHtml() {
  const u = userOf(), p = permsOf(st.uid);
  const groups = GROUPS.filter((g) => g.who === "any" || g.who === (u.role === "rep" ? "rep" : "mgr"));
  const areasSel = areaList(p) || [];
  const secs = groups.map((g) => {
    const off = g.items.filter((it) => !can(p, g.g, it.k)).length;
    return `<div class="pm-sec"><h6>${esc(g.l)}<span class="badge-soft b-${off ? "danger" : "success"}">${off ? off + " محجوب" : "الكل مسموح"}</span></h6>
      <div class="pm-grid">${g.items.map((it) => {
        const on = can(p, g.g, it.k);
        return `<label class="pm-row ${on ? "" : "off"}"><span>${esc(it.l)}</span><input type="checkbox" class="form-check-input" data-g="${g.g}" data-k="${it.k}" ${on ? "checked" : ""}></label>`;
      }).join("")}</div></div>`;
  }).join("");
  const areaSec = `<div class="pm-sec"><h6>المناطق المسموحة<span class="badge-soft b-${areasSel.length ? "gold" : "success"}">${areasSel.length ? areasSel.length + " منطقة" : "كل المناطق"}</span></h6>
    <div class="pm-areas">${st.areas.length ? st.areas.map((a) => `<label class="pm-chip"><input type="checkbox" class="form-check-input" data-area="${esc(a)}" ${areasSel.includes(a) ? "checked" : ""}>${esc(a)}</label>`).join("") : `<span class="pm-note">لا توجد مناطق مسجّلة بعد (تُضاف مع الأطباء والمناديب).</span>`}</div>
    <div class="pm-note">لو ما اخترتش أي منطقة = كل المناطق متاحة، وقوائم الفلترة تعرض الكل.</div></div>`;
  return secs + areaSec;
}

function readForm(host) {
  const data = {};
  GROUPS.forEach((g) => { data[g.g] = {}; });
  host.querySelectorAll("input[data-g]").forEach((cb) => { data[cb.dataset.g][cb.dataset.k] = !!cb.checked; });
  data.areas = [...host.querySelectorAll("input[data-area]")].filter((c) => c.checked).map((c) => c.dataset.area);
  return data;
}

function paint(host) {
  const u = userOf(), p = permsOf(st.uid), n = restrictedCount(p);
  host.innerHTML = `<div class="card-x"><div class="pm-top">
      <div><label class="form-label fw-bold">المستخدم</label>
        <select id="pm-u" class="form-select">${st.users.map((x) => `<option value="${esc(x.uid)}" ${x.uid === st.uid ? "selected" : ""}>${esc(x.name)} — ${esc(x.sub)}</option>`).join("")}</select></div>
      <div style="flex:none"><button class="btn btn-gold px-4" id="pm-save"><i class="bi bi-check2-circle ms-1"></i> حفظ الصلاحيات</button></div>
      <div style="flex:none"><button class="btn btn-soft" id="pm-reset"><i class="bi bi-arrow-counterclockwise ms-1"></i> إرجاع للافتراضي</button></div>
    </div>
    <div class="pm-note" id="pm-state">${n ? `<b style="color:var(--gold,#C9A24B)">هذا المستخدم مقيّد الآن (${n} بند)</b>` : "هذا المستخدم بلا قيود — يرى كل شيء كما هو الآن."} · التغيير يوصل له لحظيًا بدون إعادة دخول.</div></div>
    <div class="card-x mt-3" id="pm-body">${bodyHtml()}</div>`;
  $("#pm-u", host).onchange = (e) => { st.uid = e.target.value; paint(host); };
  host.querySelectorAll("input[data-g]").forEach((cb) => cb.onchange = () => { cb.closest(".pm-row").classList.toggle("off", !cb.checked); });
  $("#pm-save", host).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const data = readForm(host);
      await savePerms(st.uid, data);
      st.all.set(st.uid, data);
      paint(host);
      toast("تم حفظ الصلاحيات وتحديثها للمستخدم فورًا", "ok");
    } catch (x) { toast(x.message || String(x), "err", 5000); b.disabled = false; }
  };
  $("#pm-reset", host).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      await clearPerms(st.uid);
      st.all.delete(st.uid);
      paint(host);
      toast("رجع المستخدم للصلاحيات الافتراضية (كل شيء مسموح)", "ok");
    } catch (x) { toast(x.message || String(x), "err", 5000); b.disabled = false; }
  };
}

export default {
  title: "الصلاحيات",
  async render(host) {
    css();
    if (!st.ready) {
      host.innerHTML = skeleton(3);
      try { await load(); } catch (e) { host.innerHTML = `<div class="alert alert-danger">تعذر تحميل الصلاحيات: ${esc(e.message)}</div>`; return; }
    }
    paint(host);
  }
};
