// ===== تحديد الكل / تحديد مجموعة وحذفهم مرة واحدة (إنجليزي، أعلى كل جدول) =====
export const bulkBar = () => `<div class="bulk-bar">
  <label class="bulk-all-w"><input type="checkbox" class="bulk-all"><span>Select all</span></label>
  <button type="button" class="btn btn-soft btn-sm text-danger bulk-del" disabled><i class="bi bi-trash ms-1"></i> Delete selected</button>
  <span class="small text-secondary bulk-n"></span></div>`;

export const bulkCell = (id) => `<td class="bulk-td"><input type="checkbox" class="bulk-row" value="${id}"></td>`;

export function wireBulk(host, onDelete) {
  const all = host.querySelector(".bulk-all");
  const del = host.querySelector(".bulk-del");
  const nEl = host.querySelector(".bulk-n");
  const boxes = () => [...host.querySelectorAll("tbody input.bulk-row")];
  const shown = (b) => { const tr = b.closest("tr"); return tr && tr.style.display !== "none"; };
  const sync = () => {
    const picked = boxes().filter((b) => b.checked);
    const vis = boxes().filter(shown);
    if (del) {
      del.disabled = !picked.length;
      del.innerHTML = `<i class="bi bi-trash ms-1"></i> Delete selected${picked.length ? ` (${picked.length})` : ""}`;
    }
    if (all) all.checked = vis.length > 0 && vis.every((b) => b.checked);
    if (nEl) nEl.textContent = picked.length ? `${picked.length} selected` : "";
  };
  if (all) all.onchange = () => { boxes().forEach((b) => { if (shown(b)) b.checked = all.checked; }); sync(); };
  boxes().forEach((b) => { b.onchange = sync; });
  if (del) del.onclick = async () => { const picked = boxes().filter((b) => b.checked).map((b) => b.value); if (!picked.length) return; del.disabled = true; await onDelete(picked); };
  sync();
  return sync;
}
