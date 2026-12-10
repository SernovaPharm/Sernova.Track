import { state, subscribe, getPlan, savePlan, saveDoctor, removeDoctor, importMyDoctors, saveVisit, overdueItems, todayItems, visitedSet, changePin, logout, authErrorText, savePhoto, can, areaAllowed } from "./rep-data.js";
import { themeSegHtml, bindThemeSeg } from "./shared-theme.js";
import { langSegHtml, bindLangSeg } from "./shared-i18n.js";
import { getInstallEvent, clearInstallEvent } from "./rep-install.js";
import { getValidPosition } from "./rep-gps.js";

// نص واضح لكل مرحلة من مراحل تحديد الموقع
const locPhaseTxt = (i, n, ph) => ph === "net"
  ? "بندور على الموقع من الشبكة (أسرع، دقة أقل)..."
  : ph === "wait" ? "بنجمع أفضل قراءة ممكنة للموقع..."
  : `محاولة ${i} من ${n} — بندور على إشارة GPS. خليك في مكان مفتوح لو أمكن.`;
// في تطبيق أندرويد: نطلب إذن الموقع تاني قبل إعادة المحاولة
const askLocPerm = () => { try { if (window.AndroidNative && window.AndroidNative.askPermission) window.AndroidNative.askPermission(); } catch (e) {} };
import { $, $$, toast, openSheet, confirmBox, skeleton, empty, locBadge, chipInput, searchList } from "./rep-ui.js";
import { stripDr, parseDoctorRows, haversine, esc, dayKeyOf, weekStartOf, addDays, planDayKey, fmtDate, fmtShortDate, fmtTime, fmtDist, pct, normText, mapsLink, dayIndexInWeek, S } from "./shared-utils.js";
import { DAYS, VISIT_KIND, VISIT_TYPE, MATCH_RADIUS_M, PIN_LENGTH, LOC_STATUS } from "./shared-constants.js";
import { printReport, exportParts } from "./shared-reportkit.js";

// صورة المندوب أو الأحرف الأولى من اسمه
export function avatarHtml(rep, size = 40) {
  const st = `width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;flex:none`;
  if (rep?.photo) return `<img src="${rep.photo}" alt="" style="${st}">`;
  const init = (rep?.name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("");
  return `<span class="avatar-fb" data-nt style="${st};display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:${Math.round(size * .38)}px">${esc(init)}</span>`;
}
// يضغط الصورة ويصغّرها إلى مربع صغير بصيغة JPEG
function compressImage(file, size = 160) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d");
      const m = Math.min(img.width, img.height), sx = (img.width - m) / 2, sy = (img.height - m) / 2;
      x.drawImage(img, sx, sy, m, m, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL("image/jpeg", .72));
    };
    img.onerror = () => rej(new Error("تعذر قراءة الصورة"));
    img.src = URL.createObjectURL(file);
  });
}



