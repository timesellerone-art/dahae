import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { buildFallback, buildScamGuide } from "@/lib/fallback";
import { isAllowedImageMime } from "@/lib/image";
import {
  applyLivePlaces,
  buildPlaceResult,
  classifyPlaceQuery,
  findPlaces,
  isPurePlaceQuery,
  locationNeededResult,
  type PlaceKind,
} from "@/lib/pharmacy";
import { buildUserPrompt, SYSTEM_PROMPT } from "@/lib/prompt";
import { notifyLinkedPartner } from "@/lib/alerts";
import { withCommerceActions } from "@/lib/commerce";
import { isAdFreeExempt } from "@/lib/ad-free";
import { assertQuota, logUsage } from "@/lib/quota";
import { looksLikeScam } from "@/lib/safety";
import { parseSolveResult, SOLVE_RESPONSE_SCHEMA, stripDangerousCalls } from "@/lib/solve-schema";
import { cleanDeviceId } from "@/lib/device";
import type { SolveRequestBody, SolveResult } from "@/lib/types";

const MODEL_LIST = "https://generativelanguage.googleapis.com/v1beta/models";
const LIST_CACHE_MS = 10 * 60 * 1000;

type ModelListResponse = {
  models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  nextPageToken?: string;
};

let flashCache: { signature: string; ids: string[]; at: number } | null = null;

function modelId(name: string): string {
  return name.replace(/^models\//, "");
}

function flashRank(id: string): number[] | null {
  if (!/^gemini-/i.test(id) || !/flash/i.test(id)) return null;
  if (/image|tts|live|audio|embed|aqa|robotics|computer/i.test(id)) return null;
  const version = id.match(/gemini-(\d+)(?:\.(\d+))?(?:\.(\d+))?-/i);
  if (!version) return [0, 0, 0, 0, /lite/i.test(id) ? 0 : 1];
  return [
    Number(version[1]),
    Number(version[2] ?? 0),
    Number(version[3] ?? 0),
    /preview|exp/i.test(id) ? 1 : 0,
    /lite/i.test(id) ? 0 : 1,
  ];
}

function newerFlash(left: string, right: string): number {
  const a = flashRank(left) ?? [];
  const b = flashRank(right) ?? [];
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (b[index] ?? 0) - (a[index] ?? 0);
    if (delta) return delta;
  }
  return left.localeCompare(right);
}

function isModelMissing(error: unknown): boolean {
  if (typeof error === "object" && error && "status" in error && Number((error as { status: unknown }).status) === 404) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /not found|NOT_FOUND|\b404\b/i.test(message);
}

async function listFlashModels(apiKey: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page += 1) {
    const url = new URL(MODEL_LIST);
    url.searchParams.set("key", apiKey);
    url.searchParams.set("pageSize", "100");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`모델 목록을 읽지 못했어요. (${response.status})`);
    const data = (await response.json()) as ModelListResponse;
    for (const model of data.models ?? []) {
      const id = modelId(model.name ?? "");
      if (!(model.supportedGenerationMethods ?? []).includes("generateContent")) continue;
      if (!flashRank(id)) continue;
      ids.push(id);
    }
    pageToken = data.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return [...new Set(ids)].sort(newerFlash);
}

async function flashModels(apiKey: string): Promise<string[]> {
  const signature = `${apiKey.length}:${apiKey.slice(-6)}`;
  if (flashCache && flashCache.signature === signature && Date.now() - flashCache.at < LIST_CACHE_MS && flashCache.ids.length > 0) {
    return flashCache.ids;
  }
  const ids = await listFlashModels(apiKey);
  flashCache = { signature, ids, at: Date.now() };
  return ids;
}

function forgetFlashModel(id: string) {
  if (!flashCache) return;
  flashCache.ids = flashCache.ids.filter((item) => item !== id);
}

function pureBase64(value: string): string {
  const marker = "base64,";
  const index = value.indexOf(marker);
  return index >= 0 ? value.slice(index + marker.length) : value;
}

function nounOf(kind: PlaceKind): string {
  if (kind === "pharmacy") return "약국";
  if (kind === "emergency") return "응급실";
  return "병원";
}

