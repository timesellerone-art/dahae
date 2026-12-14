import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { buildFallback, buildScamGuide } from "@/lib/fallback";
import { isAllowedImageMime } from "@/lib/image";
import {
  applyLivePlaces,
  buildPlaceResult,
  classifyPlaceQueries,
  findPlaces,
  isPurePlaceQuery,
  locationNeededResult,
  mergePlaceResults,
  type PlaceKind,
} from "@/lib/pharmacy";
import { lookupPublicData } from "@/lib/public-data";
import { questionNeedsPlace, runAdviceAgent } from "@/lib/advice-agent";
import { resolveAdviceArea } from "@/lib/geo";
import { buildUserPrompt, SYSTEM_PROMPT } from "@/lib/prompt";
import { parseUserProfile, profileForRequest, profileInstruction } from "@/lib/user-profile";
import { classifyReplyLane } from "@/lib/reply-lane";
import { notifyLinkedPartner } from "@/lib/alerts";
import { BLURRY_COPY, NEED_PHOTO_COPY, documentAffiliateOffers, isCpaCategory, isShoppingCategory, normalizeCategory, resolveActionMode } from "@/lib/affiliate";
import { extractPdfText } from "@/lib/pdf-text";
import { countRiskPoints, maskPersonalIds } from "@/lib/privacy";
import { resolvePlan } from "@/lib/billing";
import { UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import { allowsVideoShopping, pickProductKeyword, resolveButtons, videoOnlyAsk } from "@/lib/product-recommend";
import { withCommerceActions } from "@/lib/commerce";
import { isAdFreeExempt } from "@/lib/ad-free";
import { assertQuota, describeQuota, documentPreviewOnly, logUsage } from "@/lib/quota";
import { looksLikeScam } from "@/lib/safety";
import { parseSolveResult, SOLVE_RESPONSE_SCHEMA, stripDangerousCalls } from "@/lib/solve-schema";
import { cleanDeviceId } from "@/lib/device";
import type { ActionMode, SolveCategory, SolveRequestBody, SolveResult } from "@/lib/types";

const recentSolve = new Map<string, { at: number; key: string }>();

function repeatedSolve(deviceId: string, key: string): boolean {
  const now = Date.now();
  const id = deviceId || "anon";
  const prev = recentSolve.get(id);
  if (prev && prev.key === key && now - prev.at < 10_000) return true;
  recentSolve.set(id, { at: now, key });
  if (recentSolve.size > 2000) {
    for (const [savedId, row] of recentSolve) {
      if (now - row.at > 10_000) recentSolve.delete(savedId);
    }
  }
  return false;
}

const MODEL_LIST = "https://generativelanguage.googleapis.com/v1beta/models";
const LIST_CACHE_MS = 60 * 60 * 1000;
const GEMINI_TIMEOUT_MS = 3500;
const MODEL_ATTEMPTS = 2;
const DEDICATED_MODEL = /tts|image|audio|embedding/i;

type ModelListResponse = {
  models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  nextPageToken?: string;
};

type AttemptFailure = {
  model: string;
  status: number | null;
  body: string;
};

let flashCache: { signature: string; ids: string[]; at: number } | null = null;

function modelId(name: string): string {
  return name.replace(/^models\//, "");
}

function flashRank(id: string): number[] | null {
  if (!/flash/i.test(id) || DEDICATED_MODEL.test(id)) return null;
  const version = id.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  const lite = /lite/i.test(id) ? 1 : 0;
  const preview = /preview|exp/i.test(id) ? 1 : 0;
  if (!version) return [lite, 0, 0, 0, preview];
  return [lite, Number(version[1]), Number(version[2] ?? 0), Number(version[3] ?? 0), preview];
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

function errorStatus(error: unknown): number | null {
  if (typeof error === "object" && error && "status" in error) {
    const status = Number((error as { status: unknown }).status);
    if (Number.isFinite(status)) return status;
  }
  const message = error instanceof Error ? error.message : String(error);
  const matched = message.match(/\b(400|404|429|500|503)\b/);
  return matched ? Number(matched[1]) : null;
}

function errorBody(error: unknown): string {
  if (typeof error === "object" && error && "error" in error) {
    try {
      return JSON.stringify((error as { error: unknown }).error);
    } catch {
      return String((error as { error: unknown }).error);
    }
  }
  return error instanceof Error ? error.message : String(error);
}

async function listFlashModels(apiKey: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page += 1) {
    const url = pageToken
      ? `${MODEL_LIST}?key=${encodeURIComponent(apiKey)}&pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
      : `${MODEL_LIST}?key=${encodeURIComponent(apiKey)}&pageSize=100`;
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) {
      const body = await response.text();
      const error = new Error(body || response.statusText);
      (error as Error & { status: number }).status = response.status;
      throw error;
    }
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

function inlineImage(value: string, fallbackMime: string): { mimeType: string; data: string } {
  const matched = value.match(/^data:(image\/[-+.\w]+);base64,([\s\S]*)$/i);
  if (!matched) return { mimeType: fallbackMime, data: value };
  return { mimeType: matched[1], data: matched[2] };
}

function nounOf(kind: PlaceKind): string {
  if (kind === "pharmacy") return "약국";
  if (kind === "emergency") return "응급실";
  return "병원";
}

function validCoord(lat: unknown, lng: unknown): lat is number {
  return typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90 && typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

function preferModel(apiKey: string, model: string) {
  const signature = `${apiKey.length}:${apiKey.slice(-6)}`;
  if (!flashCache || flashCache.signature !== signature) return;
  flashCache.ids = [model, ...flashCache.ids.filter((id) => id !== model)];
}

async function callGemini(input: {
  apiKey: string;
  models: string[];
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
  attempts: AttemptFailure[];
  plain?: boolean;
  timeoutMs?: number;
  maxOutputTokens?: number;
  systemInstruction?: string;
}): Promise<{ text: string; model: string }> {
  const ai = new GoogleGenAI({ apiKey: input.apiKey, apiVersion: "v1beta" });
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: input.prompt },
  ];
  if (input.imageBase64 && input.mimeType) {
    parts.push({ inlineData: inlineImage(input.imageBase64, input.mimeType) });
  }
  const models = input.models.slice(0, MODEL_ATTEMPTS);
  let lastError: unknown = new Error("사용할 Gemini 모델이 없어요.");
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: input.plain
          ? {
              systemInstruction: "사진과 글에서 약 이름, 상품명, 장소, 기관명만 한 줄로 적으세요. 없으면 없음이라고만 적으세요.",
              temperature: 0,
              maxOutputTokens: 80,
              abortSignal: AbortSignal.timeout(input.timeoutMs ?? 4000),
            }
          : {
              systemInstruction: input.systemInstruction ?? SYSTEM_PROMPT,
              temperature: 0.3,
              maxOutputTokens: input.maxOutputTokens ?? 1200,
              responseMimeType: "application/json",
              responseSchema: SOLVE_RESPONSE_SCHEMA,
              abortSignal: AbortSignal.timeout(input.timeoutMs ?? GEMINI_TIMEOUT_MS),
            },
      });
      const text = response.text?.trim();
      if (!text) throw new Error("empty");
      return { text, model };
    } catch (error) {
      input.attempts.push({ model, status: errorStatus(error), body: errorBody(error) });
      lastError = error;
    }
  }
  throw lastError;
}

function applySituation(result: SolveResult, category: SolveCategory, mode: ActionMode, userQuery: string): SolveResult & { userQuery: string } {
  let displayBody = result.displayBody;
  let summarySpeech = result.summarySpeech;
  if (mode === "need_photo") {
    displayBody = NEED_PHOTO_COPY;
    summarySpeech = NEED_PHOTO_COPY;
  } else if (mode === "blurry_photo") {
    displayBody = BLURRY_COPY;
    summarySpeech = BLURRY_COPY;
  }
  const shopping = isShoppingCategory(category) && mode !== "need_photo" && mode !== "blurry_photo";
  const isolated = category === "smishing_guard" || category === "general";
  const copyable =
    (category === "pharmacy_otc" && mode !== "need_photo" && mode !== "blurry_photo") ||
    (isCpaCategory(category) && mode === "doc_analyzed") ||
    (isolated && mode === "draft_copy");
  if (!shopping) {
    displayBody = displayBody.replace(/\n{3,}/g, "\n\n").trim();
  }
  let actions = result.actions.filter((action) => {
    const commerce = action.type === "ITEM_BEG_SHARE" || /사달라고 조르기/.test(action.label);
    return commerce ? shopping : true;
  });
  if (!copyable) {
    actions = actions.filter((action) => action.type !== "COPY_TEXT");
  } else if (!actions.some((action) => action.type === "COPY_TEXT")) {
    actions = [{ type: "COPY_TEXT", label: "내용 복사하기", payload: displayBody.slice(0, 1000) }, ...actions];
  } else {
    actions = actions.map((action) =>
      action.type === "COPY_TEXT" && /^내용\s*복사/.test(action.label) ? { ...action, label: "내용 복사하기" } : action,
    );
  }
  if (mode === "draft_copy" || category === "pharmacy_otc" || (isCpaCategory(category) && mode === "doc_analyzed")) {
    actions = actions.filter((action) => action.type === "COPY_TEXT" || (shopping && action.type === "ITEM_BEG_SHARE"));
  }
  if (isCpaCategory(category)) {
    actions = actions.filter((action) => action.type === "COPY_TEXT");
  }
  if (category === "smishing_guard") {
    actions = mode === "draft_copy" ? actions.filter((action) => action.type === "COPY_TEXT") : [];
  } else if (category === "general" && mode !== "draft_copy") {
    actions = actions.filter((action) => action.type !== "COPY_TEXT" && action.type !== "ITEM_BEG_SHARE");
  }
  if (mode === "need_photo" || mode === "blurry_photo") {
    actions = actions.filter((action) => action.type !== "COPY_TEXT" && action.type !== "ITEM_BEG_SHARE");
  }
  return { ...result, category, actionMode: mode, displayBody, summarySpeech, actions, userQuery };
}

function itemNameOf(result: SolveResult): string {
  const named = result.itemName?.replace(/\s+/g, " ").trim() ?? "";
  if (named) return named.slice(0, 80);
  for (const action of result.actions) {
    if (action.type !== "ITEM_BEG_SHARE") continue;
    const line = action.payload.split("\n")[0]?.trim() ?? "";
    if (line && !/^https?:/i.test(line)) return line.slice(0, 80);
  }
  return "";
}

export async function POST(request: Request) {
  let body: SolveRequestBody;
  try {
    const raw = await request.text();
    if (raw.length > 18_000_000) {
      return NextResponse.json({ error: "내용이 너무 커요. 사진은 5장 이하로 보내 주세요." }, { status: 413 });
    }
    body = JSON.parse(raw) as SolveRequestBody;
  } catch {
    return NextResponse.json({ error: "요청을 읽지 못했어요." }, { status: 400 });
  }

  const text = (body.text || body.message || "").trim().slice(0, 4000);
  const listed = Array.isArray(body.images) ? body.images : [];
  if (listed.length > 5) {
    return NextResponse.json({ error: "사진은 최대 5장까지 보낼 수 있어요. 넘친 장은 빼고 다시 보내 주세요." }, { status: 413 });
  }
  const fallbackMime = body.imageMimeType || "image/jpeg";
  const images = listed.slice(0, 5).flatMap((item) => {
    const raw = typeof item === "string" ? item : item?.base64;
    const packed = raw?.replace(/\s/g, "") ?? "";
    const dataUrl = packed.match(/^data:([^;]+);base64,(.+)$/);
    const base64 = dataUrl?.[2] || packed;
    const mimeType = dataUrl?.[1] || (typeof item === "string" ? fallbackMime : item?.mimeType || fallbackMime);
    return base64 ? [{ base64, mimeType }] : [];
  });
  if (!images.length && body.imageBase64?.replace(/\s/g, "")) {
    images.push({ base64: body.imageBase64.replace(/\s/g, ""), mimeType: body.imageMimeType || "image/jpeg" });
  }
  const imageBase64 = images[0]?.base64;
  const mimeType = images[0]?.mimeType || "image/jpeg";
  const pdfBase64 = body.pdfBase64?.replace(/\s/g, "") ?? "";
  const host = request.headers.get("host") ?? "";
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const photoReplay = loopback && !text && !imageBase64 && !pdfBase64 && Boolean(body.photoTitle?.trim() || body.photoItemName?.trim());
  if (!text && !imageBase64 && !pdfBase64 && !photoReplay) {
    return NextResponse.json({ error: "말이나 사진, 글 중 하나를 보내 주세요." }, { status: 400 });
  }
  if (images.some((image) => !isAllowedImageMime(image.mimeType))) {
    return NextResponse.json({ error: "jpeg, png, webp 사진만 볼 수 있어요." }, { status: 400 });
  }
  if (images.some((image) => image.base64.length > 5_500_000)) {
    return NextResponse.json({ error: "사진 한 장이 너무 커요. 더 작게 찍거나 압축한 뒤 다시 보내 주세요." }, { status: 413 });
  }
  if (pdfBase64) {
    const padding = pdfBase64.endsWith("==") ? 2 : pdfBase64.endsWith("=") ? 1 : 0;
    const pdfSize = Math.floor((pdfBase64.length * 3) / 4) - padding;
    if (pdfSize > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "PDF는 10MB 이하로 보내 주세요." }, { status: 413 });
    }
  }

  const deviceId = cleanDeviceId(body.deviceId || request.headers.get("x-device-id"));
  const burstKey = `${text.slice(0, 180)}|${images.length}|${images[0]?.base64.length ?? 0}|${pdfBase64.length}`;
  if (repeatedSolve(deviceId, burstKey)) {
    return NextResponse.json({ error: "같은 내용을 방금 보냈어요. 10초 뒤에 다시 보내 주세요.", code: "BURST" }, { status: 429 });
  }
  const claimedPlan = request.headers.get("x-dahae-plan");
  const deepScan = images.length >= 2 || Boolean(pdfBase64);
  let previewLocked = false;
  if (deepScan && !UNLIMITED_TEST_MODE) {
    const plan = await resolvePlan(deviceId, claimedPlan);
    previewLocked = documentPreviewOnly(plan);
  }
  const quota = await assertQuota(deviceId, claimedPlan);
  if (!quota.ok) {
    return NextResponse.json(
      { error: quota.message, code: "QUOTA", canReward: quota.canReward, offerGift: quota.offerGift },
      { status: 429 },
    );
  }

  const deliver = async (
    result: SolveResult,
    model: string,
    usedImage: boolean,
    seen?: { title?: string; itemName?: string },
    basis?: { documentText?: string; contractDocument?: boolean },
  ) => {
    const category = normalizeCategory(text, usedImage, {
      title: seen?.title ?? result.displayTitle,
      itemName: seen?.itemName ?? result.itemName ?? "",
    });
    const ready = body.advice ? { ...result, category } : withCommerceActions({ ...result, category }, text);
    const mode = resolveActionMode({
      userQuery: text,
      title: ready.displayTitle,
      body: ready.displayBody,
      hasImage: usedImage,
      category,
      modelMode: result.actionMode,
    });
    const locked = applySituation(ready, category, mode, text);
    if (body.advice) {
      locked.displayBody = locked.displayBody.replace(/\n{3,}/g, "\n\n").trim();
      locked.summarySpeech = locked.summarySpeech.replace(/\n{3,}/g, "\n\n").trim();
    }
    const classified =
      result.lane ??
      classifyReplyLane({
        text,
        reply: locked.displayBody,
        itemName: locked.itemName,
        hasImage: usedImage,
      });
    const lane = classified;
    if (locked.riskLevel === "DANGER") await notifyLinkedPartner(deviceId, claimedPlan);
    const adFreeExempt = isAdFreeExempt({ hint: body.hintIntent, text, intent: locked.intent });
    await logUsage({ deviceId, intent: locked.intent, hasImage: usedImage, model, adFreeExempt });
    const action = resolveButtons({
      type: locked.action_type,
      keyword: locked.action_type === "place" ? locked.action_keyword || locked.action_query : locked.action_keyword || locked.action_query,
      secondaryType: locked.secondary_action_type,
      secondaryQuery: locked.secondary_action_query,
      reply: locked.displayBody,
      lane,
      userText: text,
    });
    const shoppingKeyword = action.type === "shopping" ? action.keyword || pickProductKeyword("", locked.displayBody) : "";
    const incomingQuery = locked.action_query?.trim() || "";
    const incomingName = locked.action_keyword?.trim() || action.keyword;
    const scopedPlace = Boolean(incomingQuery && incomingQuery !== incomingName && /시|군|구|동|읍|면|로|길/.test(incomingQuery));
    const keepPlace = locked.action_type === "place" && scopedPlace && !allowsVideoShopping(text) && !videoOnlyAsk(text);
    const placeQuery = (keepPlace || action.type === "place") && scopedPlace ? incomingQuery : "";
    locked.action_type = shoppingKeyword ? "shopping" : placeQuery ? "place" : action.type === "place" ? "none" : action.type;
    locked.action_keyword = shoppingKeyword || (placeQuery ? incomingName : action.type === "video" ? action.keyword : "");
    locked.action_query = shoppingKeyword || placeQuery || (action.type === "video" ? action.keyword : "");
    locked.secondary_action_type = locked.action_type === "video" && action.secondaryType === "shopping" ? "shopping" : "none";
    locked.secondary_action_query = locked.secondary_action_type === "shopping" ? action.secondaryQuery : "";
    locked.actionCard = undefined;
    const quotaAfter = await describeQuota(deviceId, claimedPlan);
    locked.displayBody = maskPersonalIds(locked.displayBody);
    locked.summarySpeech = maskPersonalIds(locked.summarySpeech);
    const documentText = basis?.documentText?.trim() ?? "";
    const offers = documentAffiliateOffers(documentText, undefined, text);
    const riskCount = countRiskPoints(locked.displayBody);
    if (previewLocked) {
      const cut = locked.displayBody.search(/\n\s*2[).]/);
      const teaser = (cut > 40 ? locked.displayBody.slice(0, cut) : locked.displayBody.slice(0, 320)).trim();
      locked.summarySpeech = teaser || locked.summarySpeech;
    }
    return NextResponse.json({
      ...locked,
      lane,
      remaining: quotaAfter.remaining,
      affiliateOffer: offers[0] ?? null,
      affiliateOffers: offers,
      lockedPreview: previewLocked,
      riskCount,
      draftBasis: [text, documentText].filter(Boolean).join("\n").slice(0, 8000),
      draftDocument: Boolean(basis?.contractDocument),
    });
  };

  if (photoReplay) {
    const title = (body.photoTitle ?? "").trim().slice(0, 80) || "사진";
    const itemName = (body.photoItemName ?? "").trim().slice(0, 80);
    const shot: SolveResult = {
      intent: "IMAGE_EXPLAIN",
      summarySpeech: "사진에서 읽은 이름을 확인했어요.",
      displayTitle: title,
      displayBody: "처방약과 통신비 할인이라는 말은 긴 설명에만 있어요.",
      riskLevel: "SAFE",
      actions: [],
      source: "guide",
      category: "general",
      actionMode: "simple_qa",
      itemName,
    };
    return deliver(shot, "photo", true, { title, itemName });
  }

  let pdfText = "";
  let scanPages: { base64: string; mimeType: string }[] = [];
  if (pdfBase64) {
    try {
      pdfText = await extractPdfText(pdfBase64);
    } catch (error) {
      console.error("pdf text failed", error);
      pdfText = "";
    }
    if (pdfText.replace(/\s/g, "").length < 100) {
      scanPages = [{ base64: pdfBase64, mimeType: "application/pdf" }];
    }
  }
  const room = Math.max(0, 5 - scanPages.length);
  const vision = [...images.slice(0, room), ...scanPages].slice(0, 5);
  const hasImage = vision.length > 0;
  const hintedPlace = body.hintIntent === "PHARMACY_SEARCH" ? "pharmacy" : null;
  const placeKinds = hasImage ? [] : classifyPlaceQueries(text);
  if (hintedPlace && !placeKinds.includes(hintedPlace)) placeKinds.unshift(hintedPlace);
  const placeKind = placeKinds[0] ?? null;
  const coords = validCoord(body.lat, body.lng) ? { lat: body.lat as number, lng: body.lng as number } : null;
  const holiday = /휴일|공휴/.test(text);
  const history = Array.isArray(body.history)
    ? body.history.slice(-12).flatMap((turn) => {
        if (!turn || (turn.role !== "user" && turn.role !== "assistant")) return [];
        const line = String(turn.text ?? "").trim().slice(0, 800);
        return line ? [{ role: turn.role, text: line }] : [];
      })
    : [];
  const advice = body.advice === true;
  const userProfile = parseUserProfile(body.userProfile);
  const audienceText = `${text}\n${pdfText}`.slice(0, 6000);
  const profileNote = userProfile ? profileInstruction(userProfile, audienceText, "normal") : "";
  const places = !advice && placeKind && placeKinds.length === 1 && coords ? await findPlaces(placeKind, coords.lat, coords.lng, { holiday }) : null;

  if (advice) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "잠시 후 다시 말씀해 주세요." }, { status: 503 });
    }
    const saved = body.location && Number.isFinite(body.location.lat) && Number.isFinite(body.location.lng)
      ? { lat: body.location.lat, lng: body.location.lng, sido: body.location.sido, sigungu: body.location.sigungu }
      : coords;
    const area = questionNeedsPlace(text) ? await resolveAdviceArea(text, saved) : null;
    const here = {
      lat: area?.lat ?? saved?.lat,
      lng: area?.lng ?? saved?.lng,
      sido: area?.sido || (saved && "sido" in saved ? saved.sido : undefined),
      sigungu: area?.sigungu || (saved && "sigungu" in saved ? saved.sigungu : undefined),
    };
    try {
      const models = await flashModels(apiKey);
      const model = models[0];
      if (!model) {
        return NextResponse.json({ error: "잠시 후 다시 말씀해 주세요." }, { status: 503 });
      }
      const ask = (chosen: string, onReply?: (reply: string) => void) =>
        runAdviceAgent({
          apiKey,
          model: chosen,
          text,
          history,
          profile: userProfile ? profileForRequest(userProfile, audienceText) : {},
          profileNote,
          plainPhoto: hasImage || Boolean(pdfText),
          context: here,
          imageBase64: vision[0]?.base64,
          mimeType: vision[0]?.mimeType,
          images: vision,
          forceDocument: scanPages.length > 0,
          pdfText: pdfText || undefined,
          onReply,
        });
      const adviceFailure = () => {
        if (vision.some((item) => item.mimeType === "application/pdf")) return "PDF를 읽지 못했어요. 글자가 보이게 사진으로 찍어 주세요.";
        if (hasImage) return "사진은 핵심만 다시 찍어 주세요.";
        return "방금 말은 이어서 이해하지 못했어요. 한 번만 더 말해 주실래요?";
      };
      const pack = async (answered: Awaited<ReturnType<typeof ask>>) =>
        deliver({
          intent: "GENERAL_HELP",
          summarySpeech: answered.reply.slice(0, 280),
          displayTitle: "AI 생활 상담",
          displayBody: answered.reply,
          riskLevel: "SAFE",
          actions: [],
          source: "gemini",
          model: answered.model,
          category: "general",
          actionMode: "simple_qa",
          items: undefined,
          quickReplies: answered.followUps,
          followUps: answered.followUps,
          suggestDocument: answered.suggestDocument,
          updatedProfile: answered.updatedProfile,
          lane: answered.lane,
          docHint: answered.docHint,
          actionCard: undefined,
          action_type: answered.actionType,
          action_keyword: answered.actionKeyword,
          action_query: answered.actionQuery || answered.actionKeyword,
          secondary_action_type: answered.secondaryType,
          secondary_action_query: answered.secondaryQuery,
        }, answered.model, hasImage, undefined, {
          documentText: pdfText,
          contractDocument: Boolean((pdfText || hasImage) && /^(contract|bill)$/.test(answered.docHint || "")),
        });
      if (body.stream) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const send = (event: unknown) => {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            };
            try {
              const answered = await ask(model, (reply) => send({ type: "delta", text: reply }));
              preferModel(apiKey, answered.model);
              const packed = await pack(answered);
              send({ type: "done", result: await packed.json() });
            } catch (error) {
              console.error("advice solve failed", error);
              send({ type: "error", error: adviceFailure() });
            } finally {
              controller.close();
            }
          },
        });
        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
          },
        });
      }
      const answered = await ask(model);
      preferModel(apiKey, answered.model);
      return pack(answered);
    } catch (error) {
      console.error("advice solve failed", error);
      if (vision.some((item) => item.mimeType === "application/pdf")) {
        return NextResponse.json({ error: "PDF를 읽지 못했어요. 글자가 보이게 사진으로 찍어 주세요." }, { status: 502 });
      }
      if (hasImage) {
        return NextResponse.json({ error: "사진은 핵심만 다시 찍어 주세요." }, { status: 502 });
      }
      return NextResponse.json({ error: "방금 말은 이어서 이해하지 못했어요. 한 번만 더 말해 주실래요?" }, { status: 502 });
    }
  }

  if (placeKinds.length > 1 && isPurePlaceQuery(text || "지금 문 연 약국 찾아줘", placeKind)) {
    if (!coords) return deliver(locationNeededResult(placeKind ?? "pharmacy"), "live-place", false);
    const searches = await Promise.all(placeKinds.map((kind) => findPlaces(kind, coords.lat, coords.lng, { holiday })));
    return deliver(mergePlaceResults(placeKinds, searches, holiday), "live-place", false);
  }

  if (placeKind && isPurePlaceQuery(text || "지금 문 연 약국 찾아줘", placeKind)) {
    const live = places ? buildPlaceResult(placeKind, places, holiday) : locationNeededResult(placeKind);
    return deliver(live, "live-place", false);
  }

  if (!hasImage && !placeKind) {
    const live = await lookupPublicData(text, coords);
    if (live) return deliver(live, "live-public", false);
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

  const attempts: AttemptFailure[] = [];
  try {
    const models = await flashModels(apiKey);
    if (models.length === 0) {
      attempts.push({ model: "(none)", status: null, body: "generateContent를 지원하는 flash 모델이 없어요." });
      throw new Error("generateContent를 지원하는 flash 모델이 없어요.");
    }
    const { text: raw, model } = await callGemini({
      apiKey,
      models,
      prompt: buildUserPrompt(
        text,
        places?.status === "OK" ? places.places : null,
        placeKind ? nounOf(placeKind) : null,
        body.hintIntent,
        hasImage,
        history,
      ),
      imageBase64,
      mimeType: hasImage ? mimeType : undefined,
      attempts,
      timeoutMs: hasImage ? 45000 : undefined,
      maxOutputTokens: hasImage ? 8192 : undefined,
      systemInstruction: [SYSTEM_PROMPT, profileNote].filter(Boolean).join("\n\n"),
    });
    const parsed = parseSolveResult(raw);
    if (!parsed) {
      attempts.push({ model, status: 200, body: `invalid json: ${raw.slice(0, 300)}` });
      throw new Error("invalid json");
    }
    preferModel(apiKey, model);
    let result: SolveResult = stripDangerousCalls({ ...parsed, source: "gemini", model }, text);
    if (result.intent === "COPYWRITING" && looksLikeScam(text)) {
      result = buildScamGuide(text, true);
    } else if (placeKind && places) {
      result = applyLivePlaces(result, placeKind, places, holiday);
      result.model = model;
    }
    if (result.actions.length === 0 && result.riskLevel !== "DANGER" && result.displayBody) {
      result.actions = [{ type: "COPY_TEXT", label: "내용 복사", payload: result.displayBody.slice(0, 1000) }];
    }
    const seen = { title: result.displayTitle, itemName: itemNameOf(result) };
    return deliver(result, model, hasImage, seen);
  } catch (error) {
    if (attempts.length === 0) {
      attempts.push({ model: "(none)", status: errorStatus(error), body: errorBody(error) });
    }
    console.error(
      "Gemini generateContent failed",
      attempts.map((item) => `model=${item.model} status=${item.status ?? "none"} body=${item.body}`).join("\n"),
    );
    const fallback = guide();
    fallback.displayBody = `${fallback.displayBody}\n\n연결이 잠시 불안정해서 기본 안내로 답했어요.`;
    return deliver(fallback, "guide", hasImage);
  }
}