/* ===================== اليوم ===================== */
export function viewToday(el) {
  const today = dayKeyOf();
  if (!state.ready.p || !state.ready.v || !state.ready.d) { el.innerHTML = skeleton(5); return; }
  const items = todayItems(today), done = visitedSet(), late = overdueItems(today);
  const doneToday = items.filter(i => done.has(i.dayKey + "|" + i.doctorId)).length;
  const unplannedToday = state.visits.filter(v => v.dayKey === today && v.kind === "unplanned");
  const lateToday = state.visits.filter(v => v.dayKey === today && v.kind === "late");
  const totalDone = doneToday + unplannedToday.length + lateToday.length;
  const p = pct(doneToday, items.length);
  const wk = weekStartOf(today), cur = getPlan(wk);
  const planNote = !cur ? "لا توجد خطة لهذا الأسبوع بعد."
    : cur.status === "draft" ? "خطة هذا الأسبوع مسودة ولم تُرسل للمدير بعد."
    : cur.status === "submitted" ? "خطتك مرسلة وبانتظار اعتماد المدير." : "";
  el.innerHTML = `
    <div class="pcard">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <div><div class="fw-bold" style="color:var(--title)">${esc(fmtDate(today))}</div><small class="text-secondary">${esc(state.rep.name)}</small></div>
        <span class="badge-soft b-navy">${p}% إنجاز</span>
      </div>
      ${(can("actions", "print") || can("actions", "export")) ? `<div class="rep-tools no-print">
        ${can("actions", "print") ? `<button class="btn btn-soft btn-sm" id="t-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button>` : ""}
        ${can("actions", "export") ? `<button class="btn btn-soft btn-sm" id="t-xls"><i class="bi bi-file-earmark-excel ms-1"></i> Excel</button>` : ""}
      </div>` : ""}
      <div class="progress mb-3"><div class="progress-bar" style="width:${p}%"></div></div>
      <div class="stat">
        <div><b>${items.length}</b><span>مخططة</span></div>
        <div><b>${doneToday}</b><span>منفذة</span></div>
        <div><b>${late.length}</b><span>متأخرة</span></div>
      </div>
      ${planNote ? `<div class="warn-dup mt-3 d-block text-center p-2">${planNote} <a href="#plan" class="fw-bold">فتح التخطيط</a></div>` : ""}
    </div>
    ${can("actions", "unplanned") ? `<button class="btn btn-gold w-100 mb-3" id="btn-unplanned"><i class="bi bi-plus-circle ms-1"></i> تسجيل زيارة غير مخططة</button>` : ""}
    ${late.length ? `<div class="pcard late-box"><h6><i class="bi bi-exclamation-octagon text-danger ms-1"></i>زيارات متأخرة (${late.length})</h6>
      ${late.map(it => itemRow(it, false, true)).join("")}</div>` : ""}
    <div class="pcard"><h6>زيارات اليوم</h6>
      ${items.length ? items.map(it => itemRow(it, done.has(it.dayKey + "|" + it.doctorId))).join("") : empty("bi-calendar2-x", "لا توجد زيارات مخططة اليوم")}
    </div>
    ${(unplannedToday.length + lateToday.length) ? `<div class="pcard"><h6>زيارات أخرى سجلتها اليوم (${unplannedToday.length + lateToday.length})</h6>
      ${[...unplannedToday, ...lateToday].map(v => `<div class="vitem done"><div class="av"><i class="bi bi-check2-circle"></i></div><div class="t"><b>${esc(v.doctorName)}</b><small>${esc(v.area)} · ${VISIT_KIND[v.kind]}${v.visitType === "double" ? " · مزدوجة مع " + esc(v.withManager) : ""} · ${fmtTime(v.deviceTime)}</small></div>${locBadge(v)}</div>`).join("")}</div>` : ""}`;
  const ub = $("#btn-unplanned", el); if (ub) ub.onclick = () => pickDoctorSheet(d => openVisitSheet(d, "unplanned", null));
  // طباعة / تصدير يوم المندوب
  const todayParts = () => {
    const rec = state.visits.filter(v => v.dayKey === today).sort((a, b) => (a.deviceTime || "").localeCompare(b.deviceTime || ""));
    return [
      { name: "زيارات سجلتها اليوم", headers: ["الوقت", "الطبيب", "المنطقة", "نوع الزيارة", "حالة الموقع"],
        rows: rec.map(v => [fmtTime(v.deviceTime), v.doctorName, v.area || "", VISIT_KIND[v.kind] || "", LOC_STATUS[v.locationStatus]?.label || ""]) },
      { name: "خطة اليوم", headers: ["الطبيب", "التخصص", "المنطقة", "الحالة"],
        rows: items.map(it => [it.doctorName, it.specialty || "", it.area || "", done.has(it.dayKey + "|" + it.doctorId) ? "تمت" : "لم تتم"]) }
    ];
  };
  const tpb = $("#t-print", el); if (tpb) tpb.onclick = () => printReport({ title: "يوم المندوب", sub: `${state.rep.name} · ${fmtDate(today)}`, meta: [`${totalDone} زيارة مسجلة`, `إنجاز الخطة ${p}%`], parts: todayParts(), brand: state.branding });
  const txb = $("#t-xls", el); if (txb) txb.onclick = () => exportParts({ filename: `يومي-${today}.xlsx`, parts: todayParts() });
  el.onclick = e => {
    const b = e.target.closest("[data-visit]"); if (!b) return;
    const doc = state.doctors.get(b.dataset.doc);
    if (!doc) return toast("الطبيب غير موجود في قائمتك", "err");
    openVisitSheet(doc, b.dataset.kind, b.dataset.date);
  };
}
function itemRow(it, isDone, late) {
  const v = state.visits.find(x => x.planDate === it.dayKey && x.doctorId === it.doctorId);
  return `<button class="vitem ${isDone ? "done" : ""}" ${isDone ? "" : `data-visit="1" data-doc="${esc(it.doctorId)}" data-date="${it.dayKey}" data-kind="${late ? "late" : "planned"}"`}>
    <div class="av"><i class="bi ${isDone ? "bi-check2-circle" : "bi-person-badge"}"></i></div>
    <div class="t"><b>${esc(it.doctorName)}</b><small>${esc(it.specialty || "")} ${it.specialty ? "·" : ""} ${esc(it.area || "")}${late ? " · " + esc(fmtShortDate(it.dayKey)) : ""}</small></div>
    ${isDone && v ? locBadge(v) : `<span class="badge-soft ${late ? "b-danger" : "b-secondary"}">${late ? "متأخرة" : "لم تتم"}</span>`}</button>`;
}

/* ============ اختيار طبيب (للزيارة غير المخططة / الخطة) ============ */
function pickDoctorSheet(onPick, { title = "اختر الطبيب", exclude = new Set(), marks = {} } = {}) {
  const areas = [...new Set([...state.doctors.values()].map(d => S(d.area)).filter(Boolean))].filter(a => areaAllowed(a)).sort();
  openSheet(`<h5 class="fw-bold mb-3" style="color:var(--title)">${title}</h5>
    <div class="row g-2 mb-2"><div class="col-8"><input id="pk-q" class="form-control" placeholder="بحث بالاسم..."></div>
    <div class="col-4"><select id="pk-a" class="form-select"><option value="">كل المناطق</option>${areas.map(a => `<option>${esc(a)}</option>`).join("")}</select></div></div>
    <div id="pk-list"></div>`, (sh, close) => {
    const draw = () => {
      const q = normText($("#pk-q", sh).value), a = $("#pk-a", sh).value;
      const list = [...state.doctors.values()].filter(d => (!a || d.area === a) && (!q || normText(d.name).includes(q)) && !exclude.has(d.id))
        .sort((x, y) => S(x.name).localeCompare(S(y.name), "ar")).slice(0, 80);
      $("#pk-list", sh).innerHTML = list.length ? list.map(d => `<button class="vitem" data-id="${esc(d.id)}"><div class="av"><i class="bi bi-person"></i></div>
        <div class="t"><b>${esc(d.name)}</b><small>${esc(d.specialty || "")} ${d.specialty ? "·" : ""} ${esc(d.area)}</small></div>${marks[d.id] ? `<span class="warn-dup">${marks[d.id]}</span>` : ""}</button>`).join("")
        : empty("bi-search", state.doctors.size ? "لا نتائج" : "أضف أطباء من تبويب الأطباء أولًا");
    };
    sh.addEventListener("input", draw); draw();
    $("#pk-list", sh).addEventListener("click", e => {
      const b = e.target.closest("[data-id]"); if (!b) return;
      close(); onPick(state.doctors.get(b.dataset.id));
    });
  });
}

