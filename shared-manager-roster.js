import { esc } from "./shared-utils.js";

export const MANAGER_DIRECTORY = "managerDirectory";
const roleOf = p => String(p.role || "").trim().toLowerCase();
const cleanName = v => typeof v === "string" ? v.normalize("NFKC").trim().replace(/\s+/g, " ") : "";
export const managerNameKey = v => cleanName(v).toLowerCase().replace(/[\s\-‐‑‒–]+/g, "");
const activeLabels = new Set(["active", "enabled", "current"]);
export function isCurrentManager(p) {
  if (!p || !["manager", "supervisor"].includes(roleOf(p))) return false;
  if ([p.active, p.isActive, p.enabled, p.isEnabled].includes(false) || [p.disabled, p.isDisabled, p.deleted, p.isDeleted, p.archived, p.demo, p.isDemo, p.test, p.isTest].includes(true) || p.deletedAt || p.archivedAt || p.disabledAt || p.suspendedAt) return false;
  const status = String(p.status ?? "").trim().toLowerCase();
  // Older official profiles have no status field. An explicit non-active status always overrides.
  return !status || activeLabels.has(status);
}
const ms = value => (value?.toMillis?.() ?? (typeof value === "number" ? value : Date.parse(value || ""))) || 0;
export function currentManagerProfiles(profiles) {
  const aliases = p => [p.uid && `uid:${p.uid}`, p.personId && `person:${p.personId}`, typeof p.email === "string" && p.email.trim() && `email:${p.email.trim().toLowerCase()}`, `name:${managerNameKey(p.name)}`].filter(Boolean);
  const candidates = profiles.filter(isCurrentManager).map(p => ({ ...p, name: cleanName(p.name) })).filter(p => p.uid && p.name.length > 0 && p.name.length <= 120);
  const explicit = p => activeLabels.has(String(p.status ?? "").trim().toLowerCase()) || p.active === true || p.enabled === true;
  candidates.sort((a, b) => Number(explicit(b)) - Number(explicit(a)) || Math.max(ms(b.updatedAt), ms(b.createdAt)) - Math.max(ms(a.updatedAt), ms(a.createdAt)) || a.uid.localeCompare(b.uid));
  const groups = [];
  for (const row of candidates) {
    const keys = aliases(row), matching = groups.filter(g => keys.some(k => g.keys.has(k)));
    if (!matching.length) { groups.push({ row, keys: new Set(keys) }); continue; }
    const keep = matching[0]; keys.forEach(k => keep.keys.add(k));
    for (const g of matching.slice(1)) { g.keys.forEach(k => keep.keys.add(k)); groups.splice(groups.indexOf(g), 1); }
  }
  return groups.map(g => g.row).sort((a, b) => a.name.localeCompare(b.name));
}
export async function managerDirectoryId(uid) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`sernova-manager:${uid}`));
  return Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function directoryRecord(profile) {
  const name = cleanName(profile?.name);
  if (!isCurrentManager(profile) || !profile.uid || !name || name.length > 120) return null;
  const id = await managerDirectoryId(profile.uid);
  return { id, name, role: roleOf(profile), area: cleanName(profile.area).slice(0, 120), active: true };
}
export function readManagerDirectory(snapshot) {
  if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return null;
  const names = new Set();
  return snapshot.docs.map(d => d.data()).filter(r => r.active === true && typeof r.name === "string" && !!managerNameKey(r.name))
    .sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .filter(r => { const key = managerNameKey(r.name); if (names.has(key)) return false; names.add(key); return true; });
}
export const managerValue = row => row.id || managerNameKey(row.name);
export const managerOfVisit = (row, visit) => {
  if (!row || !visit) return false;
  if (row.id && visit.withManagerId) return row.id === visit.withManagerId;
  return managerNameKey(row.name) === managerNameKey(visit.withManager);
};
export function managerOptions(roster, current = "") {
  return `<option value="">All accompanying managers</option>${roster.map(m => {
    const value = managerValue(m); return `<option value="${esc(value)}" ${value === current ? "selected" : ""}>${esc(m.name)}</option>`;
  }).join("")}`;
}

export const productNameKey = v => cleanName(v).toLowerCase().replace(/\s+/g, "");
export function currentProducts(rows) {
  const candidates = rows.filter(p => isCurrentManager({ ...p, role: "manager" })).map(p => ({ ...p, name: cleanName(p.name) })).filter(p => p.name && p.name.length <= 80);
  candidates.sort((a, b) => {
    const active = p => activeLabels.has(String(p.status ?? "").trim().toLowerCase()) || p.active === true || p.enabled === true;
    return Number(active(b)) - Number(active(a)) || Math.max(ms(b.updatedAt), ms(b.createdAt)) - Math.max(ms(a.updatedAt), ms(a.createdAt)) || String(a.id).localeCompare(String(b.id));
  });
  const seen = new Set();
  return candidates.filter(p => { const key = productNameKey(p.name); if (seen.has(key)) return false; seen.add(key); return true; }).sort((a, b) => a.name.localeCompare(b.name));
}
