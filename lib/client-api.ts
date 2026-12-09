import type { AdviceLocation, ChatTurn, Intent, SolveRequestBody, SolveResult } from "@/lib/types";
import { getDeviceId } from "@/lib/device";
import { planHeader } from "@/lib/local-store";

export class SolveError extends Error {
  code?: string;
  canReward?: boolean;
  offerGift?: boolean;

  constructor(message: string, code?: string, extra?: { canReward?: boolean; offerGift?: boolean }) {
    super(message);
    this.name = "SolveError";
    this.code = code;
    this.canReward = extra?.canReward;
    this.offerGift = extra?.offerGift;
  }
}

export async function requestSolve(input: {
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  images?: string[];
  pdfBase64?: string;
  lat?: number | null;
  lng?: number | null;
  hintIntent?: Intent;
  history?: ChatTurn[];
  timeoutMs?: number;
  advice?: boolean;
  location?: AdviceLocation;
  userProfile?: { ageGroup: string; gender: string };
}): Promise<SolveResult> {
  const body: SolveRequestBody = {
    text: input.text,
    message: input.text,
    imageBase64: input.imageBase64,
    imageMimeType: input.imageMimeType,
    images: input.images,
    pdfBase64: input.pdfBase64,
    lat: input.location?.lat ?? input.lat ?? null,
    lng: input.location?.lng ?? input.lng ?? null,
    hintIntent: input.hintIntent,
    deviceId: getDeviceId(),
    history: input.history,
    advice: input.advice,
    location: input.location,
    userProfile: input.userProfile,
  };
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const plan = planHeader();
  if (plan) headers["x-dahae-plan"] = plan;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 7000);
  let response: Response;
  try {
    response = await fetch("/api/solve", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new SolveError("응답이 늦어져 멈췄어요. 다시 한번 눌러 주세요.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
  const data = (await response.json()) as SolveResult & {
    error?: string;
    code?: string;
    canReward?: boolean;
    offerGift?: boolean;
  };
  if (!response.ok) {
    throw new SolveError(data.error || "지금 답변을 만들지 못했어요.", data.code, {
      canReward: data.canReward,
      offerGift: data.offerGift,
    });
  }
  return data;
}

export function getCurrentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("이 기기에서는 위치를 쓸 수 없어요."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(new Error("위치 권한이 필요해요. 허용해 주시면 가까운 곳을 찾아요."));
        } else {
          reject(new Error("위치를 가져오지 못했어요. 잠시 후 다시 눌러 주세요."));
        }
      },
      { enableHighAccuracy: false, timeout: 4000, maximumAge: 5_000 },
    );
  });
}
