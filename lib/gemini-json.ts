import { GoogleGenAI } from "@google/genai";

const MODELS = ["gemini-3-flash-preview", "gemini-3-flash", "gemini-2.5-flash", "gemini-2.0-flash"];
let preferred: string | null = null;

function statusOf(error: unknown): number | null {
  if (typeof error === "object" && error && "status" in error) {
    const status = Number((error as { status: unknown }).status);
    if (Number.isFinite(status)) return status;
  }
  const message = error instanceof Error ? error.message : String(error);
  const matched = message.match(/\b(400|404|429|500|503)\b/);
  return matched ? Number(matched[1]) : null;
}

export function parseModelJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/[\[{][\s\S]*[\]}]/);
    if (!match) throw new Error("json");
    return JSON.parse(match[0]);
  }
}

export async function generateJson(input: {
  apiKey: string;
  prompt: string;
  images?: { mimeType: string; data: string }[];
  maxOutputTokens?: number;
  timeoutMs?: number;
  schema?: object;
}): Promise<unknown> {
  const ai = new GoogleGenAI({ apiKey: input.apiKey, apiVersion: "v1beta" });
  const order = preferred ? [preferred, ...MODELS.filter((model) => model !== preferred)] : MODELS;
  let lastError: unknown = new Error("gemini");
  for (const model of order) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: input.prompt }];
        for (const image of input.images ?? []) parts.push({ inlineData: image });
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            temperature: 0,
            maxOutputTokens: input.maxOutputTokens ?? 8192,
            responseMimeType: "application/json",
            responseSchema: input.schema,
            abortSignal: AbortSignal.timeout(input.timeoutMs ?? 90000),
          },
        });
        const text = response.text?.trim();
        if (!text) throw new Error("empty");
        preferred = model;
        return parseModelJson(text);
      } catch (error) {
        lastError = error;
        const status = statusOf(error);
        if (status === 404) break;
        if (status === 429 || status === 500 || status === 503) {
          await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
          continue;
        }
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          continue;
        }
        break;
      }
    }
  }
  throw lastError;
}
