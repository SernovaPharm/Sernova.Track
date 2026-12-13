// حركة اسم التطبيق في تاب المتصفح: الاسم بيمشي بحركة ناعمة، وبيرجع ثابت لما المستخدم
// يخرج من التاب. لو الجهاز مفعّل prefers-reduced-motion الاسم يفضل ثابت.
export const APP_TITLE = "Sernova Track Dashboard";

export function initTitleAnim() {
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.title = APP_TITLE;
  if (reduce) return;

  const text = APP_TITLE + "   ";
  let i = 0, timer = null;
  const step = () => { document.title = text.slice(i) + text.slice(0, i); i = (i + 1) % text.length; };
  const start = () => { if (timer) return; step(); timer = setInterval(step, 420); };
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } document.title = APP_TITLE; };

  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  window.addEventListener("focus", start);
  window.addEventListener("blur", stop);
  start();
}
