import { extractText } from "unpdf";

const HEAD_LIMIT = 9_000;
const TAIL_LIMIT = 6_000;
const TEXT_LIMIT = HEAD_LIMIT + TAIL_LIMIT;

export function trimPdfText(text: string): string {
  const clean = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length <= TEXT_LIMIT) return clean;
  return `${clean.slice(0, HEAD_LIMIT)}\n\n…(중간 생략)…\n\n${clean.slice(-TAIL_LIMIT)}`;
}

export async function extractPdfText(base64: string): Promise<string> {
  const binary = Buffer.from(base64, "base64");
  if (binary.length < 8) return "";
  const { text } = await extractText(new Uint8Array(binary), { mergePages: true });
  const merged = Array.isArray(text) ? text.join("\n") : text;
  return trimPdfText(merged || "");
}
