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

function plainSentence(text: string): string {
  return text.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}

export async function shareKakaoFeed(input: { itemName: string; type: string; message: string }): Promise<"kakao" | "share" | "copy"> {
  const baseUrl = typeof window !== "undefined" && window.location.origin.includes("vercel.app") ? window.location.origin : "https://dahae-omega.vercel.app";
  const itemName = input.itemName.trim() || "이 상품";
  const type = input.type.trim() || "shopping";
  const message = plainSentence(input.message).slice(0, 180) || `${itemName} 하나만 사 주세요.`;
  const targetUrl = `${baseUrl}/gift?item=${encodeURIComponent(itemName)}&type=${encodeURIComponent(type)}&msg=${encodeURIComponent(message)}`;
  const key = kakaoAppKey();
  if (key) {
    try {
      await loadKakao(key);
      window.Kakao?.Share.sendDefault({
        objectType: "feed",
        content: {
          title: itemName.slice(0, 40),
          description: message,
          imageUrl: `${baseUrl}/icon-512.png`,
          link: { webUrl: targetUrl, mobileWebUrl: targetUrl },
        },
        buttons: [{ title: "확인하고 선물하기", link: { webUrl: targetUrl, mobileWebUrl: targetUrl } }],
      });
      return "kakao";
    } catch {
      // 키가 없거나 팝업이 막히면 아래 공유로 이어간다.
    }
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: itemName.slice(0, 40), text: message, url: targetUrl });
      return "share";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "share";
    }
  }
  await copyText(`${message}\n${targetUrl}`);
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
