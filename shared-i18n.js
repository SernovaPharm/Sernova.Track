// اللغة: إنجليزي فقط. مفيش مبدّل لغة ومفيش وضع عربي ومفيش قراءة أو حفظ لغة في المتصفح.
// كل نصوص الواجهة إنجليزية في الكود نفسه. الدوال هنا محفوظة عشان باقي الملفات بتستوردها،
// وبترجع النص زي ما هو. أسماء الأطباء/المناديب/المنتجات بيانات المستخدم وبتتعرض زي ما اتكتبت.
export const getLang = () => "en";
export const isEn = () => true;
export const dateLoc = () => "en-GB";

const listeners = new Set();
export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function t(s) { return s; }
export const tExact = t;

export function setLang() {}
export function forceLang() { applyDir(); }

export function applyDir() {
  const root = document.documentElement;
  root.setAttribute("dir", "ltr");
  root.setAttribute("lang", "en");
  const link = [...document.querySelectorAll('link[href*="bootstrap"]')]
    .find((x) => /bootstrap(\.rtl)?\.min\.css/.test(x.href));
  if (link && !link.href.endsWith("bootstrap.min.css")) link.href = link.href.replace(/bootstrap(\.rtl)?\.min\.css/, "bootstrap.min.css");
}

export function translateTree() {}
export function restoreTree() {}
export function registerNames() {}
export function isNameText() { return false; }
export function langSegHtml() { return ""; }
export function bindLangSeg() {}
