export const GIFT_ORIGIN = "https://dahae-omega.vercel.app";

export function cleanGiftItem(raw: string): string {
  const trimmed = raw.replace(/\+/g, " ").trim();
  if (!trimmed) return "";
  try {
    return decodeURIComponent(trimmed).replace(/\s+/g, " ").trim().slice(0, 80);
  } catch {
    return trimmed.replace(/\s+/g, " ").trim().slice(0, 80);
  }
}

export function isPreviewCrawler(userAgent: string): boolean {
  const ua = userAgent.toLowerCase();
  return ua.includes("kakaotalk-scrap") || ua.includes("facebookexternalhit") || ua.includes("twitterbot");
}

export function coupangOpenHref(target: string, userAgent: string): string {
  const ua = userAgent.toLowerCase();
  const inKakao = ua.includes("kakaotalk") && !isPreviewCrawler(userAgent);
  if (!inKakao) return target;
  if (ua.includes("android")) {
    const rest = target.replace(/^https?:\/\//i, "");
    return `intent://${rest}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(target)};end`;
  }
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(target)}`;
}

export function giftMetadata(cleanItem: string) {
  const name = cleanItem || "선물";
  const title = `${name} 사주세요!`;
  return {
    title,
    openGraph: {
      title,
      images: [`${GIFT_ORIGIN}/api/gift-image?item=${encodeURIComponent(name)}`],
    },
  };
}