/* ===================== تسجيل زيارة ===================== */
function openVisitSheet(doctor, kind, planDate) {
  openSheet(`
    <div class="d-flex align-items-center gap-3 mb-3"><div class="av vitem" style="width:48px;height:48px;padding:0;justify-content:center;border:0"><i class="bi bi-person-badge"></i></div>
      <div><div class="fw-bold fs-5" style="color:var(--title)">${esc(doctor.name)}</div>
      <small class="text-secondary">${esc(doctor.specialty || "")}</small></div>
      <span class="badge-soft b-navy ms-auto me-0" style="margin-right:auto">${VISIT_KIND[kind]}</span></div>
    <div class="mb-2 small"><i class="bi bi-geo-alt text-warning"></i> ${esc(doctor.area)}${doctor.address ? " - " + esc(doctor.address) : ""}</div>
    ${doctor.refLocation ? "" : `<div class="small text-secondary mb-2"><i class="bi bi-info-circle"></i> هذه أول زيارة مسجلة: موقعك الآن سيصبح الموقع المرجعي للعيادة.</div>`}
    <div class="loc-card mt-2" id="f-loc"><div class="loc-ic"><i class="bi bi-geo-alt"></i></div>
      <div class="loc-t"><b id="loc-h">موقعك الحالي</b><small id="loc-s">اضغط الزرار عشان يتحدد موقعك. بيتحدد لحظة الضغط بس.</small></div>
      <button type="button" class="btn btn-navy btn-sm" id="loc-go"><i class="bi bi-crosshair ms-1"></i> تحديد موقعي</button></div>
    <label class="form-label fw-bold mt-3">نوع الزيارة</label>
    <div class="seg" id="f-type"><button type="button" data-t="single" class="active">فردية</button><button type="button" data-t="double">مزدوجة (مع مدير)</button></div>
    <div id="f-mgr-wrap" style="display:none">
      <label class="form-label fw-bold">المدير الذي كان معك <span class="text-danger">*</span></label>
      <input id="f-mgr" class="form-control" autocomplete="off" placeholder="ابحث بأي حرف من اسم المدير ثم اختر الاسم...">
      ${state.managers.length ? "" : `<div class="small text-danger mt-1">لا توجد أسماء مديرين بعد. اطلب من المدير إضافتها من الإعدادات في لوحته.</div>`}
    </div>
    <label class="form-label fw-bold mt-3">المنتجات التي تم عرضها</label><div id="f-prod"></div>
    <label class="form-label fw-bold mt-3">العينات المقدمة</label><div id="f-samp"></div>
    <label class="form-label fw-bold mt-3">ملاحظات الزيارة <span class="text-danger">*</span></label>
    <textarea id="f-notes" class="form-control" rows="3" maxlength="2000" placeholder="اكتب ملخص الزيارة (إجباري)"></textarea>
    <div id="f-msg" class="mt-3"></div>
    <button class="btn btn-gold w-100 mt-3" id="f-save"><i class="bi bi-check2-circle ms-1"></i> تمت الزيارة</button>
    <div class="small text-secondary text-center mt-2">موقعك بيتحدد لحظة الضغط على تحديد الموقع أو تمت الزيارة فقط، ولا يتم تتبعك بعد ذلك. لا يمكن تعديل الزيارة بعد حفظها.</div>`,
    (sh, close) => {
      const prod = chipInput($("#f-prod", sh), { placeholder: "اسم المنتج ثم Enter", suggestionsKey: "pt_products", extra: state.products });
      const samp = chipInput($("#f-samp", sh), { placeholder: "العينة وعددها، مثال: أموكسيسيللين × 3", suggestionsKey: "pt_samples" });
      const btn = $("#f-save", sh), msg = $("#f-msg", sh);
      let vType = "single";
      const mgrWrap = $("#f-mgr-wrap", sh), mgrSel = $("#f-mgr", sh);
      mgrSel.dataset.val = "";
      mgrSel.addEventListener("input", () => { if (mgrSel.dataset.val && mgrSel.value !== mgrSel.dataset.val) mgrSel.dataset.val = ""; mgrSel.classList.remove("pl-ok"); });
      searchList(mgrSel, () => state.managers, n => { mgrSel.value = n; mgrSel.dataset.val = n; mgrSel.classList.add("pl-ok"); mgrSel.dispatchEvent(new Event("pl-pick")); const b = $(".pl-box", mgrWrap); if (b) b.querySelectorAll(".pl-it").forEach(x => x.classList.toggle("sel", x.textContent === n)); }, { max: 100 });
      $$("#f-type button", sh).forEach(b => b.onclick = () => {
        vType = b.dataset.t;
        $$("#f-type button", sh).forEach(x => x.classList.toggle("active", x === b));
        mgrWrap.style.display = vType === "double" ? "" : "none";
      });
      let fix = null, fixAt = 0;
      const card = $("#f-loc", sh), lh = $("#loc-h", sh), ls = $("#loc-s", sh), lgo = $("#loc-go", sh);
      lgo.onclick = async () => {
        lgo.disabled = true; card.className = "loc-card mt-2 busy"; lh.textContent = "جاري تحديد الموقع..."; ls.style.display = "";
        askLocPerm(); await new Promise(r => setTimeout(r, window.AndroidNative ? 900 : 0));
        try {
          const p = await getValidPosition((i, n, ph) => { ls.style.display = ""; ls.textContent = locPhaseTxt(i, n, ph); });
          fix = p; fixAt = Date.now();
          // للمندوب: تأكيد فقط. الدقة والمسافة لا تظهر، والمطابقة تُحسب وتُحفظ داخليًا عند الحفظ
          card.className = "loc-card ok";
          lh.textContent = "تم تحديد موقعك";
          ls.textContent = p.lowAccuracy ? "دقة الموقع ضعيفة، سيظهر التنبيه للمدير" : "";
          ls.style.display = p.lowAccuracy ? "" : "none";
          lgo.innerHTML = '<i class="bi bi-arrow-repeat ms-1"></i> تحديث';
        } catch (e) { fix = null; card.className = "loc-card bad"; lh.textContent = "تعذر تحديد الموقع"; ls.style.display = ""; ls.textContent = authErrorText(e); lgo.innerHTML = '<i class="bi bi-crosshair ms-1"></i> حدد موقعي تاني'; }
        lgo.disabled = false;
      };
      btn.onclick = async () => {
        const notes = $("#f-notes", sh).value.trim();
        if (!notes) { msg.innerHTML = `<div class="alert alert-danger py-2 mb-0">ملاحظات الزيارة مطلوبة</div>`; $("#f-notes", sh).focus(); return; }
        const withManager = vType === "double" ? (mgrSel.dataset.val || (state.managers.includes(mgrSel.value.trim()) ? mgrSel.value.trim() : "")) : "";
        if (vType === "double" && !withManager) { msg.innerHTML = `<div class="alert alert-danger py-2 mb-0">اختر المدير الذي كان معك في الزيارة</div>`; mgrSel.focus(); return; }
        btn.disabled = true; msg.innerHTML = "";
        try {
          const pos = (fix && Date.now() - fixAt < 120000) ? fix : await getValidPosition((i, n, ph) => { btn.innerHTML = `<span class="spinner-border spinner-border-sm ms-1"></span> ${locPhaseTxt(i, n, ph)}`; });
          btn.innerHTML = `<span class="spinner-border spinner-border-sm ms-1"></span> جاري الحفظ...`;
          const products = prod.get(), samples = samp.get();
          const r = await saveVisit({ doctor, kind, planDate, products, samples, notes, pos, visitType: vType, withManager });
          prod.remember(); samp.remember();
          close();
          const txt = r.lowAccuracy ? "تم تسجيل الزيارة. دقة الموقع ضعيفة وسيراها المدير" :
            r.locationStatus === "reference" ? "تم تسجيل الزيارة وحفظ موقع العيادة المرجعي" :
            r.locationStatus === "matched" ? "تم تسجيل الزيارة. الموقع مطابق" : "تم تسجيل الزيارة. الموقع غير مطابق";
          toast(r.queued ? txt + " - ستتم المزامنة عند توفر الإنترنت" : txt, r.locationStatus === "mismatch" ? "err" : "ok", 5000);
        } catch (e) {
          msg.innerHTML = `<div class="alert alert-danger py-2 mb-0">${esc(authErrorText(e))}</div>`;
          btn.disabled = false; btn.innerHTML = `<i class="bi bi-arrow-repeat ms-1"></i> إعادة المحاولة`;
        }
      };
    });
}

