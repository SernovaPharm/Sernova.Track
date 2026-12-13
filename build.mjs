// بيلد النسخة: رقم واحد في version.json، وبيتكتب منه في sw.js و shared-build.js.
// الاستخدام: node build.mjs            (يظبط الملفات ويطابقها)
//            node build.mjs 2.38       (يغيّر الرقم لكل الملفات مرة واحدة)
// أي عدم تطابق بيوقف البيلد بكود خروج 1.
import fs from "node:fs";

const vfile = "version.json";
const ver = JSON.parse(fs.readFileSync(vfile, "utf8"));
const next = process.argv[2];
const v = next || ver.v || ver.build || ver.version;

if (!/^\d+\.\d+$/.test(String(v))) {
  console.error(`BUILD FAILED: version "${v}" is not in the form X.Y`);
  process.exit(1);
}

fs.writeFileSync(vfile, JSON.stringify({ v, build: v, version: v }, null, 2) + "\n");

const swPath = "sw.js";
let sw = fs.readFileSync(swPath, "utf8");
if (!/const VERSION = "pt-sernova-v[^"]+";/.test(sw)) {
  console.error("BUILD FAILED: sw.js has no VERSION line");
  process.exit(1);
}
sw = sw.replace(/const VERSION = "pt-sernova-v[^"]+";/, `const VERSION = "pt-sernova-v${v}";`);
fs.writeFileSync(swPath, sw);

const bPath = "shared-build.js";
let b = fs.readFileSync(bPath, "utf8");
b = b.replace(/export const APP_BUILD = "[^"]*";/, `export const APP_BUILD = "${v}";`);
fs.writeFileSync(bPath, b);

// تحقق نهائي: الثلاثة لازم يكونوا نفس الرقم
const checks = [];
const vj = JSON.parse(fs.readFileSync(vfile, "utf8"));
["v", "build", "version"].forEach((k) => checks.push([`version.json ${k}`, String(vj[k]), v]));
checks.push(["sw.js VERSION", (fs.readFileSync(swPath, "utf8").match(/const VERSION = "pt-sernova-v([^"]+)";/) || [])[1], v]);
checks.push(["shared-build.js APP_BUILD", (fs.readFileSync(bPath, "utf8").match(/export const APP_BUILD = "([^"]*)";/) || [])[1], v]);

let bad = 0;
for (const [what, got, want] of checks) {
  if (got !== want) { console.error(`BUILD FAILED: ${what} = "${got}", expected "${want}"`); bad++; }
}
if (bad) process.exit(1);
console.log(`BUILD OK: version.json, sw.js and shared-build.js are all ${v}`);
