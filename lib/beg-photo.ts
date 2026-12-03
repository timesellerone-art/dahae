type BegPhoto = { base64: string; mimeType: string };

let current: BegPhoto | null = null;

export function rememberBegPhoto(base64: string, mimeType: string) {
  current = { base64, mimeType: mimeType || "image/jpeg" };
}

export function clearBegPhoto() {
  current = null;
}

export function currentBegPhoto(): BegPhoto | null {
  return current;
}