/* ===================== التخطيط الأسبوعي ===================== */
const pv = { week: "cur", day: "sat", days: null, key: null, dirty: false };
export function viewPlan(el) {
  if (!state.ready.p || !state.ready.d) { el.innerHTML = skeleton(5); return; }
  const today = dayKeyOf(), cur = weekStartOf(today), ws = pv.week === "cur" ? cur : addDays(cur, 7);
  const saved = getPlan(ws), locked = saved && saved.status !== "draft";
  if (pv.key !== ws || (!pv.dirty && !pv.days) || locked) {
    pv.key = ws; pv.dirty = false;
    pv.days = {}; DAYS.forEach(d => pv.days[d.key] = (saved?.days?.[d.key] || []).map(x => ({ ...x })));
  }
  const dayDoctorCount = {}; // لتحذير التكرار
  DAYS.forEach(d => pv.days[d.key].forEach(x => dayDoctorCount[x.doctorId] = (dayDoctorCount[x.doctorId] || 0) + 1));
  const total = DAYS.reduce((s, d) => s + pv.days[d.key].length, 0);
  const list = pv.days[pv.day];
  el.innerHTML = `
    <div class="pcard">
      <div class="seg"><button data-w="cur" class="${pv.week === "cur" ? "active" : ""}">هذا الأسبوع</button><button data-w="next" class="${pv.week === "next" ? "active" : ""}">الأسبوع القادم</button></div>
      <div class="rep-tools no-print">
        <button class="btn btn-soft btn-sm" id="pl-print"><i class="bi bi-printer ms-1"></i> طباعة الخطة</button>
        <button class="btn btn-soft btn-sm" id="pl-xls"><i class="bi bi-file-earmark-excel ms-1"></i> Excel</button>
      </div>
      <div class="d-flex justify-content-between align-items-center mb-2">
        <div class="small text-secondary">من ${esc(fmtShortDate(ws))} إلى ${esc(fmtShortDate(addDays(ws, 5)))} (الجمعة إجازة)</div>
        ${saved ? (saved.status === "approved" ? `<span class="badge-soft b-success">معتمدة من المدير</span>` : saved.status === "submitted" ? `<span class="badge-soft b-gold">بانتظار اعتماد المدير</span>` : `<span class="badge-soft b-secondary">مسودة</span>`) : `<span class="badge-soft b-secondary">لم تُحفظ</span>`}
      </div>
      ${locked ? (saved.status === "approved"
        ? `<div class="alert alert-success py-2 small"><i class="bi bi-check-circle-fill ms-1"></i> خطتك معتمدة من المدير. نفّذها كما هي، واطلب منه إعادة الفتح إذا احتجت تعديلًا.</div>`
        : `<div class="alert alert-warning py-2 small">أرسلت خطتك وهي بانتظار اعتماد المدير. لا يمكن تعديلها الآن.</div>`) : ""}
      <div class="daytabs">${DAYS.map((d, i) => `<button class="daytab ${pv.day === d.key ? "active" : ""}" data-d="${d.key}">${d.name}<small>${esc(fmtShortDate(planDayKey(ws, i)))} <span class="cnt">${pv.days[d.key].length}</span></small></button>`).join("")}</div>
      <div class="d-flex justify-content-between align-items-center mb-2"><b style="color:var(--title)">زيارات ${DAYS.find(d => d.key === pv.day).name}</b><span class="badge-soft b-navy">${list.length} زيارة</span></div>
      <div id="pl-list">${list.length ? list.map((x, i) => `<div class="vitem"><div class="av">${i + 1}</div>
        <div class="t"><b>${esc(x.doctorName)}</b><small>${esc(x.specialty || "")} ${x.specialty ? "·" : ""} ${esc(x.area || "")}</small>${dayDoctorCount[x.doctorId] > 1 ? `<br><span class="warn-dup">مكرر في الأسبوع (${dayDoctorCount[x.doctorId]} مرات)</span>` : ""}</div>
        ${locked ? "" : `<div class="d-flex gap-1"><button class="btn btn-soft btn-sm" data-up="${i}" ${i === 0 ? "disabled" : ""}><i class="bi bi-arrow-up"></i></button>
        <button class="btn btn-soft btn-sm" data-dn="${i}" ${i === list.length - 1 ? "disabled" : ""}><i class="bi bi-arrow-down"></i></button>
        <button class="btn btn-soft btn-sm text-danger" data-rm="${i}"><i class="bi bi-trash"></i></button></div>`}</div>`).join("") : empty("bi-calendar-plus", "لا زيارات في هذا اليوم")}</div>
      ${locked ? "" : `<button class="btn btn-navy w-100 mt-2" id="pl-add"><i class="bi bi-plus-lg ms-1"></i> إضافة طبيب لهذا اليوم</button>`}
    </div>
    ${locked ? "" : `<div class="d-flex gap-2"><button class="btn btn-soft flex-fill py-3" id="pl-draft">حفظ كمسودة</button>
      <button class="btn btn-gold flex-fill py-3" id="pl-submit"><i class="bi bi-send ms-1"></i> إرسال للاعتماد (${total})</button></div>`}`;
  const redraw = () => viewPlan(el);
  const planPart = () => ({ name: "خطة الأسبوع", headers: ["اليوم", "التاريخ", "عدد الزيارات", "الأطباء"],
    rows: DAYS.map((d, i) => [d.name, planDayKey(ws, i), pv.days[d.key].length, pv.days[d.key].map((x, n) => `${n + 1}. ${x.doctorName}${x.area ? " - " + x.area : ""}`).join(" | ") || "—"]) });
  $("#pl-print", el).onclick = () => printReport({ title: "خطة الأسبوع", sub: `${state.rep.name} · من ${fmtShortDate(ws)} إلى ${fmtShortDate(addDays(ws, 5))}`, meta: [`${total} زيارة`, saved ? (saved.status === "approved" ? "معتمدة" : saved.status === "submitted" ? "بانتظار الاعتماد" : "مسودة") : "لم تُحفظ"], parts: [planPart()], brand: state.branding });
  $("#pl-xls", el).onclick = () => exportParts({ filename: `خطة-${ws}.xlsx`, parts: [planPart()] });
  $$(".seg button", el).forEach(b => b.onclick = () => { if (pv.dirty && !confirm("لديك تعديلات غير محفوظة. تجاهلها؟")) return; pv.week = b.dataset.w; pv.days = null; pv.dirty = false; redraw(); });
  $$(".daytab", el).forEach(b => b.onclick = () => { pv.day = b.dataset.d; redraw(); });
  if (locked) return;
  $("#pl-add", el).onclick = () => {
    const inDay = new Set(list.map(x => x.doctorId));
    const marks = {}; Object.keys(dayDoctorCount).forEach(k => marks[k] = "مضاف في الأسبوع");
    pickDoctorSheet(async d => {
      if (dayDoctorCount[d.id] && !(await confirmBox(`الطبيب "${esc(d.name)}" مضاف بالفعل في هذا الأسبوع. تضيفه مرة أخرى؟`, "إضافة"))) return;
      pv.days[pv.day].push({ doctorId: d.id, doctorName: d.name, area: d.area, specialty: d.specialty || "" }); pv.dirty = true; redraw();
    }, { title: "إضافة طبيب إلى الخطة", exclude: inDay, marks });
  };
  $("#pl-list", el).addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const L = pv.days[pv.day];
    if (b.dataset.rm !== undefined) L.splice(+b.dataset.rm, 1);
    else if (b.dataset.up !== undefined) { const i = +b.dataset.up; [L[i - 1], L[i]] = [L[i], L[i - 1]]; }
    else if (b.dataset.dn !== undefined) { const i = +b.dataset.dn; [L[i + 1], L[i]] = [L[i], L[i + 1]]; }
    else return;
    pv.dirty = true; redraw();
  });
  const doSave = async submit => {
    if (submit) {
      if (!total) return toast("أضف زيارة واحدة على الأقل قبل الإرسال", "err");
      if (!(await confirmBox("ستُرسل الخطة للمدير ليعتمدها، ولن تستطيع تعديلها حتى يعتمدها أو يعيد فتحها. متابعة؟", "إرسال للاعتماد"))) return;
    }
    try { await savePlan(ws, pv.days, submit); pv.dirty = false; pv.days = null; toast(submit ? "تم إرسال الخطة للمدير للاعتماد" : "تم حفظ المسودة", "ok"); }
    catch (e) { toast(authErrorText(e), "err"); }
  };
  $("#pl-draft", el).onclick = () => doSave(false);
  $("#pl-submit", el).onclick = () => doSave(true);
}

