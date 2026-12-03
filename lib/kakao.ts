import { lightweightGiftJpeg } from "@/lib/image";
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

function shortProductName(itemName: string, title = ""): string {
  const raw = (itemName || title).replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();
  const line = raw.split(/[.!?]/)[0]?.trim() || raw;
  return line.slice(0, 40) || "이 상품";
}

async function sendKakaoText(text: string, linkUrl: string, title: string): Promise<"kakao" | "share" | "copy"> {
  const link = { mobileWebUrl: linkUrl, webUrl: linkUrl };
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "";
  if (kakaoKey && typeof window !== "undefined") {
    try {
      if (!window.Kakao) await loadKakao(kakaoKey);
      if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey);
      if (!window.Kakao?.Share?.sendDefault) throw new Error("카카오 공유를 열 수 없어요.");
      window.Kakao.Share.sendDefault({
        objectType: "text",
        text,
        link,
      });
      return "kakao";
    } catch {
      // SDK가 없거나 키가 없거나 팝업이 막히면 링크가 포함된 공유로 이어간다.
    }
  }
  const shareData = { title, text, url: linkUrl };
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share(shareData);
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(text.includes(linkUrl) ? text : `${text}\n${linkUrl}`);
  return "copy";
}

async function uploadGiftPhoto(photo: { base64: string; mimeType: string }): Promise<string | null> {
  let imageBase64 = photo.base64;
  let mimeType = photo.mimeType || "image/jpeg";
  try {
    const light = await lightweightGiftJpeg(photo.base64, mimeType);
    imageBase64 = light.base64;
    mimeType = light.mimeType;
  } catch {
    // 줄이지 못하면 원본을 그대로 올린다.
  }
  try {
    const response = await fetch("/api/gift-photo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64, mimeType }),
    });
    const data = (await response.json()) as { url?: string };
    if (response.ok && data.url) return data.url;
  } catch {
    // 원본을 올리지 못하면 검색 사진 대신 기본 선물 이미지를 쓴다.
  }
  return null;
}

let shareDetail = "";

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function showShareToast(message: string) {
  shareDetail = message;
  if (typeof document === "undefined") return;
  const node = document.createElement("p");
  node.setAttribute("role", "status");
  node.textContent = message;
  node.style.position = "fixed";
  node.style.left = "50%";
  node.style.bottom = "5.6rem";
  node.style.transform = "translateX(-50%)";
  node.style.zIndex = "90";
  node.style.width = "min(22rem, calc(100% - 2.5rem))";
  node.style.background = "#1F2937";
  node.style.color = "#fff";
  node.style.borderRadius = "1rem";
  node.style.padding = "0.75rem 1rem";
  node.style.textAlign = "center";
  node.style.fontWeight = "700";
  node.style.fontSize = "14px";
  node.style.lineHeight = "1.45";
  node.style.whiteSpace = "pre-wrap";
  document.body.appendChild(node);
  window.setTimeout(() => node.remove(), 6500);
}

export function kakaoShareDetail(): string {
  return shareDetail;
}

async function shareGiftFeed(cleanItem: string, imageUrl: string): Promise<"kakao" | "share" | "copy"> {
  const giftUrl = `https://dahae-omega.vercel.app/gift?item=${encodeURIComponent(cleanItem)}`;
  const description = "눌러서 쿠팡 최저가로 바로 확인하고 선물해 주세요.";
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "";
  let failure = "";
  if (kakaoKey && typeof window !== "undefined") {
    try {
      if (!window.Kakao) await loadKakao(kakaoKey);
      if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey);
      if (!window.Kakao?.Share?.sendDefault) throw new Error("카카오 공유를 열 수 없어요.");
      window.Kakao.Share.sendDefault({
        objectType: "feed",
        content: {
          title: `${cleanItem} 사주세요!`,
          description,
          imageUrl,
          link: {
            mobileWebUrl: giftUrl,
            webUrl: giftUrl,
          },
        },
        buttons: [
          {
            title: "쿠팡에서 바로 사주기",
            link: {
              mobileWebUrl: giftUrl,
              webUrl: giftUrl,
            },
          },
        ],
      });
      showShareToast("Kakao.Share.sendDefault 성공");
      return "kakao";
    } catch (error) {
      console.error(error);
      failure = errorText(error);
    }
  }
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ url: giftUrl });
      showShareToast(failure ? `navigator.share로 넘김: ${failure}` : "navigator.share로 넘김");
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        showShareToast(failure ? `navigator.share로 넘김: ${failure}` : "navigator.share로 넘김");
        return "share";
      }
    }
  }
  await copyText(`${description}\n${giftUrl}`);
  showShareToast(failure || "공유 창이 없어 링크를 복사했어요.");
  return "copy";
}

export async function shareKakaoFeed(input: {
  itemName: string;
  title?: string;
  type: string;
  message: string;
  photo?: { base64: string; mimeType: string };
}): Promise<"kakao" | "share" | "copy"> {
  const named = shortProductName(input.itemName, input.title);
  const cleanItem = input.type === "food" && !named.includes("기프티콘") ? `${named} 기프티콘` : named;
  const searched = `https://dahae-omega.vercel.app/api/gift-image?item=${encodeURIComponent(cleanItem)}`;
  const imageUrl = input.photo?.base64 ? (await uploadGiftPhoto(input.photo)) || searched.replace(/\?item=.*$/, "") : searched;
  return shareGiftFeed(cleanItem, imageUrl);
}

export async function shareKakaoText(text: string, linkUrl?: string): Promise<"kakao" | "share" | "copy"> {
  const sentence = plainSentence(text).slice(0, 80) || "다해줘에서 확인해요.";
  const registered = linkUrl && /^https:\/\/[^/\s]*vercel\.app(?:\/|$)/.test(linkUrl) ? linkUrl : "";
  const url = registered || "https://dahae-omega.vercel.app";
  const body = registered ? `${sentence}\n${registered}` : sentence;
  return sendKakaoText(body.slice(0, 200), url, "다해줘");
}

