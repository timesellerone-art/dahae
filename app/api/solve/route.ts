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
import { enforceOfficialExam, matchVerifiedExam } from "@/lib/past-exam";
import { resolveAdviceArea } from "@/lib/geo";
import { buildUserPrompt, SYSTEM_PROMPT } from "@/lib/prompt";
import { parseUserProfile, profileInstruction } from "@/lib/user-profile";
import { isStudyQuestion } from "@/lib/study-question";
import { classifyExamImage } from "@/lib/exam-gate";
import { consumeStudyCredit, studyBalance } from "@/lib/study-credits";
import { hasActiveOnetaPass } from "@/lib/oneta-access";
import { classifyReplyLane } from "@/lib/reply-lane";
import { presentStudy, speakMath } from "@/lib/math-text";
import { STUDY_RETRY, studySpeech } from "@/lib/study-answer";
import { UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import { PRECISE_FALLBACK_NOTICE, rememberPrecise } from "@/lib/precise-quota";
import { notifyLinkedPartner } from "@/lib/alerts";
import { BLURRY_COPY, NEED_PHOTO_COPY, isCpaCategory, isShoppingCategory, normalizeCategory, resolveActionMode } from "@/lib/affiliate";
import { applyExactProductKeyword, coupangPartnersUrl } from "@/lib/coupang";
import { allowsVideoShopping, pickCoupangKeyword, resolveButtons, videoOnlyAsk } from "@/lib/product-recommend";
import { withCommerceActions } from "@/lib/commerce";
import { isAdFreeExempt } from "@/lib/ad-free";
import { assertQuota, describeQuota, logUsage } from "@/lib/quota";
import { looksLikeScam } from "@/lib/safety";
import { parseSolveResult, SOLVE_RESPONSE_SCHEMA, stripDangerousCalls } from "@/lib/solve-schema";
import { cleanDeviceId } from "@/lib/device";
import type { ActionMode, SolveCategory, SolveRequestBody, SolveResult } from "@/lib/types";

const PRECISE_MODELS = ["gemini-3.1-pro-preview", "gemini-pro-latest"];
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
    displayBody = displayBody
      .replace(/쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  let actions = result.actions.filter((action) => {
    const commerce = action.type === "COUPANG_SEARCH" || action.type === "ITEM_BEG_SHARE" || /쿠팡 최저가|사달라고 조르기/.test(action.label);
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
    actions = actions.filter((action) => action.type === "COPY_TEXT" || (shopping && (action.type === "COUPANG_SEARCH" || action.type === "ITEM_BEG_SHARE")));
  }
  if (isCpaCategory(category)) {
    actions = actions.filter((action) => action.type === "COPY_TEXT");
  }
  if (category === "smishing_guard") {
    actions = mode === "draft_copy" ? actions.filter((action) => action.type === "COPY_TEXT") : [];
  } else if (category === "general" && mode !== "draft_copy") {
    actions = actions.filter((action) => action.type !== "COPY_TEXT" && action.type !== "COUPANG_SEARCH" && action.type !== "ITEM_BEG_SHARE");
  }
  if (mode === "need_photo" || mode === "blurry_photo") {
    actions = actions.filter((action) => action.type !== "COPY_TEXT" && action.type !== "COUPANG_SEARCH" && action.type !== "ITEM_BEG_SHARE");
  }
  return { ...result, category, actionMode: mode, displayBody, summarySpeech, actions, userQuery };
}

function itemNameOf(result: SolveResult): string {
  const named = result.itemName?.replace(/\s+/g, " ").trim() ?? "";
  if (named) return named.slice(0, 80);
  for (const action of result.actions) {
    if (action.type !== "ITEM_BEG_SHARE" && action.type !== "COUPANG_SEARCH") continue;
    const line = action.payload.split("\n")[0]?.trim() ?? "";
    if (line && !/^https?:/i.test(line)) return line.slice(0, 80);
  }
  return "";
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

  const text = (body.text || body.message || "").trim().slice(0, 4000);
  const imageBase64 = body.imageBase64?.replace(/\s/g, "");
  const mimeType = body.imageMimeType || "image/jpeg";
  const host = request.headers.get("host") ?? "";
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const photoReplay = loopback && !text && !imageBase64 && Boolean(body.photoTitle?.trim() || body.photoItemName?.trim());
  if (!text && !imageBase64 && !photoReplay) {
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
  const onetaActive = await hasActiveOnetaPass(deviceId);
  const forceExam = body.forceExam === true;
  const textStudy = !imageBase64 && isStudyQuestion(text);
  let imageExam = false;
  if (imageBase64 && !forceExam && process.env.GEMINI_API_KEY) {
    imageExam = await classifyExamImage(process.env.GEMINI_API_KEY, imageBase64, mimeType || "image/jpeg");
  }
  const precise = Boolean(forceExam || imageExam || textStudy);
  const offerExam = Boolean(imageBase64) && !precise;
  if (precise && !UNLIMITED_TEST_MODE) {
    const left = deviceId ? await studyBalance(deviceId) : 0;
    if (left < 1) {
      return NextResponse.json({
        requires_study_credit: true,
        studyCredits: 0,
        intent: "GENERAL_HELP",
        summarySpeech: "",
        displayTitle: "문제 풀이권",
        displayBody: "",
        riskLevel: "SAFE",
        actions: [],
        source: "guide",
        category: "general",
        lane: "study",
        actionMode: "simple_qa",
      });
    }
  }
  if (!precise) {
    const quota = await assertQuota(deviceId, claimedPlan);
    if (!quota.ok) {
      return NextResponse.json(
        { error: quota.message, code: "QUOTA", canReward: quota.canReward, offerGift: quota.offerGift },
        { status: 429 },
      );
    }
  }

  let preciseKind: "oneta" | null = null;
  let preciseFast = false;
  const deliver = async (
    result: SolveResult,
    model: string,
    usedImage: boolean,
    seen?: { title?: string; itemName?: string },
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
      const disclosure = /쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?/g;
      locked.displayBody = locked.displayBody.replace(disclosure, "").replace(/\n{3,}/g, "\n\n").trim();
      locked.summarySpeech = locked.summarySpeech.replace(disclosure, "").replace(/\n{3,}/g, "\n\n").trim();
      const linked = /https?:\/\/(?:[\w.-]+\.)?(?:coupang\.com|link\.coupang\.com)\b/i.test(
        `${locked.displayBody}\n${locked.actions.map((action) => action.payload).join("\n")}`,
      );
      if (!linked) {
        locked.actions = locked.actions.filter((action) => action.type !== "COUPANG_SEARCH" && action.type !== "ITEM_BEG_SHARE");
      }
    }
    const classified =
      result.lane ??
      classifyReplyLane({
        text,
        reply: locked.displayBody,
        itemName: locked.itemName,
        hasImage: usedImage,
      });
    const lane = offerExam && classified === "study" ? "general" : classified;
    if (preciseFast) {
      if (!locked.displayBody.startsWith(PRECISE_FALLBACK_NOTICE)) {
        locked.displayBody = `${PRECISE_FALLBACK_NOTICE}\n\n${locked.displayBody}`;
      }
      if (lane !== "study" && !locked.summarySpeech.startsWith(PRECISE_FALLBACK_NOTICE)) {
        locked.summarySpeech = `${PRECISE_FALLBACK_NOTICE} ${locked.summarySpeech}`;
      }
    }
    if (locked.riskLevel === "DANGER") await notifyLinkedPartner(deviceId, claimedPlan);
    const adFreeExempt = isAdFreeExempt({ hint: body.hintIntent, text, intent: locked.intent });
    const markedModel = preciseKind && !UNLIMITED_TEST_MODE ? `${model}|oneta-precise` : model;
    if (!precise) await logUsage({ deviceId, intent: locked.intent, hasImage: usedImage, model: markedModel, adFreeExempt });
    if (preciseKind && !UNLIMITED_TEST_MODE) rememberPrecise(deviceId);
    const action =
      lane === "study"
        ? { type: "none" as const, keyword: "", secondaryType: "none" as const, secondaryQuery: "" }
        : resolveButtons({
            type: locked.action_type,
            keyword: locked.action_type === "place" ? locked.action_keyword || locked.action_query : locked.action_keyword || locked.action_query || locked.coupang_keyword,
            secondaryType: locked.secondary_action_type,
            secondaryQuery: locked.secondary_action_query,
            reply: locked.displayBody,
            lane,
            userText: text,
          });
    const shoppingKeyword = action.type === "shopping" ? action.keyword || pickCoupangKeyword(locked.coupang_keyword, locked.displayBody) : "";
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
    if (locked.action_type === "shopping" && locked.action_keyword) {
      locked.coupang_keyword = locked.action_keyword;
      locked.actionCard = {
        category: "coupang",
        title: `${locked.action_keyword} 최저가`,
        description: locked.actionCard?.description || "같은 상품의 판매가를 쿠팡에서 이어서 볼 수 있어요.",
        ctaLabel: "쿠팡 최저가 보기",
        url: coupangPartnersUrl(locked.action_keyword),
        disclosureText: locked.actionCard?.disclosureText || "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
        query: locked.action_keyword,
      };
      locked.actions = locked.actions.map((actionItem) =>
        actionItem.type === "COUPANG_SEARCH" ? { ...actionItem, payload: locked.action_keyword || actionItem.payload } : actionItem,
      );
    } else {
      locked.coupang_keyword = undefined;
      if (locked.actionCard?.category === "coupang") locked.actionCard = undefined;
      locked.actions = locked.actions.filter((actionItem) => actionItem.type !== "COUPANG_SEARCH" && actionItem.type !== "ITEM_BEG_SHARE");
    }
    if (lane === "study") {
      locked.action_type = "none";
      locked.action_keyword = "";
      locked.action_query = "";
      locked.secondary_action_type = "none";
      locked.secondary_action_query = "";
      locked.coupang_keyword = undefined;
      locked.actionCard = undefined;
      locked.actions = [];
      locked.displayBody = presentStudy(locked.displayBody);
      locked.summarySpeech = speakMath(locked.summarySpeech);
      locked.ttsSummary = locked.summarySpeech;
    }
    const quotaAfter = await describeQuota(deviceId, claimedPlan);
    const creditsLeft = precise && deviceId ? await studyBalance(deviceId) : undefined;
    return NextResponse.json({
      ...locked,
      lane,
      remaining: quotaAfter.remaining,
      examOffer: offerExam || undefined,
      preciseSolve: precise || undefined,
      studyCredits: creditsLeft,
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

  const hasImage = Boolean(imageBase64);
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
  const study = isStudyQuestion(text) || precise;
  let solveMode: "precise" | "fast" | "normal" = precise ? "precise" : "normal";
  const profileNote = userProfile
    ? profileInstruction(userProfile, text, solveMode === "normal" ? "normal" : solveMode)
    : study
      ? "이번은 학습 문제다. 기출 DB에 없어도 5단 심층 해설로 풀고, 3~4줄 요약으로 줄이지 마라."
      : "";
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
      const examHit =
        solveMode === "precise"
          ? await matchVerifiedExam({
              apiKey,
              text,
              imageBase64: hasImage ? imageBase64 : undefined,
              mimeType: hasImage ? mimeType : undefined,
            })
          : null;
      const ask = (chosen: string) =>
        runAdviceAgent({
          apiKey,
          model: chosen,
          text,
          history,
          profile: userProfile ? { ageGroup: userProfile.ageGroup, gender: userProfile.gender } : {},
          profileNote: offerExam
            ? "이 사진은 시험 문제가 아니다. 요약, 번역, 설명만 하고 5단 풀이는 하지 마라."
            : profileNote,
          deepStudy: precise,
          plainPhoto: offerExam,
          context: here,
          imageBase64: hasImage ? imageBase64 : undefined,
          mimeType: hasImage ? mimeType : undefined,
          examHit,
        });
      let answered = precise ? null : await ask(model);
      if (!answered) {
        for (const chosen of PRECISE_MODELS) {
          answered = await ask(chosen);
          if (answered.reply !== STUDY_RETRY) break;
        }
      }
      if (!answered || (precise && answered.reply === STUDY_RETRY)) answered = await ask(model);
      if (precise && !UNLIMITED_TEST_MODE && answered.reply !== STUDY_RETRY) {
        const spent = deviceId ? await consumeStudyCredit(deviceId) : false;
        if (!spent) {
          return NextResponse.json({
            requires_study_credit: true,
            studyCredits: 0,
            intent: "GENERAL_HELP",
            summarySpeech: "",
            displayTitle: "문제 풀이권",
            displayBody: "",
            riskLevel: "SAFE",
            actions: [],
            source: "guide",
            category: "general",
            lane: "study",
            actionMode: "simple_qa",
          });
        }
      }
      preferModel(apiKey, answered.model);
      if ((hasImage || study) && answered.reply === STUDY_RETRY) {
        console.error("advice returned study retry", { hasImage, study });
      }
      return deliver({
        intent: "GENERAL_HELP",
        summarySpeech: answered.lane === "study" ? answered.speech || studySpeech(answered.reply) : answered.reply.slice(0, 280),
        displayTitle: "AI 생활 상담",
        displayBody: answered.reply,
        riskLevel: "SAFE",
        actions: [],
        source: "gemini",
        model: answered.model,
        category: "general",
        actionMode: "simple_qa",
        items: undefined,
        quickReplies: answered.quickReplies,
        updatedProfile: answered.updatedProfile,
        lane: answered.lane,
        actionCard: answered.actionType === "shopping" ? answered.actionCard ?? undefined : undefined,
        coupang_keyword: answered.coupangKeyword || undefined,
        action_type: answered.actionType,
        action_keyword: answered.actionKeyword,
        action_query: answered.actionQuery || answered.actionKeyword,
        secondary_action_type: answered.secondaryType,
        secondary_action_query: answered.secondaryQuery,
      }, answered.model, hasImage);
    } catch (error) {
      console.error("advice solve failed", error);
      if (hasImage || study) {
        return NextResponse.json({
          intent: "GENERAL_HELP",
          summarySpeech: STUDY_RETRY,
          ttsSummary: STUDY_RETRY,
          displayTitle: "풀이",
          displayBody: STUDY_RETRY,
          riskLevel: "SAFE",
          actions: [],
          source: "guide",
          category: "general",
          actionMode: "simple_qa",
          lane: "study",
          quickReplies: [],
        });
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
    const examHit =
      onetaActive && solveMode === "precise"
        ? await matchVerifiedExam({
            apiKey,
            text,
            imageBase64: hasImage ? imageBase64 : undefined,
            mimeType: hasImage ? mimeType : undefined,
          })
        : null;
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
      timeoutMs: hasImage ? 45000 : examHit ? 25000 : undefined,
      maxOutputTokens: hasImage || examHit ? 8192 : undefined,
      systemInstruction: [
        SYSTEM_PROMPT,
        profileNote,
        examHit ? `${examHit.sentence}\n이 문장을 displayBody 첫 줄에 그대로 쓰고, 다른 정답을 말하지 마라.` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    });
    const parsed = parseSolveResult(raw);
    if (!parsed) {
      attempts.push({ model, status: 200, body: `invalid json: ${raw.slice(0, 300)}` });
      throw new Error("invalid json");
    }
    preferModel(apiKey, model);
    let result: SolveResult = stripDangerousCalls({ ...parsed, source: "gemini", model }, text);
    if (examHit) {
      result = {
        ...result,
        displayBody: enforceOfficialExam(result.displayBody, examHit.officialAnswer),
        summarySpeech: enforceOfficialExam(result.summarySpeech, examHit.officialAnswer),
      };
    }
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
    return deliver(applyExactProductKeyword(result, hasImage), model, hasImage, seen);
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