/* ===================== الأطباء ===================== */
const dv = { q: "" };
export function viewDoctors(el) {
  if (!state.ready.d) { el.innerHTML = skeleton(5); return; }
  el.innerHTML = `<div class="pcard"><div class="d-flex gap-2 mb-3"><input id="dq" class="form-control" placeholder="بحث بالاسم أو المنطقة..." value="${esc(dv.q)}">
    ${can("actions", "addDoctor") ? `<button class="btn btn-gold" id="d-add" style="white-space:nowrap"><i class="bi bi-plus-lg"></i> طبيب</button>
    <button class="btn btn-soft" id="d-imp" style="white-space:nowrap" title="استيراد من إكسل"><i class="bi bi-file-earmark-arrow-up"></i></button>` : ""}
    ${can("actions", "print") ? `<button class="btn btn-soft no-print" id="d-print" style="white-space:nowrap" title="طباعة / PDF"><i class="bi bi-printer"></i></button>` : ""}
    ${can("actions", "export") ? `<button class="btn btn-soft no-print" id="d-xls" style="white-space:nowrap" title="تصدير Excel"><i class="bi bi-file-earmark-excel"></i></button>` : ""}</div><div id="dlist"></div></div>`;
  const draw = () => {
    const q = normText(dv.q);
    const L = [...state.doctors.values()].filter(d => !q || normText(d.name).includes(q) || normText(d.area).includes(q)).sort((a, b) => S(a.name).localeCompare(S(b.name), "ar"));
    el._L = L;
    $("#dlist", el).innerHTML = (L.length ? `<div class="small text-secondary mb-2">${L.length} طبيب</div>` : "") + (L.length ? L.map(d => `<button class="vitem" data-id="${esc(d.id)}"><div class="av"><i class="bi bi-person-badge"></i></div>
      <div class="t"><b>${esc(d.name)}</b><small>${esc(d.specialty || "")} ${d.specialty ? "·" : ""} ${esc(d.area)}</small></div>
      ${d.refLocation ? '<span class="badge-soft b-gold"><i class="bi bi-pin-map"></i> مرجعي</span>' : ""}</button>`).join("") : empty("bi-people", "لا يوجد أطباء. أضف طبيبك الأول"));
  };
  draw();
  $("#dq", el).oninput = e => { dv.q = e.target.value; draw(); };
  const dab = $("#d-add", el); if (dab) dab.onclick = () => doctorForm(null);
  const dib = $("#d-imp", el); if (dib) dib.onclick = importForm;
  const dPart = () => ({ name: "أطبائي", headers: ["الطبيب", "التخصص", "المنطقة", "الهاتف", "العنوان", "الموقع المرجعي"],
    rows: (el._L || []).map(d => [d.name, d.specialty || "", d.area || "", d.phone || "", d.address || "", d.refLocation ? "مسجل" : "لم يُسجل"]) });
  const dpb = $("#d-print", el); if (dpb) dpb.onclick = () => printReport({ title: "أطبائي", sub: `${state.rep.name} · ${(el._L || []).length} طبيب`, meta: [dv.q ? `بحث: ${dv.q}` : "كل الأطباء"], parts: [dPart()], brand: state.branding });
  const dxb = $("#d-xls", el); if (dxb) dxb.onclick = () => exportParts({ filename: `أطبائي-${dayKeyOf()}.xlsx`, parts: [dPart()] });
  $("#dlist", el).addEventListener("click", e => { const b = e.target.closest("[data-id]"); if (b) doctorForm(state.doctors.get(b.dataset.id)); });
}
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"; s.onload = res; s.onerror = () => rej(new Error("لازم إنترنت عشان تقرا ملف الإكسل")); document.head.appendChild(s); });
}
function importForm() {
  let parsed = null;
  openSheet(`<h5 class="fw-bold mb-2" style="color:var(--title)">رفع أطبائي من إكسل</h5>
    <p class="small text-secondary">ملف فيه أعمدة: اسم الطبيب، المنطقة (مطلوبين)، التخصص، العنوان، الهاتف. كل الأطباء هيتسجلوا باسمك انت بس.</p>
    <input type="file" id="im-file" class="form-control mb-2" accept=".xlsx,.xls,.csv"><div id="im-prev"></div>
    <button class="btn btn-gold w-100 mt-2" id="im-ok" disabled>حفظ</button>`,
    (sh, close) => {
      $("#im-file", sh).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          await loadSheetJS();
          const wb = /\.csv$/i.test(f.name) ? XLSX.read(await f.text(), { type: "string" }) : XLSX.read(await f.arrayBuffer(), { type: "array" });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: false });
          parsed = parseDoctorRows(rows, new Set([...state.doctors.values()].map(d => d.key || d.id)));
        } catch (x) { $("#im-prev", sh).innerHTML = `<div class="alert alert-danger py-2">${esc(x.message || "تعذر قراءة الملف")}</div>`; return; }
        if (parsed.error) { $("#im-prev", sh).innerHTML = `<div class="alert alert-danger py-2">${esc(parsed.error)}</div>`; return; }
        const c = s => parsed.items.filter(i => i.state === s).length, ok = c("ok");
        $("#im-prev", sh).innerHTML = `<div class="small">جاهز <b>${ok}</b> · ناقص <b>${c("incomplete")}</b> · مكرر <b>${c("dupfile") + c("dupdb")}</b></div>`;
        $("#im-ok", sh).disabled = !ok; $("#im-ok", sh).textContent = `حفظ ${ok} طبيب`;
      };
      $("#im-ok", sh).onclick = async () => {
        const b = $("#im-ok", sh); b.disabled = true;
        try { const r = await importMyDoctors(parsed.items, (d, t) => b.textContent = `جاري الحفظ ${d}/${t}`); close(); toast(`تم حفظ ${r.saved} طبيب` + (r.skipped ? ` (تخطّيت ${r.skipped})` : ""), "ok"); }
        catch (e) { toast(authErrorText(e), "err"); b.disabled = false; }
      };
    });
}
function doctorForm(d) {
  openSheet(`<h5 class="fw-bold mb-3" style="color:var(--title)">${d ? "تعديل طبيب" : "إضافة طبيب"}</h5>
    <div class="mb-2"><label class="form-label">اسم الطبيب *</label><input id="df-name" class="form-control" value="${esc(d?.name || "")}"></div>
    <div class="row g-2 mb-2"><div class="col-6"><label class="form-label">التخصص</label><input id="df-spec" class="form-control" value="${esc(d?.specialty || "")}"></div>
    <div class="col-6"><label class="form-label">المنطقة *</label><input id="df-area" class="form-control" value="${esc(d?.area || "")}"></div></div>
    <div class="mb-2"><label class="form-label">العنوان</label><input id="df-addr" class="form-control" value="${esc(d?.address || "")}"></div>
    <div class="mb-3"><label class="form-label">رقم الهاتف</label><input id="df-phone" type="tel" class="form-control" value="${esc(d?.phone || "")}"></div>
    <div id="df-msg"></div>
    <div class="d-flex gap-2"><button class="btn btn-gold flex-fill" id="df-save">حفظ</button>${d ? '<button class="btn btn-soft text-danger" id="df-del"><i class="bi bi-trash"></i></button>' : ""}</div>
    ${d?.refLocation ? '<div class="small text-secondary mt-2"><i class="bi bi-pin-map"></i> الموقع المرجعي للعيادة مسجل ويعدّله المدير فقط.</div>' : ""}`,
    (sh, close) => {
      $("#df-save", sh).onclick = async () => {
        const btn = $("#df-save", sh); btn.disabled = true;
        try {
          await saveDoctor({ name: $("#df-name", sh).value, specialty: $("#df-spec", sh).value, area: $("#df-area", sh).value, address: $("#df-addr", sh).value, phone: $("#df-phone", sh).value }, d?.id);
          close(); toast("تم الحفظ", "ok");
        } catch (e) { $("#df-msg", sh).innerHTML = `<div class="alert alert-danger py-2">${esc(authErrorText(e))}</div>`; btn.disabled = false; }
      };
      const del = $("#df-del", sh);
      if (del) del.onclick = async () => { if (await confirmBox("حذف هذا الطبيب من قائمتك؟ سجل زياراته السابقة يبقى كما هو.", "حذف", true)) { try { await removeDoctor(d.id); close(); toast("تم الحذف", "ok"); } catch (e) { toast(authErrorText(e), "err"); } } };
    });
}

