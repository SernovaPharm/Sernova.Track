// هوية الشركة: الاسم والشعار، تُقرأ للجميع ويكتبها المدير (settings/branding)
import { db } from "./shared-firebase-config.js";
import { doc, getDoc, setDoc } from "./shared-fb.js";

export const DEFAULT_BRAND = { name: "PharmaTrack", logo: "" };

export async function loadBranding() {
  try {
    const s = await getDoc(doc(db, "settings", "branding"));
    const d = s.exists() ? s.data() || {} : {};
    return {
      name: typeof d.name === "string" && d.name.trim() ? d.name.trim().slice(0, 60) : DEFAULT_BRAND.name,
      logo: typeof d.logo === "string" && d.logo.startsWith("data:image/") ? d.logo : ""
    };
  } catch (e) { return { ...DEFAULT_BRAND }; }
}

export async function writeBranding(data) {
  const name = (data.name || "").trim().slice(0, 60) || DEFAULT_BRAND.name;
  const logo = typeof data.logo === "string" && data.logo.startsWith("data:image/") ? data.logo : "";
  if (logo.length > 400000) throw new Error("Logo still too large after compression, try a smaller image");
  await setDoc(doc(db, "settings", "branding"), { name, logo }, { merge: true });
  return { name, logo };
}

// يضغط صورة الشعار إلى مربع صغير بخلفية شفافة (PNG)
export function compressLogo(file, size = 180) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = size; c.height = size;
      const x = c.getContext("2d");
      const s = Math.min(size / img.width, size / img.height), wd = img.width * s, hd = img.height * s;
      x.drawImage(img, (size - wd) / 2, (size - hd) / 2, wd, hd);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL("image/png"));
    };
    img.onerror = () => rej(new Error("Could not read image"));
    img.src = URL.createObjectURL(file);
  });
}

// شعار الشركة لو موجود، وإلا أيقونة التطبيق نفسها
export const BRAND_ICON = "./icon-192-v2.png";
export function brandMark(br, cls = "logo") {
  const src = br && br.logo ? br.logo : BRAND_ICON;
  const k = cls.includes("brand-img") ? cls : cls + " brand-img";
  return `<img src="${src}" alt="" class="${k}">`;
}
