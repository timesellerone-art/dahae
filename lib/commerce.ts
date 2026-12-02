import { coupangPartnersUrl, productScore, specificProductName } from "@/lib/coupang";
import type { SolveResult } from "@/lib/types";

const BEG_OFFERS = [
  (name: string) => `${name} 하나만 사 주면 안마 쿠폰 하나 드릴게요.`,
  (name: string) => `${name} 사 주면 다음에 커피는 내가 쏠게요.`,
  (name: string) => `${name} 부탁해요. 심부름 1회권 바로 쓸게요.`,
  (name: string) => `${name}, 이번에는 사 주면 다음엔 내가 살게요.`,
  (name: string) => `${name} 간식 세금이라고 치고 하나만 부탁해요.`,
  (name: string) => `${name} 보고 참는 중이에요. 하나만 구해 줄래요?`,
  (name: string) => `${name} 있으면 오늘 기분이 살아나요. 부탁해도 될까요?`,
  (name: string) => `${name} 하나만 건네 주면 저녁은 내가 차릴게요.`,
  (name: string) => `${name} 눈여겨보고 있었어요. 부담 없으면 하나만 부탁해요.`,
  (name: string) => `${name} 사 주면 칭찬은 세 번 바로 갈게요.`,
];

const STRONG = /마트|영양제|냉장고|식재료|재료|요리|맛집|메뉴|최저가|음식|반찬|식당/;
const PRODUCT = /상품|영양|건강식품/;

function isCommerce(result: SolveResult, text: string): boolean {
  if (result.riskLevel === "DANGER") return false;
  if (result.intent === "PRICE_CHECK" || result.intent === "SOCIAL_REQUEST") return true;
  if (
    result.intent === "SCAM_CHECK" ||
    result.intent === "PHARMACY_SEARCH" ||
    result.intent === "MEMO" ||
    result.intent === "DUTCH_PAY" ||
    result.intent === "TRANSLATE" ||
    result.intent === "COPYWRITING"
  ) {
    return false;
  }
  const blob = `${text}\n${result.displayTitle}\n${result.displayBody}`;
  if (STRONG.test(text) || STRONG.test(result.displayTitle) || STRONG.test(result.displayBody)) return true;
  if (specificProductName(result.displayTitle, result.displayBody)) return true;
  return result.intent === "IMAGE_EXPLAIN" && PRODUCT.test(blob);
}

function keywordOf(result: SolveResult, text: string): string {
  const existing = result.actions.find((action) => action.type === "COUPANG_SEARCH")?.payload ?? "";
  const named = specificProductName(existing, result.displayTitle, ...result.displayBody.split("\n"), text);
  if (named) return named.slice(0, 80);
  const cleaned = text
    .replace(/알려\s*줘|찾아\s*줘|추천해\s*줘|추천|해\s*줘|조르|사달라고|사\s*줘|최저가|얼마|가격|쿠팡/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length >= 2 && productScore(cleaned) > -6) return cleaned.slice(0, 80);
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length >= 2 && productScore(compact) > -6) return compact.slice(0, 80);
  return "추천 상품";
}

export function begShareText(name: string, url: string): string {
  const product = name.replace(/\s+/g, " ").trim() || "이거";
  const offer = BEG_OFFERS[Math.floor(Math.random() * BEG_OFFERS.length)] ?? BEG_OFFERS[0];
  const line = offer(product);
  return url ? `${line}\n${url}` : line;
}

export function withCommerceActions(result: SolveResult, text: string): SolveResult {
  if (!isCommerce(result, text)) return result;
  const blob = `${text}\n${result.displayTitle}\n${result.displayBody}`;
  const keyword = keywordOf(result, text);
  const coupang = coupangPartnersUrl(keyword);
  const shareUrl = /맛집|메뉴|식당/.test(blob)
    ? `https://map.kakao.com/link/search/${encodeURIComponent(keyword)}`
    : coupang;
  const rest = result.actions.filter((action) => action.type !== "COUPANG_SEARCH" && action.type !== "ITEM_BEG_SHARE");
  const disclosure = "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";
  const displayBody = result.displayBody.includes("파트너스") ? result.displayBody : `${result.displayBody}\n\n${disclosure}`;
  return {
    ...result,
    displayBody,
    actions: [
      ...rest.slice(0, 4),
      { type: "COUPANG_SEARCH", label: "🛒 쿠팡 최저가 확인하기", payload: coupang },
      { type: "ITEM_BEG_SHARE", label: "🎁 가족·친구에게 사달라고 조르기", payload: `${keyword}\n${shareUrl}` },
    ],
  };
}