/* ===================== السجل ===================== */
const hv = { range: "week" };
export function viewHistory(el) {
  if (!state.ready.v) { el.innerHTML = skeleton(5); return; }
  const today = dayKeyOf(), from = { today, week: weekStartOf(today), month: today.slice(0, 8) + "01", all: "0000" }[hv.range];
  const L = state.visits.filter(v => v.dayKey >= from);
  el.innerHTML = `<div class="pcard"><div class="seg">${[["today", "اليوم"], ["week", "الأسبوع"], ["month", "الشهر"], ["all", "الكل"]].map(([k, t]) => `<button data-r="${k}" class="${hv.range === k ? "active" : ""}">${t}</button>`).join("")}</div>
    <div class="rep-tools no-print">
      <button class="btn btn-soft btn-sm" id="h-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button>
      <button class="btn btn-soft btn-sm" id="h-xls"><i class="bi bi-file-earmark-excel ms-1"></i> Excel</button>
    </div>
    <div class="small text-secondary mb-2">${L.length} زيارة</div>
    ${L.length ? L.map(v => `<button class="vitem" data-id="${v.id}"><div class="av"><i class="bi bi-clipboard2-check"></i></div>
      <div class="t"><b>${esc(v.doctorName)}</b><small>${esc(fmtShortDate(v.dayKey))} · ${fmtTime(v.deviceTime)} · ${VISIT_KIND[v.kind]}${v.visitType === "double" ? " · مزدوجة مع " + esc(v.withManager) : ""}</small></div>${locBadge(v)}</button>`).join("") : empty("bi-clock-history", "لا توجد زيارات في هذه الفترة")}</div>`;
  $$(".seg button", el).forEach(b => b.onclick = () => { hv.range = b.dataset.r; viewHistory(el); });
  const hPart = () => ({ name: "زياراتي", headers: ["التاريخ", "الوقت", "الطبيب", "المنطقة", "نوع الزيارة", "حالة الموقع", "دقة GPS (م)", "المسافة (م)", "الملاحظات"],
    rows: L.map(v => [v.dayKey, fmtTime(v.deviceTime), v.doctorName, v.area || "", VISIT_KIND[v.kind] || "", LOC_STATUS[v.locationStatus]?.label || "", v.accuracy ?? "", v.refDistance != null ? Math.round(v.refDistance) : "", v.notes || ""]) });
  $("#h-print", el).onclick = () => printReport({ title: "سجل زياراتي", sub: `${state.rep.name} · من ${fmtShortDate(from === "0000" ? L[L.length - 1]?.dayKey || today : from)} إلى ${fmtShortDate(today)}`, meta: [`${L.length} زيارة`], parts: [hPart()], brand: state.branding });
  $("#h-xls", el).onclick = () => exportParts({ filename: `زياراتي-${today}.xlsx`, parts: [hPart()] });
  $$(".vitem", el).forEach(b => b.onclick = () => {
    const v = state.visits.find(x => x.id === b.dataset.id); if (!v) return;
    openSheet(`<h5 class="fw-bold" style="color:var(--title)">${esc(v.doctorName)}</h5>
      <div class="mb-2">${locBadge(v)} <span class="badge-soft b-navy">${VISIT_KIND[v.kind]}</span> <span class="badge-soft b-gold">${VISIT_TYPE[v.visitType] || VISIT_TYPE.single}${v.visitType === "double" && v.withManager ? " مع " + esc(v.withManager) : ""}</span></div>
      <table class="table table-sm"><tbody>
      <tr><th>المنطقة</th><td>${esc(v.area)}</td></tr><tr><th>الوقت</th><td>${esc(fmtShortDate(v.dayKey))} ${fmtTime(v.deviceTime)}</td></tr>
      <tr><th>المسافة عن العيادة</th><td>${fmtDist(v.refDistance)}</td></tr><tr><th>دقة GPS</th><td>${v.accuracy} م</td></tr>
      <tr><th>المنتجات</th><td>${esc((v.products || []).join("، ") || "—")}</td></tr><tr><th>العينات</th><td>${esc((v.samples || []).join("، ") || "—")}</td></tr>
      <tr><th>الملاحظات</th><td>${esc(v.notes)}</td></tr></tbody></table>
      <a class="btn btn-navy w-100" target="_blank" rel="noopener" href="${mapsLink(v.lat, v.lng)}"><i class="bi bi-geo-alt ms-1"></i> فتح الموقع في الخريطة</a>
      <div class="d-flex gap-2 mt-2 no-print"><button class="btn btn-soft flex-fill" id="vs-print"><i class="bi bi-printer ms-1"></i> طباعة / PDF</button>
      <button class="btn btn-soft flex-fill" id="vs-xls"><i class="bi bi-file-earmark-excel ms-1"></i> Excel</button></div>`,
      (sh) => {
        const part = { name: "الزيارة", headers: ["البند", "القيمة"], rows: [
          ["الطبيب", v.doctorName], ["المنطقة", v.area || ""], ["التاريخ والوقت", `${fmtShortDate(v.dayKey)} ${fmtTime(v.deviceTime)}`],
          ["نوع الزيارة", VISIT_KIND[v.kind] || ""], ["فردية/مزدوجة", (VISIT_TYPE[v.visitType] || VISIT_TYPE.single) + (v.withManager ? " مع " + v.withManager : "")],
          ...(LOC_STATUS[v.locationStatus]?.label ? [["حالة الموقع", LOC_STATUS[v.locationStatus].label]] : []), ["دقة GPS (م)", v.accuracy ?? ""],
          ["المسافة عن العيادة (م)", v.refDistance != null ? Math.round(v.refDistance) : ""],
          ["المنتجات", (v.products || []).join("، ") || "—"], ["العينات", (v.samples || []).join("، ") || "—"], ["الملاحظات", v.notes || ""]
        ] };
        $("#vs-print", sh).onclick = () => printReport({ title: "تفاصيل الزيارة", sub: `${v.doctorName} · ${fmtShortDate(v.dayKey)} ${fmtTime(v.deviceTime)}`, meta: [`المندوب: ${state.rep.name}`], parts: [part], brand: state.branding });
        $("#vs-xls", sh).onclick = () => exportParts({ filename: `زيارة-${v.doctorName}-${v.dayKey}.xlsx`, parts: [part] });
      });
  });
}

