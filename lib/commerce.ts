import { coupangPartnersUrl } from "@/lib/coupang";
import type { SolveResult } from "@/lib/types";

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
  return result.intent === "IMAGE_EXPLAIN" && PRODUCT.test(blob);
}

function keywordOf(result: SolveResult, text: string): string {
  const existing = result.actions.find((action) => action.type === "COUPANG_SEARCH")?.payload ?? "";
  if (existing && !/^https?:\/\//.test(existing)) {
    const trimmed = existing.replace(/\s+/g, " ").trim();
    if (trimmed) return trimmed.slice(0, 40);
  }
  const cleaned = text
    .replace(/알려\s*줘|찾아\s*줘|추천해\s*줘|추천|해\s*줘|조르|사달라고|사\s*줘|최저가|얼마|가격|쿠팡/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length >= 2) return cleaned.slice(0, 40);
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length >= 2) return compact.slice(0, 40);
  return "추천 상품";
}

function begLine(keyword: string, blob: string, url: string): string {
  const name = keyword || "이거";
  if (/맛집|메뉴|식당/.test(blob)) {
    return `${name}, 오늘은 네가 사 주면 내가 맛있게 먹을게.\n${url}`;
  }
  if (/영양제|영양|건강/.test(blob)) {
    return `${name} 하나만 채워 주면 내가 매일 꼭 챙겨 먹을게.\n${url}`;
  }
  if (/냉장고|재료|요리/.test(blob)) {
    return `${name}만 있으면 오늘 저녁이 살아나요. 사다 줄래요?\n${url}`;
  }
  return `${name} 보고 눈이 번쩍했어요. 하나만 사 주면 오늘 설거지 할게요.\n${url}`;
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
      { type: "ITEM_BEG_SHARE", label: "🎁 가족·친구에게 사달라고 조르기", payload: begLine(keyword, blob, shareUrl) },
    ],
  };
}
