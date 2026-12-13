import { db } from "./shared-firebase-config.js";
import { doc, onSnapshot, setDoc } from "./shared-fb.js";

// Public branding document: navigation flags contain no account or employee data.
export const SECTION_FLAGS = [
  ["b-visits", "Visits Log / Today & History"], ["b-plans", "Visits Plans"], ["doctors", "Doctors"],
  ["b-leaves", "Leaves"], ["b-timeoff", "Time Off Territory"], ["b-expenses", "Expenses"],
  ["b-car", "Car Expenses"], ["b-requests", "Customer Request"], ["b-events", "Events"],
];
const keys = new Set(SECTION_FLAGS.map(([key]) => key));
const clean = source => Object.fromEntries(SECTION_FLAGS.map(([key]) => [key, source?.[key] !== false]));
let flags = clean(null), started = false;
const subscribers = new Set();
export function sectionEnabled(key) { return !keys.has(key) || flags[key] !== false; }
export function watchSections(fn) {
  subscribers.add(fn);
  if (!started) {
    started = true;
    onSnapshot(doc(db, "settings", "branding"), snapshot => {
      const next = clean(snapshot.data()?.enabledSections);
      if (JSON.stringify(flags) === JSON.stringify(next)) return;
      flags = next;
      for (const update of subscribers) update();
    }, e => console.warn("Section settings could not be refreshed", e));
  }
  return () => subscribers.delete(fn);
}
export async function saveSections(source) {
  await setDoc(doc(db, "settings", "branding"), { enabledSections: clean(source) }, { merge: true });
}