/* ===================== القائمة ===================== */
export function openMenu() {
  openSheet(`<div class="text-center mb-3"><div class="mx-auto mb-1" style="width:64px;height:64px">${avatarHtml(state.rep, 64)}</div>
    <div class="fw-bold mt-2">${esc(state.rep.name)}</div><small class="text-secondary">كود: ${esc(state.rep.code)} · ${esc(state.rep.area || "")}</small></div>
    <button class="btn btn-soft w-100 mb-2" id="m-photo"><i class="bi bi-camera ms-1"></i> ${state.rep.photo ? "تغيير الصورة الشخصية" : "إضافة صورة شخصية"}</button>
    <input type="file" id="m-photofile" accept="image/*" hidden>
    <div class="small fw-bold mb-1" style="color:var(--title)">المظهر</div>${themeSegHtml()}
    <div class="small fw-bold mb-1 mt-2" style="color:var(--title)">اللغة</div>${langSegHtml()}
    <button class="btn btn-gold w-100 mb-2" id="m-install"><i class="bi bi-phone ms-1"></i> تثبيت التطبيق على الشاشة الرئيسية</button>
    <button class="btn btn-soft w-100 mb-2" id="m-pin"><i class="bi bi-key ms-1"></i> تغيير الرقم السري</button>
    <button class="btn btn-danger w-100" id="m-out"><i class="bi bi-box-arrow-left ms-1"></i> تسجيل الخروج</button>`, (sh, close) => {
    bindThemeSeg(sh);
    bindLangSeg(sh);
    $("#m-install", sh).onclick = async () => {
      const installEvt = getInstallEvent();
      if (installEvt) { clearInstallEvent(); installEvt.prompt(); await installEvt.userChoice.catch(() => {}); close(); return; }
      // لا يوجد حدث تثبيت: التطبيق مثبّت بالفعل، أو داخل WebView، أو المتصفح لا يسمح
      const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
      const inWebView = /wv\)|; wv|WebView/i.test(navigator.userAgent);
      close();
      if (installed) { toast("التطبيق مثبّت بالفعل على الشاشة الرئيسية", "ok"); return; }
      if (inWebView) { toast("التثبيت بيشتغل من Chrome بس، مش من جوه تطبيق الـAPK", "err", 6000); return; }
      openSheet(`<h5 class="fw-bold mb-3"><i class="bi bi-phone ms-1"></i> تثبيت التطبيق</h5>
        <div class="nitem"><i class="bi bi-android2"></i><div><div class="nt">أندرويد (كروم)</div><small>اضغط قائمة النقاط ⋮ أعلى المتصفح ثم "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".</small></div></div>
        <div class="nitem"><i class="bi bi-apple"></i><div><div class="nt">آيفون (سفاري)</div><small>اضغط زرار المشاركة (مربع بسهم لأعلى) ثم "إضافة إلى الشاشة الرئيسية" ثم "إضافة".</small></div></div>
        <div class="nitem"><i class="bi bi-laptop"></i><div><div class="nt">كمبيوتر</div><small>من شريط العنوان اضغط أيقونة التثبيت، أو من قائمة المتصفح "تثبيت سيرنوفا تراك".</small></div></div>
        <button class="btn btn-soft w-100 mt-2" data-close>فهمت</button>`);
    };
    const pf = $("#m-photofile", sh);
    $("#m-photo", sh).onclick = () => pf.click();
    pf.onchange = async () => {
      const f = pf.files && pf.files[0]; if (!f) return;
      try {
        const url = await compressImage(f);
        await savePhoto(url);
        state.rep.photo = url; toast("تم حفظ صورتك", "ok"); close(); openMenu();
      } catch (e) { toast(authErrorText(e) || e.message, "err"); }
    };
    $("#m-out", sh).onclick = async () => { close(); await logout(); };
    $("#m-pin", sh).onclick = () => { close(); openSheet(`<h5 class="fw-bold mb-3">تغيير الرقم السري</h5>
      <input id="p-old" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" class="form-control pin mb-2" placeholder="الرقم الحالي">
      <input id="p-new" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" class="form-control pin mb-2" placeholder="الرقم الجديد (${PIN_LENGTH} أرقام)">
      <div id="p-msg"></div><button class="btn btn-gold w-100" id="p-ok">حفظ</button>`, (s2, c2) => {
      $("#p-ok", s2).onclick = async () => {
        const o = $("#p-old", s2).value, n = $("#p-new", s2).value;
        if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(n)) { $("#p-msg", s2).innerHTML = `<div class="alert alert-danger py-2">الرقم الجديد يجب أن يكون ${PIN_LENGTH} أرقام</div>`; return; }
        try { await changePin(o, n); c2(); toast("تم تغيير الرقم السري", "ok"); } catch (e) { $("#p-msg", s2).innerHTML = `<div class="alert alert-danger py-2">${esc(authErrorText(e))}</div>`; }
      };
    }); };
  });
}