function validCoord(lat: unknown, lng: unknown): lat is number {
  return typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90 && typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

async function callGemini(input: {
  apiKey: string;
  models: string[];
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<{ text: string; model: string }> {
  const ai = new GoogleGenAI({ apiKey: input.apiKey });
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: input.prompt },
  ];
  if (input.imageBase64 && input.mimeType) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: pureBase64(input.imageBase64) } });
  }
  const run = (model: string, lean: boolean) =>
    ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.3,
        maxOutputTokens: 1200,
        responseMimeType: "application/json",
        responseSchema: SOLVE_RESPONSE_SCHEMA,
        ...(lean ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    });
  let lastError: unknown;
  for (const model of input.models) {
    try {
      try {
        const response = await run(model, true);
        if (!response.text) throw new Error("empty");
        return { text: response.text, model };
      } catch (error) {
        if (isModelMissing(error)) throw error;
        console.error("gemini lean call failed", error instanceof Error ? error.message : error);
        const response = await run(model, false);
        if (!response.text) throw new Error("empty");
        return { text: response.text, model };
      }
    } catch (error) {
      lastError = error;
      if (!isModelMissing(error)) throw error;
      forgetFlashModel(model);
      console.error("gemini model unavailable", model);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("사용할 Gemini 모델이 없어요.");
}

export async function POST(request: Request) {
  let body: SolveRequestBody;
  try {
    const raw = await request.text();
    if (raw.length > 7_000_000) {
      return NextResponse.json({ error: "내용이 너무 커요. 사진 한 장만 보내 주세요." }, { status: 413 });
    }
    body = JSON.parse(raw) as SolveRequestBody;
  } catch {
    return NextResponse.json({ error: "요청을 읽지 못했어요." }, { status: 400 });
  }

  const text = (body.text ?? "").trim().slice(0, 4000);
  const imageBase64 = body.imageBase64?.replace(/\s/g, "");
  const mimeType = body.imageMimeType || "image/jpeg";
  if (!text && !imageBase64) {
    return NextResponse.json({ error: "말이나 사진, 글 중 하나를 보내 주세요." }, { status: 400 });
  }
  if (imageBase64 && !isAllowedImageMime(mimeType)) {
    return NextResponse.json({ error: "jpeg, png, webp 사진만 볼 수 있어요." }, { status: 400 });
  }
  if (imageBase64 && imageBase64.length > 5_500_000) {
    return NextResponse.json({ error: "사진이 너무 커요. 한 장만 다시 찍어 주세요." }, { status: 413 });
  }

  const deviceId = cleanDeviceId(body.deviceId || request.headers.get("x-device-id"));
  const claimedPlan = request.headers.get("x-dahae-plan");
  const quota = await assertQuota(deviceId, claimedPlan);
  if (!quota.ok) {
    return NextResponse.json(
      { error: quota.message, code: "QUOTA", canReward: quota.canReward, offerGift: quota.offerGift },
      { status: 429 },
    );
  }

  const deliver = async (result: SolveResult, model: string, usedImage: boolean) => {
    const ready = withCommerceActions(result, text);
    if (ready.riskLevel === "DANGER") await notifyLinkedPartner(deviceId, claimedPlan);
    const adFreeExempt = isAdFreeExempt({ hint: body.hintIntent, text, intent: ready.intent });
    await logUsage({ deviceId, intent: ready.intent, hasImage: usedImage, model, adFreeExempt });
    return NextResponse.json(ready);
  };

  const hasImage = Boolean(imageBase64);
  const hintedPlace = body.hintIntent === "PHARMACY_SEARCH" ? "pharmacy" : null;
  const placeKind = hasImage ? null : classifyPlaceQuery(text) || hintedPlace;
  const coords = validCoord(body.lat, body.lng) ? { lat: body.lat as number, lng: body.lng as number } : null;
  const places = placeKind && coords ? await findPlaces(placeKind, coords.lat, coords.lng) : null;

  if (placeKind && isPurePlaceQuery(text || "지금 문 연 약국 찾아줘", placeKind)) {
    const live = places ? buildPlaceResult(placeKind, places) : locationNeededResult(placeKind);
    return deliver(live, "live-place", false);
  }

  const guide = () =>
    buildFallback({
      text,
      hasImage,
      hintIntent: body.hintIntent,
      placeKind,
      places,
    });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return deliver(guide(), "guide", hasImage);
  }

  try {
    const models = await flashModels(apiKey);
    if (models.length === 0) throw new Error("generateContent를 지원하는 flash 모델이 없어요.");
    const { text: raw, model } = await callGemini({
      apiKey,
      models,
      prompt: buildUserPrompt(
        text,
        places?.status === "OK" ? places.places : null,
        placeKind ? nounOf(placeKind) : null,
        body.hintIntent,
      ),
      imageBase64,
      mimeType: hasImage ? mimeType : undefined,
    });
    const parsed = parseSolveResult(raw);
    if (!parsed) throw new Error("invalid json");
    let result: SolveResult = stripDangerousCalls({ ...parsed, source: "gemini", model }, text);
    if (result.intent === "COPYWRITING" && looksLikeScam(text)) {
      result = buildScamGuide(text, true);
    } else if (placeKind && places) {
      result = applyLivePlaces(result, placeKind, places);
      result.model = model;
    }
    if (result.actions.length === 0 && result.riskLevel !== "DANGER" && result.displayBody) {
      result.actions = [{ type: "COPY_TEXT", label: "내용 복사", payload: result.displayBody.slice(0, 1000) }];
    }
    return deliver(result, model, hasImage);
  } catch (error) {
    console.error("solve failed", error instanceof Error ? error.message : error);
    const fallback = guide();
    fallback.displayBody = `${fallback.displayBody}\n\n연결이 잠시 불안정해서 기본 안내로 답했어요.`;
    return deliver(fallback, "guide", hasImage);
  }
}
