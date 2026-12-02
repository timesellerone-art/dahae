import { coupangPartnersUrl } from "@/lib/coupang";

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
  return ua.includes("kakaotalk-scrap") || ua.includes("facebookexternalhit") || ua.includes("twitterbot") || ua.includes("scrap") || ua.includes("bot");
}

export function giftCoupangUrl(cleanItem: string): string {
  return coupangPartnersUrl(cleanItem || "선물");
}

export function giftMetadata(cleanItem: string) {
  const name = cleanItem || "선물";
  const title = `${name} 사주세요!`;
  return {
    title,
    openGraph: {
      title,
      images: [`${GIFT_ORIGIN}/api/og/gift?item=${encodeURIComponent(name)}`],
    },
  };
}
