import { db } from "./shared-firebase-config.js";
import { collection, getDocs, query, where } from "./shared-fb.js";

export const REQUEST_COLLECTION = "employeeRequests";
// مطابقة لأنواع الإجازات في ورق البشمهندس بالحرف
export const LEAVE_TYPES = ["Annual", "Emergency", "Sick", "Public", "Unpaid", "Instead of…"];
export const TIME_TYPES = ["AV action", "RTD", "Meeting", "Training", "Conference", "Travel", "Office work", "Health Day", "SAM", "Field work", "Other"];
export const EXPENSE_TYPES = ["Meal", "Public Transport", "Fuel", "Parking", "Accommodation", "Phone / Internet", "Sample delivery", "Misc."];
export const REQUEST_TYPES = ["AV action", "Conference Participation", "SAM", "Engagement", "ROI activity"];
export const EVENT_TYPES = ["RTD", "Local SA", "International SA"];
export const MAX_REQUEST_FILES = 3, MAX_REQUEST_FILE = 225 * 1024;

/* ---------- نقاط مصروف العربية ---------- */
// الـAPK بيبعت fromLat/fromLng/toLat/toLng كأرقام، والويب بيحفظ النقطة كنص "lat, lng".
// الدالة دي بتقرا الشكلين، وبترجّع null لو النقطة مش موجودة أو غلط.
const valid = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
export function pointOf(value) {
  if (value == null) return null;
  if (typeof value === "object" && valid(Number(value.lat), Number(value.lng))) return { lat: Number(value.lat), lng: Number(value.lng) };
  const parts = String(value).split(",");
  if (parts.length !== 2) return null;
  const lat = Number(parts[0].trim()), lng = Number(parts[1].trim());
  return valid(lat, lng) ? { lat, lng } : null;
}
export function carPoints(rec) {
  if (!rec) return { from: null, to: null };
  const from = valid(Number(rec.fromLat), Number(rec.fromLng)) ? { lat: Number(rec.fromLat), lng: Number(rec.fromLng) } : pointOf(rec.from);
  const to = valid(Number(rec.toLat), Number(rec.toLng)) ? { lat: Number(rec.toLat), lng: Number(rec.toLng) } : pointOf(rec.to);
  return { from, to };
}

export async function managerRequestRows(kind, legacyCollection = "settings") {
  const read = async source => {
    const result = await getDocs(query(collection(db, source), where("kind", "==", kind)));
    return result.docs.map(d => ({ ...d.data(), id: d.id, source, rowKey: `${source}/${d.id}` }));
  };
  return (await Promise.all([read(legacyCollection), read(REQUEST_COLLECTION)])).flat();
}

async function shrinkPhoto(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error("Choose a photo smaller than 25 MB before compression.");
  const url = URL.createObjectURL(file);
  let image;
  try {
    image = await new Promise((resolve, reject) => {
      const img = new Image(); img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("This image cannot be opened. Try a JPEG, PNG or WebP photo."));
      img.src = url;
    });
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { alpha: false });
    let size = Math.min(1600, Math.max(image.naturalWidth, image.naturalHeight));
    while (size >= 300) {
      const factor = size / Math.max(image.naturalWidth, image.naturalHeight);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * factor)); canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [.88, .76, .63, .52]) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size <= MAX_REQUEST_FILE) return { file: blob, name: `${file.name.replace(/\.[^.]*$/, "").slice(0, 145)}.jpg` };
      }
      size = Math.floor(size * .82);
    }
    throw new Error("This photo is still too large after compression. Choose a smaller image.");
  } finally { URL.revokeObjectURL(url); }
}
export async function readRequestFiles(input) {
  const files = Array.from(input.files);
  if (files.length > MAX_REQUEST_FILES) throw new Error("Choose up to 3 attachments.");
  const result = [];
  for (const original of files) {
    const pic = /^image\/(?:jpeg|png|webp|heic|heif|bmp)$/i.test(original.type) || /\.(?:jpe?g|png|webp|heic|heif|bmp)$/i.test(original.name);
    const { file, name } = pic ? await shrinkPhoto(original) : { file: original, name: original.name.slice(0, 150) };
    if (file.size > MAX_REQUEST_FILE) throw new Error("PDF and document files must be 225 KiB or smaller.");
    const type = /^[a-z0-9.+/-]+$/i.test(file.type || "") ? file.type : "application/octet-stream";
    // v2.70 (أمني): صور أو PDF فقط — مفيش أي نوع تاني يترفع
    if (!pic && type !== "application/pdf") throw new Error("Attachments must be a photo (JPG, PNG, WebP) or a PDF.");
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("An attachment could not be read."));
      reader.readAsDataURL(file.slice(0, file.size, type));
    });
    result.push({ name, type, size: file.size, data });
  }
  return result;
}
