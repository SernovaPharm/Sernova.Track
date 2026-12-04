// لوحة إشعارات الهاتف: الحالة، التشغيل، وإظهار رمز الجهاز للاختبار من Firebase Console
import { saveDeviceToken } from "./dash-data.js";
import { pushSupported, pushConfigured, pushPermission, enablePush, existingToken } from "./shared-push.js";
import { modal, toast } from "./dash-ui.js";
import { esc } from "./shared-utils.js";
import { t } from "./shared-i18n.js";

let lastToken = "";

export async function initPush() {
  try { const tk = await existingToken(); if (tk) { lastToken = tk; await saveDeviceToken(tk); } } catch (e) {}
}

export function openPushPanel() {
  const supported = pushSupported(), configured = pushConfigured(), perm = pushPermission();
  const on = supported && configured && perm === "granted" && !!lastToken;
  const status = !configured
    ? t("الإشعارات غير مفعّلة في هذا الإصدار بعد (مفتاح الإشعارات لم يُضف)")
    : !supported
      ? t("هذا المتصفح لا يدعم إشعارات الهاتف. افتح الموقع في Chrome، لا داخل تطبيق WebView")
      : on ? t("الإشعارات تعمل على هذا الجهاز") : t("اسمح بالإشعارات ليصلك تنبيه عند وصول رسالة أو اعتماد خطة");
  const body = `<div class="mb-3">${esc(status)}</div>
    ${on ? `<label class="form-label fw-bold">${t("رمز الجهاز")}</label>
      <div class="d-flex gap-2"><input class="form-control" id="pk-t" readonly value="${esc(lastToken)}">
      <button class="btn btn-soft" id="pk-c">${t("نسخ")}</button></div>
      <small class="text-secondary d-block mt-2">${t("أرسل هذا الرمز للاختبار من Firebase Console")}</small>`
      : `<button class="btn btn-gold w-100" id="pk-on" ${!supported || !configured ? "disabled" : ""}><i class="bi bi-bell ms-1"></i> ${t("تشغيل إشعارات الهاتف")}</button>`}`;
  const api = modal(t("إشعارات الهاتف"), body, {
    onMount: (wrap) => {
      const b = wrap.querySelector("#pk-on");
      if (b) b.onclick = async () => {
        b.disabled = true;
        try {
          const tk = await enablePush();
          lastToken = tk;
          try { await saveDeviceToken(tk); } catch (e) { console.warn("token save", e); }
          toast(t("الإشعارات تعمل على هذا الجهاز"), "ok");
          api.close(); setTimeout(openPushPanel, 350);
        } catch (e) { toast(e.message || String(e), "err", 5000); b.disabled = false; }
      };
      const c = wrap.querySelector("#pk-c");
      if (c) c.onclick = async () => {
        try { await navigator.clipboard.writeText(lastToken); toast(t("تم نسخ رمز الجهاز"), "ok"); } catch (e) { toast("تعذر النسخ", "err"); }
      };
    }
  });
}
