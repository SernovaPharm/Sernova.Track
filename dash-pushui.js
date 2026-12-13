// لوحة إشعارات الهاتف: الحالة وتشغيل الإشعارات فقط (من غير عرض رمز الجهاز)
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
    ? t("Notifications are not enabled in this build yet (the notifications key has not been added)")
    : !supported
      ? t("This browser does not support phone notifications. Open the site in Chrome, not inside a WebView app")
      : on ? t("Notifications are on for this device") : t("Allow notifications to get an alert when a message or a plan approval arrives");
  const body = `<div class="${on ? "" : "mb-3"}">${esc(status)}</div>
    ${on ? "" : `<button class="btn btn-gold w-100" id="pk-on" ${!supported || !configured ? "disabled" : ""}><i class="bi bi-bell ms-1"></i> ${t("Turn on phone notifications")}</button>`}`;
  const api = modal(t("Phone notifications"), body, {
    onMount: (wrap) => {
      const b = wrap.querySelector("#pk-on");
      if (b) b.onclick = async () => {
        b.disabled = true;
        try {
          const tk = await enablePush();
          lastToken = tk;
          try { await saveDeviceToken(tk); } catch (e) { console.warn("token save", e); }
          toast(t("Notifications are on for this device"), "ok");
          api.close(); setTimeout(openPushPanel, 350);
        } catch (e) { toast(e.message || String(e), "err", 5000); b.disabled = false; }
      };
    }
  });
}
