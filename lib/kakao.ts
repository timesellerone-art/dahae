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

