// نافذة Install the app: تظهر فقط لو التطبيق غير mثبّت. لو اتثبّت mا تظهرش,  ولو اdoneسح وفتح الرابط تظهر تاني.
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: window-controls-overlay)").matches || window.navigator.standalone === true;
let evt = null, bar = null, installedNow = false;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
// جوه الـAPK التطبيق مثبّت خلاص: مفيش دعوة تثبيت خالص
export const inApp = () => /SernovaTrack\//.test(navigator.userAgent) || /;\s*wv\)/.test(navigator.userAgent) || !!window.AndroidNative;
const isAndroidOrDesktopChromium = () => "onbeforeinstallprompt" in window;

function css() {
  if (document.getElementById("inst-css")) return;
  const s = document.createElement("style"); s.id = "inst-css";
  s.textContent = `#inst-bar{position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:300;background:#0B1F3A;color:#fff;border-radius:16px;padding:12px 14px;display:flex;align-items:center;gap:10px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:inherit;direction:ltr;max-width:520px;margin:0 auto}
#inst-bar .t{flex:1;font-size:.9rem;line-height:1.5}#inst-bar b{display:block;font-size:.98rem}
#inst-bar button{border:0;border-radius:10px;padding:9px 14px;font-weight:700;font-family:inherit}
#inst-bar .go{background:#C9A24B;color:#0B1F3A}#inst-bar .x{background:transparent;color:#cbd5e1;padding:6px 8px;font-size:1.1rem}`;
  document.head.appendChild(s);
}
function hide() { if (bar) { bar.remove(); bar = null; } }
function show() {
  if (bar || installedNow || standalone() || inApp()) return;
  if (sessionStorage.getItem("inst-dismissed") === "1") return;
  css();
  bar = document.createElement("div"); bar.id = "inst-bar";
  const ios = !evt;
  bar.innerHTML = `<div class="t"><b>Install the app on your phone</b>${ios ? "From the browser share button choose Add to Home Screen." : "Opens fast from the home screen like any app."}</div>${ios ? "" : '<button class="go" id="inst-go">Install</button>'}<button class="x" id="inst-x" aria-label="Close">✕</button>`;
  document.body.appendChild(bar);
  if (document.querySelector(".bnav")) bar.style.bottom = "calc(86px + env(safe-area-inset-bottom))";
  bar.querySelector("#inst-x").onclick = () => { sessionStorage.setItem("inst-dismissed", "1"); hide(); };
  const go = bar.querySelector("#inst-go");
  if (go) go.onclick = async () => {
    const e = evt; if (!e) return; evt = null; hide();
    try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === "accepted") installedNow = true; } catch (x) {}
  };
}
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); evt = e; if (!standalone()) show(); });
window.addEventListener("appinstalled", () => { installedNow = true; evt = null; hide(); });
window.matchMedia("(display-mode: standalone)").addEventListener?.("change", e => { if (e.matches) hide(); });
export function getInstallEvent() { return evt; }
export function clearInstallEvent() { evt = null; }
// iOS mا فيهوش حدث Install: نعرض التعليmات mرة لو mش mثبّت
if (isIOS && !standalone()) window.addEventListener("load", () => setTimeout(show, 1500));
