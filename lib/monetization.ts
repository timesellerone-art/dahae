import { coupangPartnersUrl, productScore } from "@/lib/coupang";
import { AFFILIATE_CATEGORIES, type AdviceActionCard, type AffiliateCategory } from "@/lib/types";

type Offer = {
  title: string;
  description: string;
  ctaLabel: string;
  disclosureText: string;
  env: string;
  fallback: (query: string) => string;
};

const OFFERS: Record<AffiliateCategory, Offer> = {
  coupang: {
    title: "쿠팡 최저가",
    description: "같은 상품의 판매가를 쿠팡에서 이어서 볼 수 있어요.",
    ctaLabel: "쿠팡 최저가 보기",
    disclosureText: "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
    env: "AFFILIATE_COUPANG_URL",
    fallback: (query) => coupangPartnersUrl(query || "생활용품"),
  },
  rental: {
    title: "가전·인터넷 렌탈 견적",
    description: "정수기, 공기청정기, 인터넷 가입 조건은 제휴 견적 페이지에서 확인해요.",
    ctaLabel: "렌탈 견적 보기",
    disclosureText: "렌탈 제휴 연결이며, 이에 따른 일정액의 수수료를 제공받을 수 있습니다.",
    env: "AFFILIATE_RENTAL_URL",
    fallback: (query) => searchUrl(query || "정수기 공기청정기 렌탈"),
  },
  auto_lease: {
    title: "장기렌트·리스 견적",
    description: "신차 장기렌트와 리스 조건은 견적 비교 페이지에서 확인해요.",
    ctaLabel: "장기렌트·리스 견적",
    disclosureText: "장기렌트·리스 제휴 연결이며, 이에 따른 일정액의 수수료를 제공받을 수 있습니다.",
    env: "AFFILIATE_AUTO_LEASE_URL",
    fallback: (query) => searchUrl(query || "신차 장기렌트 리스 견적"),
  },
  insurance: {
    title: "공식 보험료 비교",
    description: "특정 상품을 고르지 않았어요. 연령과 차종은 보험사 공식 페이지에서 다시 확인해요.",
    ctaLabel: "공식 비교 페이지 열기",
    disclosureText: "특정 상품을 권유하지 않습니다. 공식 비교 페이지로 연결되며, 일정액의 수수료를 제공받을 수 있습니다.",
    env: "AFFILIATE_INSURANCE_URL",
    fallback: (query) => searchUrl(query || "실손 자동차보험 다이렉트 비교"),
  },
  card: {
    title: "카드 혜택 모음",
    description: "특정 카드를 고르지 않았어요. 생활비·장보기 할인 이벤트는 카드사 페이지에서 확인해요.",
    ctaLabel: "카드 이벤트 보기",
    disclosureText: "특정 카드를 권유하지 않습니다. 카드사 이벤트 페이지로 연결되며, 일정액의 수수료를 제공받을 수 있습니다.",
    env: "AFFILIATE_CARD_URL",
    fallback: (query) => searchUrl(query || "생활비 장보기 할인 신용카드"),
  },
};

function searchUrl(query: string): string {
  return `https://search.naver.com/search.naver?query=${encodeURIComponent(query)}`;
}

function landing(offer: Offer, query: string): string {
  const configured = process.env[offer.env]?.trim() ?? "";
  const fallback = offer.fallback(query);
  if (!configured) return fallback;
  const url = configured.includes("{query}") ? configured.replaceAll("{query}", encodeURIComponent(query)) : configured;
  return /^https:\/\//i.test(url) ? url : fallback;
}

function categoryOf(value: unknown): AffiliateCategory | null {
  const name = typeof value === "string" ? value.trim() : "";
  return AFFILIATE_CATEGORIES.find((category) => category === name) ?? null;
}

function allows(category: AffiliateCategory, blob: string, reply: string, hasImage: boolean, query: string): boolean {
  if (category === "coupang") {
    if (productScore(query) >= 4) return true;
    if (/약|효능|처방|각인|응급실|약국/.test(reply) && !/구매|최저가|사\s*줘/.test(blob)) return false;
    return hasImage || /구매|최저가|사\s*줘|쇼핑|장바구니|추천|가성비/.test(blob);
  }
  if (category === "rental") return /렌탈|정수기|공기청정|가전|인터넷\s*가입/.test(blob);
  if (category === "auto_lease") return /장기\s*렌트|리스|신차/.test(blob);
  if (category === "insurance") return /보험/.test(blob) && /\d{3,}/.test(reply);
  return /카드/.test(blob) && /혜택|할인|이벤트|추천|발급|생활비/.test(blob);
}

export function resolveActionCard(input: {
  raw: unknown;
  userText: string;
  historyText: string;
  reply: string;
  hasImage: boolean;
  asking: boolean;
}): AdviceActionCard | null {
  if (input.asking || !input.raw || typeof input.raw !== "object") return null;
  const record = input.raw as { category?: unknown; query?: unknown; title?: unknown };
  const category = categoryOf(record.category);
  if (!category) return null;
  const querySource = typeof record.query === "string" ? record.query : typeof record.title === "string" ? record.title : "";
  const query = querySource.trim().slice(0, 80);
  const blob = `${input.userText}\n${input.historyText}`;
  if (!allows(category, blob, input.reply, input.hasImage, query)) return null;
  const offer = OFFERS[category];
  const keyword = query || offer.title;
  return {
    category,
    title: category === "coupang" && query ? `${query} 최저가` : offer.title,
    description: offer.description,
    ctaLabel: offer.ctaLabel,
    url: landing(offer, keyword),
    disclosureText: offer.disclosureText,
    query: query || undefined,
  };
}
