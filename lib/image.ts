const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const CAPTURE_MAX_EDGE = 2048;
const CAPTURE_QUALITY = 0.88;
const CAPTURE_TARGET_BYTES = 1_600_000;

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}

async function canvasJpeg(draw: (context: CanvasRenderingContext2D, width: number, height: number) => void, width: number, height: number, quality: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  draw(context, width, height);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", quality);
  });
  if (!blob) throw new Error("blob");
  return { base64: await blobToBase64(blob), mimeType: "image/jpeg" as const };
}

export async function lightweightGiftJpeg(base64: string, mimeType: string): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  const img = new Image();
  const source = `data:${mimeType || "image/jpeg"};base64,${base64}`;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("image"));
    img.src = source;
  });
  const scale = Math.min(1, 800 / Math.max(1, img.naturalWidth));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  return canvasJpeg((context) => {
    context.drawImage(img, 0, 0, width, height);
  }, width, height, 0.72);
}

function jpegBytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

async function renderJpeg(source: CanvasImageSource, width: number, height: number, maxEdge: number, quality: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  return canvasJpeg((context) => {
    context.drawImage(source, 0, 0, targetWidth, targetHeight);
  }, targetWidth, targetHeight, quality);
}

const SHUTTER_MAX_EDGE = 3072;
const SHUTTER_QUALITY = 0.92;
const SHUTTER_TARGET_BYTES = 3_200_000;

export async function jpegFromSource(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  if (width < 1 || height < 1) throw new Error("empty");
  let edge = CAPTURE_MAX_EDGE;
  let quality = CAPTURE_QUALITY;
  let result = await renderJpeg(source, width, height, edge, quality);
  for (let step = 0; step < 2 && jpegBytes(result.base64) > CAPTURE_TARGET_BYTES; step += 1) {
    quality = Math.max(0.78, quality - 0.06);
    if (step === 1) edge = 1792;
    result = await renderJpeg(source, width, height, edge, quality);
  }
  return result;
}

export async function jpegFromCapture(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  if (width < 1 || height < 1) throw new Error("empty");
  let edge = SHUTTER_MAX_EDGE;
  let quality = SHUTTER_QUALITY;
  let result = await renderJpeg(source, width, height, edge, quality);
  for (let step = 0; step < 2 && jpegBytes(result.base64) > SHUTTER_TARGET_BYTES; step += 1) {
    quality = Math.max(0.86, quality - 0.03);
    if (step === 1) edge = 2560;
    result = await renderJpeg(source, width, height, edge, quality);
  }
  return result;
}

export async function compressCaptureFile(file: File): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file);
  try {
    return await jpegFromSource(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export function isAllowedImageMime(mime: string): boolean {
  return ALLOWED_MIME.has(mime);
}

export async function compressImage(file: File): Promise<{ base64: string; mimeType: string }> {
  const bitmap = await createImageBitmap(file);
  const maxEdge = 1280;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    return await canvasJpeg((context) => {
      context.drawImage(bitmap, 0, 0, width, height);
    }, width, height, 0.82);
  } finally {
    bitmap.close();
  }
}
