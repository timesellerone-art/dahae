import type { SolveResult } from "@/lib/types";

const GENERIC_PRODUCT = new Set([
  "프로틴바",
  "단백질바",
  "프로틴",
  "과자",
  "음료",
  "생수",
  "우유",
  "빵",
  "라면",
  "상품",
  "제품",
  "간식",
  "음식",
  "영양제",
  "건강식품",
  "추천상품",
  "추천 상품",
  "마트",
  "식품",
]);

const ASK_NOISE = /사달라고|조르|사진이야|사진|알려\s*줘|추천|최저가|쿠팡|해\s*줘|부탁|검색어/;

export function cleanProductName(value: string): string {
  const line = value
    .split("\n")
    .map((item) => item.trim())
    .find(Boolean);
  if (!line || /^https?:\/\//i.test(line)) return "";
  return line
    .replace(/^검색어:\s*/, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[🛒🎁]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function productScore(value: string): number {
  const name = cleanProductName(value);
  if (name.length < 2) return -20;
  const compact = name.replace(/\s/g, "");
  if (GENERIC_PRODUCT.has(name) || GENERIC_PRODUCT.has(compact)) return -10;
  let score = 0;
  if (/\d+\s?(g|mg|kg|ml|l|팩|개입|개|포|입)\b/i.test(name)) score += 4;
  if (name.split(" ").length >= 2) score += 3;
  if (name.length >= 8) score += 2;
  if (name.length <= 3) score -= 2;
  if (ASK_NOISE.test(name)) score -= 6;
  return score;
}

export function specificProductName(...candidates: string[]): string {
  const best = candidates
    .map((value) => cleanProductName(value))
    .filter((value, index, all) => value && all.indexOf(value) === index)
    .map((value) => ({ value, score: productScore(value) }))
    .sort((left, right) => right.score - left.score)[0];
  if (!best || best.score < 2) return "";
  return best.value;
}

export function applyExactProductKeyword(result: SolveResult, hasImage: boolean): SolveResult {
  const productIntent =
    hasImage || result.intent === "PRICE_CHECK" || result.intent === "SOCIAL_REQUEST" || result.intent === "IMAGE_EXPLAIN";
  if (!productIntent || result.riskLevel === "DANGER") return result;
  const current = result.actions.find((action) => action.type === "COUPANG_SEARCH")?.payload ?? "";
  const asked =
    result.intent === "PRICE_CHECK" ||
    result.intent === "SOCIAL_REQUEST" ||
    result.actions.some((action) => action.type === "COUPANG_SEARCH" || action.type === "ITEM_BEG_SHARE");
  const keyword = specificProductName(current, result.displayTitle, ...result.displayBody.split("\n"));
  const packaged = /\d+\s?(g|mg|kg|ml|l|팩|개입|개|포|입)\b/i.test(keyword) || keyword.split(" ").filter(Boolean).length >= 3;
  if (!keyword || (!asked && !packaged)) return result;
  const title = cleanProductName(result.displayTitle);
  const displayTitle = productScore(title) + 1 < productScore(keyword) ? keyword : result.displayTitle;
  const displayBody = result.displayBody.includes(keyword) ? result.displayBody : `${keyword}\n\n${result.displayBody}`;
  const actions = result.actions.some((action) => action.type === "COUPANG_SEARCH")
    ? result.actions.map((action) => (action.type === "COUPANG_SEARCH" ? { ...action, payload: keyword } : action))
    : result.actions;
  return { ...result, displayTitle, displayBody, actions };
}

export function coupangPartnerParams(pageKey?: string): URLSearchParams {
  const tag = process.env.COUPANG_PARTNER_TAG || process.env.NEXT_PUBLIC_COUPANG_PARTNER_TAG || "";
  const params = new URLSearchParams({ subid: "dahaeapp" });
  if (pageKey) params.set("pageKey", pageKey);
  if (tag) params.set("lptag", tag);
  return params;
}

export function coupangPartnersUrl(keyword: string): string {
  const pageKey = specificProductName(keyword) || cleanProductName(keyword) || keyword.trim().slice(0, 80) || "추천 상품";
  return `https://link.coupang.com/re/AFFSRP?${coupangPartnerParams(pageKey).toString()}`;
}

const PRODUCT_HREF = /(?:https?:\/\/(?:www\.)?coupang\.com)?\/vp\/products\/(\d+)(\?[^"'\\\s<>]*)?/g;

export function firstCoupangProductUrl(html: string): string | null {
  const text = html.replace(/\\u0026/g, "&").replace(/\\u002F/g, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const hits: { url: string; rank: string | null }[] = [];
  for (const match of text.matchAll(PRODUCT_HREF)) {
    const params = new URLSearchParams((match[2] ?? "").replace(/^\?/, ""));
    const keep = new URLSearchParams();
    const itemId = params.get("itemId");
    const vendorItemId = params.get("vendorItemId");
    if (itemId) keep.set("itemId", itemId);
    if (vendorItemId) keep.set("vendorItemId", vendorItemId);
    const query = keep.size ? `?${keep.toString()}` : "";
    hits.push({ url: `https://www.coupang.com/vp/products/${match[1]}${query}`, rank: params.get("rank") });
  }
  const picked = hits.find((hit) => hit.rank === "1") ?? hits[0];
  return picked?.url ?? null;
}

export function coupangProductAffiliateUrl(productUrl: string): string {
  const url = new URL(productUrl);
  coupangPartnerParams().forEach((value, key) => {
    url.searchParams.set(key, value);
  });
  return url.toString();
}
