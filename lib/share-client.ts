import { compressImage } from "@/lib/image";

export type SharedPayload = {
  title?: string;
  text?: string;
  url?: string;
  imageBase64?: string;
  imageMimeType?: string;
};

export function sharedText(payload: SharedPayload): string {
  return [payload.title ? `제목: ${payload.title}` : "", payload.text ?? "", payload.url ? `링크: ${payload.url}` : ""]
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);
}

export async function readPendingShare(): Promise<SharedPayload | null> {
  const raw = sessionStorage.getItem("dahae-share");
  if (raw) {
    sessionStorage.removeItem("dahae-share");
    try {
      return JSON.parse(raw) as SharedPayload;
    } catch {
      return null;
    }
  }
  const flag = new URLSearchParams(window.location.search).get("share");
  if (flag !== "1" || !("caches" in window)) return null;
  if (sessionStorage.getItem("dahae-share-lock") === "1") return null;
  sessionStorage.setItem("dahae-share-lock", "1");
  const cache = await caches.open("dahae-share");
  const metaResponse = await cache.match("/share-pending.json");
  if (!metaResponse) {
    sessionStorage.removeItem("dahae-share-lock");
    window.history.replaceState({}, "", "/");
    return null;
  }
  const meta = (await metaResponse.json()) as SharedPayload;
  await cache.delete("/share-pending.json");
  const imageResponse = await cache.match("/share-pending-image");
  if (imageResponse) {
    const blob = await imageResponse.blob();
    await cache.delete("/share-pending-image");
    if (blob.size > 0) {
      try {
        const file = new File([blob], "share.jpg", { type: blob.type || "image/jpeg" });
        const compressed = await compressImage(file);
        meta.imageBase64 = compressed.base64;
        meta.imageMimeType = compressed.mimeType;
      } catch {
        // 글을 함께 받았으면 글만 먼저 본다.
      }
    }
  }
  window.history.replaceState({}, "", "/");
  return meta;
}
