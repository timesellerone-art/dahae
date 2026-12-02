import { copyText } from "@/lib/local-store";

export type KakaoShare = {
  sendDefault: (options: Record<string, unknown>) => void;
};

type KakaoNamespace = {
  init: (key: string) => void;
  isInitialized: () => boolean;
  Share: KakaoShare;
};

declare global {
  interface Window {
    Kakao?: KakaoNamespace;
  }
}

const SDK_SRC = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";

export function kakaoAppKey(): string {
  return process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "";
}

function initKakao(appKey: string) {
  if (!window.Kakao || window.Kakao.isInitialized()) return;
  window.Kakao.init(appKey);
}

export function loadKakao(appKey = kakaoAppKey()): Promise<void> {
  if (!appKey || typeof window === "undefined") return Promise.resolve();
  if (window.Kakao) {
    initKakao(appKey);
    return Promise.resolve();
  }
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${SDK_SRC}"]`);
  if (existing) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (failed = false) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (failed || !window.Kakao) {
          reject(new Error("카카오 연결에 실패했어요."));
          return;
        }
        initKakao(appKey);
        resolve();
      };
      const timer = window.setTimeout(() => finish(!window.Kakao), 4000);
      existing.addEventListener("load", () => finish(false), { once: true });
      existing.addEventListener("error", () => finish(true), { once: true });
      window.setTimeout(() => {
        if (window.Kakao) finish(false);
      }, 0);
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_SRC;
    script.async = true;
    script.onload = () => {
      initKakao(appKey);
      resolve();
    };
    script.onerror = () => reject(new Error("카카오 연결에 실패했어요."));
    document.head.appendChild(script);
  });
}

function plainSentence(text: string): string {
  return text.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}

export const KAKAO_TEXT_LIMIT = 200;

export function buildKakaoTextShare(input: { baseUrl: string; itemName: string; type: string; message: string }): {
  objectType: "text";
  text: string;
  targetUrl: string;
  link: { webUrl: string; mobileWebUrl: string };
  buttonTitle: "자세히 보기";
} {
  const baseUrl = input.baseUrl.replace(/\/$/, "") || "https://dahae-omega.vercel.app";
  const type = (input.type.trim() || "shopping").slice(0, 24);
  let item = (input.itemName.trim() || "선물").slice(0, 40);
  const note = plainSentence(input.message) || `${item} 부탁해요`;
  let msg = note;
  const urlFor = (itemValue: string, msgValue: string) =>
    `${baseUrl}/gift?item=${encodeURIComponent(itemValue)}&type=${encodeURIComponent(type)}&msg=${encodeURIComponent(msgValue)}`;
  let targetUrl = urlFor(item, msg);
  while (targetUrl.length > KAKAO_TEXT_LIMIT - 8 && (msg.length > 2 || item.length > 1)) {
    if (msg.length > 2) msg = msg.slice(0, Math.max(2, msg.length - 4));
    else item = item.slice(0, Math.max(1, item.length - 1));
    targetUrl = urlFor(item, msg);
  }
  if (targetUrl.length > KAKAO_TEXT_LIMIT - 8) {
    item = "선물";
    msg = "부탁";
    targetUrl = urlFor(item, msg);
  }
  const room = KAKAO_TEXT_LIMIT - targetUrl.length - 1;
  const lead = (room > 0 ? note.slice(0, room).trim() : "") || "선물하기";
  let text = room > 0 ? `${lead.slice(0, room)}\n${targetUrl}` : targetUrl;
  if (text.length > KAKAO_TEXT_LIMIT || !text.includes(targetUrl)) text = targetUrl;
  return {
    objectType: "text",
    text,
    targetUrl,
    link: { webUrl: targetUrl, mobileWebUrl: targetUrl },
    buttonTitle: "자세히 보기",
  };
}

export async function shareKakaoFeed(input: { itemName: string; type: string; message: string }): Promise<"kakao" | "share" | "copy"> {
  const baseUrl = typeof window !== "undefined" && window.location.origin.includes("vercel.app") ? window.location.origin : "https://dahae-omega.vercel.app";
  const itemName = input.itemName.trim() || "이 상품";
  const type = input.type.trim() || "shopping";
  const message = plainSentence(input.message) || `${itemName} 하나만 사 주세요.`;
  const payload = buildKakaoTextShare({ baseUrl, itemName, type, message });
  const targetUrl = payload.targetUrl;
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "";
  if (kakaoKey && typeof window !== "undefined") {
    try {
      if (!window.Kakao) await loadKakao(kakaoKey);
      if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey);
      if (!window.Kakao?.Share?.sendDefault) throw new Error("카카오 공유를 열 수 없어요.");
      window.Kakao.Share.sendDefault({
        objectType: payload.objectType,
        text: payload.text,
        link: payload.link,
        buttonTitle: payload.buttonTitle,
      });
      return "kakao";
    } catch {
      // SDK가 없거나 키가 없거나 팝업이 막히면 링크가 포함된 공유로 이어간다.
    }
  }
  const shareData = { title: itemName.slice(0, 40), text: payload.text, url: targetUrl };
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share(shareData);
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(payload.text);
  return "copy";
}

export async function shareKakaoText(text: string, linkUrl?: string): Promise<"kakao" | "share" | "copy"> {
  const sentence = plainSentence(text) || "다해줘에서 확인해요.";
  const type = linkUrl?.includes("/connect/") ? "family" : "general";
  return shareKakaoFeed({ itemName: sentence.slice(0, 40), type, message: sentence });
}

export async function shareGiftCard(): Promise<"share" | "copy"> {
  const channel = await shareKakaoFeed({
    itemName: "다해줘 이용권",
    type: "pass",
    message: "가족·친구에게 다해줘 이용권을 부탁해요.",
  });
  return channel === "copy" ? "copy" : "share";
}
