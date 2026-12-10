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
    const data = (await response.json()) as { id?: string; url?: string };
    if (response.ok && data.id && /^[a-f0-9]{32}$/i.test(data.id)) return data.id;
    const matched = data.url?.match(/\/api\/gift-photo\/([a-f0-9]{32})$/i);
    if (response.ok && matched?.[1]) return matched[1];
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

export async function shareKakaoFeed(input: {
  itemName: string;
  title?: string;
  type: string;
  message: string;
  photo?: { base64: string; mimeType: string };
}): Promise<"kakao" | "share" | "copy"> {
  const named = shortProductName(input.itemName, input.title);
  const cleanItem = input.type === "food" && !named.includes("기프티콘") ? `${named} 기프티콘` : named;
  const giftUrl = `https://dahae-omega.vercel.app/gift?item=${encodeURIComponent(cleanItem)}`;
  const photoId = input.photo?.base64 ? await uploadGiftPhoto(input.photo) : null;
  const shareUrl = photoId ? `${giftUrl}&pid=${photoId}` : giftUrl;
  const shareTitle = "OBRA";
  const shareText = `${cleanItem} 사주세요!`;
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      await navigator.share(
        ios
          ? { title: shareTitle, text: shareText, url: shareUrl }
          : { title: shareTitle, text: `${shareText}\n${shareUrl}` },
      );
      showShareToast("기기 공유 창을 열었어요.");
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        showShareToast("공유를 취소했어요.");
        return "share";
      }
      console.error(error);
      showShareToast(errorText(error));
      return "share";
    }
  }
  await copyText(`${shareTitle}\n${shareText}\n${shareUrl}`);
  showShareToast("공유 창이 없어 링크를 복사했어요.");
  return "copy";
}

const OBRA_ORIGIN = "https://dahae-omega.vercel.app";

export function adviceShareText(answer: string, links: string[] = []): string {
  const summary = answer.replace(/\\n/g, "\n").replace(/\*\*/g, "").trim();
  const body = summary || "OBRA가 서류에서 확인할 점을 정리했어요.";
  const offers = [...new Set(links.map((href) => href.trim()).filter((href) => /^https:\/\//i.test(href)))].slice(0, 2);
  const benefit = offers.map((href) => `👉 맞춤 혜택·견적 바로 확인하기: ${href}`);
  return [body, ...benefit, `🔍 내 서류도 AI로 무료 분석하기: ${OBRA_ORIGIN}`].join("\n\n");
}

export async function shareAdviceResult(answer: string, links: string[] = []): Promise<"share" | "copy"> {
  const text = adviceShareText(answer, links);
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: "OBRA", text });
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(text);
  return "copy";
}

export async function shareKakaoText(text: string, linkUrl?: string): Promise<"kakao" | "share" | "copy"> {
  const sentence = plainSentence(text).slice(0, 80) || "OBRA에서 확인해요.";
  const registered = linkUrl && /^https:\/\/[^/\s]*vercel\.app(?:\/|$)/.test(linkUrl) ? linkUrl : "";
  const url = registered || "https://dahae-omega.vercel.app";
  const body = registered ? `${sentence}\n${registered}` : sentence;
  return sendKakaoText(body.slice(0, 200), url, "OBRA");
}

