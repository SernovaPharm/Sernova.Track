import { esc, normText } from "./shared-utils.js";

export const doctorPickerHtml = (key, label = "Invitees") => `<fieldset class="doctor-picker" data-doctor-picker="${key}">
  <legend>${label}</legend>
  <label class="visually-hidden" for="${key}-search">Search doctors, pharmacies or areas</label>
  <input class="form-control" id="${key}-search" type="search" autocomplete="off" placeholder="Search name, pharmacy or area…" data-doc-search>
  <div class="doctor-picker-results" data-doc-results></div>
  <div class="doctor-picker-count" role="status" data-doc-count></div>
  <div class="doctor-picker-selected" data-doc-selected></div>
</fieldset>`;

export function mountDoctorPicker(host, doctors, { initialNames = [], limit = 150, onChange = () => {} } = {}) {
  const search = host.querySelector("[data-doc-search]"), result = host.querySelector("[data-doc-results]");
  const count = host.querySelector("[data-doc-count]"), selectedList = host.querySelector("[data-doc-selected]");
  const rows = Array.from(doctors).filter(d => d.id && d.name).sort((a, b) => a.name.localeCompare(b.name)).map((d, key) => ({
    key, name: d.name, area: d.area, search: [d.name, d.area, d.pharmacy, d.facility, d.address].map(normText).join(" ")
  }));
  const selected = new Map();
  for (const name of initialNames) {
    const matches = rows.filter(r => r.name === name);
    const row = matches.length === 1 && !selected.has(matches[0].key) ? matches[0] : { name, key: `saved-${selected.size}` };
    selected.set(row.key, row);
  }
  const values = () => [...selected.values()];
  const renderSelection = () => {
    count.textContent = `${selected.size} selected${selected.size >= limit ? ` · limit ${limit}` : ""}`;
    selectedList.innerHTML = values().map(r => `<button type="button" data-doc-remove="${r.key}" class="doctor-picker-chip" aria-label="Remove ${esc(r.name)}${r.area ? `, ${esc(r.area)}` : ""}">${esc(r.name)}${r.area ? `<small>${esc(r.area)}</small>` : ""}<span aria-hidden="true">×</span></button>`).join("");
    for (const check of result.querySelectorAll("[data-doc-key]")) {
      check.checked = selected.has(Number(check.dataset.docKey));
      check.disabled = !check.checked && selected.size >= limit;
    }
    onChange(values());
  };
  const renderResults = () => {
    const q = normText(search.value), visible = rows.filter(r => !q || r.search.includes(q));
    result.innerHTML = visible.map(r => `<label class="doctor-picker-row"><input type="checkbox" data-doc-key="${r.key}"${selected.has(r.key) ? " checked" : selected.size >= limit ? " disabled" : ""}><span>${esc(r.name)}${r.area ? `<small>${esc(r.area)}</small>` : ""}</span></label>`).join("") || `<p class="doctor-picker-empty">${rows.length ? "No matches" : "No doctors available"}</p>`;
    result.scrollTop = 0;
  };
  search.addEventListener("input", renderResults);
  search.addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); });
  result.addEventListener("change", e => {
    const input = e.target.closest("[data-doc-key]");
    if (!input) return;
    const key = Number(input.dataset.docKey);
    if (input.checked && selected.size < limit) selected.set(key, rows[key]);
    else if (!input.checked) selected.delete(key);
    renderSelection();
  });
  selectedList.addEventListener("click", e => {
    const button = e.target.closest("[data-doc-remove]");
    if (!button) return;
    const key = button.dataset.docRemove;
    selected.delete(key.startsWith("saved-") ? key : Number(key)); renderSelection();
    (selectedList.querySelector("button") || search).focus({ preventScroll: true });
  });
  renderResults(); renderSelection();
  return { values };
}
