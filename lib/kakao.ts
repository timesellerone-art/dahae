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

export async function shareKakaoText(text: string, linkUrl?: string): Promise<"kakao" | "share" | "copy"> {
  const key = kakaoAppKey();
  const origin = window.location.origin;
  const found = text.match(/https?:\/\/\S+/);
  const url = linkUrl || found?.[0] || origin;
  const message = `${text}${linkUrl && !text.includes(linkUrl) ? `\n${linkUrl}` : ""}`;
  const kakaoText = text.replace(/https?:\/\/\S+/g, "").trim().slice(0, 200) || message.slice(0, 200);
  if (key) {
    try {
      await loadKakao(key);
      window.Kakao?.Share.sendDefault({
        objectType: "text",
        text: kakaoText,
        link: { mobileWebUrl: url, webUrl: url },
        buttonTitle: url.includes("coupang") || url.includes("map.kakao") ? "보러 가기" : "다해줘 열기",
      });
      return "kakao";
    } catch {
      // 키가 없거나 팝업이 막히면 아래 공유로 이어간다.
    }
  }
  if (navigator.share) {
    try {
      await navigator.share({ text: message, title: "다해줘" });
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
