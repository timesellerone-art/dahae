import { getDeviceId } from "@/lib/device";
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

export function loadKakao(appKey = kakaoAppKey()): Promise<void> {
  if (!appKey || typeof window === "undefined") return Promise.resolve();
  if (window.Kakao) {
    if (!window.Kakao.isInitialized()) window.Kakao.init(appKey);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_SRC;
    script.async = true;
    script.onload = () => {
      window.Kakao?.init(appKey);
      resolve();
    };
    script.onerror = () => reject(new Error("카카오 연결에 실패했어요."));
    document.head.appendChild(script);
  });
}

function firstUrl(text: string): string {
  return text.match(/https?:\/\/\S+/)?.[0] ?? "";
}

function isProductUrl(url: string): boolean {
  return /coupang\.com|coupa\.ng/i.test(url);
}

function shareMessage(text: string, url: string): string {
  if (!url || text.includes(url)) return text;
  return `${text}\n${url}`;
}

function kakaoBody(sentence: string, url: string): string {
  if (!isProductUrl(url)) return sentence.slice(0, 200);
  const room = 200 - url.length - 1;
  if (room < 8) return url.slice(0, 200);
  return `${sentence.slice(0, room)}\n${url}`;
}

export async function shareKakaoText(text: string, linkUrl?: string): Promise<"kakao" | "share" | "copy"> {
  const key = kakaoAppKey();
  const origin = window.location.origin;
  const url = linkUrl?.trim() || firstUrl(text) || origin;
  const sentence = text.replace(/https?:\/\/\S+/g, "").replace(/\n{2,}/g, "\n").trim();
  const message = shareMessage(text, url === origin ? "" : url);
  const product = isProductUrl(url);
  const productName = (sentence.split("\n")[0] || "이 상품 부탁해요").slice(0, 40);
  if (key) {
    try {
      await loadKakao(key);
      if (product && origin.startsWith("https://") && window.Kakao) {
        window.Kakao.Share.sendDefault({
          objectType: "feed",
          content: {
            title: productName,
            description: kakaoBody(sentence, url),
            imageUrl: `${origin}/icon-512.png`,
            link: { mobileWebUrl: url, webUrl: url },
          },
          buttons: [
            { title: "상품 보러가기", link: { mobileWebUrl: url, webUrl: url } },
            { title: "사주러 가기", link: { mobileWebUrl: url, webUrl: url } },
          ],
        });
        return "kakao";
      }
      window.Kakao?.Share.sendDefault({
        objectType: "text",
        text: product ? kakaoBody(sentence, url) : sentence.slice(0, 200) || message.slice(0, 200),
        link: { mobileWebUrl: url, webUrl: url },
        buttonTitle: product ? "상품 보러가기" : url.includes("map.kakao") ? "보러 가기" : "다해줘 열기",
      });
      return "kakao";
    } catch {
      // 키가 없거나 팝업이 막히면 아래 공유로 이어간다.
    }
  }
  if (navigator.share) {
    try {
      await navigator.share(
        product ? { title: productName, text: `${sentence}\n${url}`, url } : { text: message, title: "다해줘" },
      );
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(message);
  return "copy";
}

function prefersDeviceShare(): boolean {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return coarse && navigator.maxTouchPoints > 1 && Math.min(window.innerWidth, window.innerHeight) < 900;
}

function copyNow(text: string) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  area.remove();
  if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text).catch(() => {});
}

export async function shareGiftCard(): Promise<"share" | "copy"> {
  const url = `${window.location.origin}/gift/${getDeviceId()}`;
  const text = "가족·친구에게 다해줘 이용권을 부탁해요.";
  const message = `${text}\n${url}`;
  if (prefersDeviceShare() && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "다해줘 이용권 조르기", text, url });
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  copyNow(message);
  return "copy";
}
