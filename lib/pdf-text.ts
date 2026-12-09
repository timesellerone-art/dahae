import { extractImages, extractText, getDocumentProxy } from "unpdf";

const HEAD_LIMIT = 9_000;
const TAIL_LIMIT = 6_000;
const TEXT_LIMIT = HEAD_LIMIT + TAIL_LIMIT;
const PAGE_LIMIT = 5;
const PAGE_BYTES = 3_500_000;

export function trimPdfText(text: string): string {
  const clean = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length <= TEXT_LIMIT) return clean;
  return `${clean.slice(0, HEAD_LIMIT)}\n\n…(중간 생략)…\n\n${clean.slice(-TAIL_LIMIT)}`;
}

export async function extractPdfText(base64: string): Promise<string> {
  const binary = Buffer.from(base64, "base64");
  if (binary.length < 8) return "";
  const { text } = await extractText(new Uint8Array(binary), { mergePages: true });
  return trimPdfText(text);
}

export async function extractPdfScanPages(base64: string, limit = PAGE_LIMIT): Promise<{ base64: string; mimeType: string }[]> {
  const binary = new Uint8Array(Buffer.from(base64, "base64"));
  const doc = await getDocumentProxy(binary);
  const total = Math.min(limit, doc.numPages || 0);
  const pages: { base64: string; mimeType: string }[] = [];
  try {
    for (let page = 1; page <= total; page += 1) {
      const found = await extractImages(doc, page, { format: "png" });
      const best = found.reduce<{ data: Uint8Array; area: number } | null>((picked, image) => {
        const area = image.width * image.height;
        if (!picked || area > picked.area) return { data: image.data, area };
        return picked;
      }, null);
      if (!best || best.area < 40_000 || best.data.length < 8_000 || best.data.length > PAGE_BYTES) continue;
      pages.push({ base64: Buffer.from(best.data).toString("base64"), mimeType: "image/png" });
    }
  } finally {
    await (doc as { destroy?: () => Promise<void> | void }).destroy?.();
  }
  return pages;
}
