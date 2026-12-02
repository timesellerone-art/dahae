const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const CAPTURE_MAX_WIDTH = 1024;
const CAPTURE_QUALITY = 0.8;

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
  draw(context, width, height);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", quality);
  });
  if (!blob) throw new Error("blob");
  return { base64: await blobToBase64(blob), mimeType: "image/jpeg" as const };
}

export async function jpegFromSource(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<{ base64: string; mimeType: "image/jpeg" }> {
  if (width < 1 || height < 1) throw new Error("empty");
  const scale = Math.min(1, CAPTURE_MAX_WIDTH / width);
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  return canvasJpeg((context) => {
    context.drawImage(source, 0, 0, targetWidth, targetHeight);
  }, targetWidth, targetHeight, CAPTURE_QUALITY);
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
