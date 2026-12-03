import { coupangPartnersUrl } from "@/lib/coupang";
import { copyText } from "@/lib/local-store";

export type KakaoShare = {
  sendDefault: (options: Record<string, unknown>) => void;
  sendScrap?: (options: { requestUrl: string }) => void;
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

async function resolveCoupangShareUrl(item: string): Promise<string> {
  try {
    const response = await fetch(`/api/coupang-product?item=${encodeURIComponent(item)}`, { cache: "no-store" });
    const data = (await response.json()) as { url?: string };
    if (response.ok && data.url) return data.url;
  } catch {
    // 상품 상세를 못 가져오면 검색 제휴 링크로 이어간다.
  }
  return coupangPartnersUrl(item);
}

async function shareProductUrl(productUrl: string, item: string): Promise<"kakao" | "share" | "copy"> {
  const title = `${item} 사주세요!`;
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "";
  if (kakaoKey && typeof window !== "undefined") {
    try {
      if (!window.Kakao) await loadKakao(kakaoKey);
      if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey);
      if (!window.Kakao?.Share?.sendScrap) throw new Error("카카오 공유를 열 수 없어요.");
      window.Kakao.Share.sendScrap({ requestUrl: productUrl });
      return "kakao";
    } catch {
      // SDK가 없거나 키가 없거나 팝업이 막히면 링크가 포함된 공유로 이어간다.
    }
  }
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title, text: title, url: productUrl });
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(`${title}\n${productUrl}`);
  return "copy";
}

async function sharePassCard(item: string): Promise<"kakao" | "share" | "copy"> {
  const targetUrl = "https://dahae-omega.vercel.app/gift/" + encodeURIComponent(item);
  const ogImageUrl = "https://dahae-omega.vercel.app/api/og/gift?item=" + encodeURIComponent(item);
  const link = { mobileWebUrl: targetUrl, webUrl: targetUrl };
  const description = "눌러서 쿠팡 최저가로 바로 확인하고 선물해 주세요.";
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "";
  if (kakaoKey && typeof window !== "undefined") {
    try {
      if (!window.Kakao) await loadKakao(kakaoKey);
      if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey);
      if (!window.Kakao?.Share?.sendDefault) throw new Error("카카오 공유를 열 수 없어요.");
      window.Kakao.Share.sendDefault({
        objectType: "feed",
        content: {
          title: `${item} 사주세요!`,
          description,
          imageUrl: ogImageUrl,
          link,
        },
        buttons: [{ title: "쿠팡에서 바로 사주기", link }],
      });
      return "kakao";
    } catch {
      // SDK가 없거나 키가 없거나 팝업이 막히면 링크가 포함된 공유로 이어간다.
    }
  }
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: `${item} 사주세요!`, text: description, url: targetUrl });
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(`${description}\n${targetUrl}`);
  return "copy";
}

export async function shareKakaoFeed(input: { itemName: string; title?: string; type: string; message: string }): Promise<"kakao" | "share" | "copy"> {
  const named = shortProductName(input.itemName, input.title);
  if (input.type === "pass") return sharePassCard(named);
  const productUrl = await resolveCoupangShareUrl(named);
  return shareProductUrl(productUrl, named);
}

export async function shareKakaoText(text: string, linkUrl?: string): Promise<"kakao" | "share" | "copy"> {
  const sentence = plainSentence(text).slice(0, 80) || "다해줘에서 확인해요.";
  const registered = linkUrl && /^https:\/\/[^/\s]*vercel\.app(?:\/|$)/.test(linkUrl) ? linkUrl : "";
  const url = registered || "https://dahae-omega.vercel.app";
  const body = registered ? `${sentence}\n${registered}` : sentence;
  return sendKakaoText(body.slice(0, 200), url, "다해줘");
}

export async function shareGiftCard(): Promise<"share" | "copy"> {
  const channel = await shareKakaoFeed({
    itemName: "다해줘 이용권",
    type: "pass",
    message: "가족·친구에게 다해줘 이용권을 부탁해요.",
  });
  return channel === "copy" ? "copy" : "share";
}
