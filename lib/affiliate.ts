import type { ActionMode, SolveCategory } from "@/lib/types";

const HEALTH_SELLABLE = /점안액|인공\s*눈물|영양제|비타민|홍삼|유산균|루테인|오메가\s*-?\s*3|밴드|마스크|파스|구강\s*청결제|프로폴리스/;
const PHARMACY_OTC = /전문\s*의약품|처방약|약봉투|조제약|항생제|감기약|해열제|진통제|소화제|연고/;
const SMISHING = /스미싱|피싱|사기\s*문자|택배\s*사칭|부고\s*문자|청첩장\s*링크|검찰|경찰|법원\s*출석|카드\s*승인\s*문자|링크\s*(?:눌러|누르)/;
const GIFT = /도서|(^|[^가-힣])책([^가-힣]|$)|소설|사료|간식|꽃다발|화환|꽃배달|어버이날\s*선물|생일\s*선물/;
const MEDICAL = /병원비|실비|실손|보험금\s*청구|보험\s*비교|보험\s*약관|진단서|수술\s*확인서|입원|영수증|진료비|약제비/;
const MEDICAL_PHOTO = /병원|수술/;
const AUTO = /자동차\s*보험|다이렉트\s*보험|자동차세|과태료|범칙금|타이어|엔진\s*오일/;
const TELECOM = /인터넷\s*가입|인터넷\s*변경|인터넷\s*약정|통신비\s*할인|정수기\s*렌탈|공기청정기\s*렌탈|비데\s*렌탈|안마의자\s*렌탈|가전\s*렌탈|통신\s*요금\s*고지서/;
const FINANCE = /신용카드\s*추천|카드\s*추천|체크카드|연회비\s*비교|예적금|적금|금리|대출/;
const HOME = /이사\s*견적|입주\s*청소|보일러\s*수리|에어컨\s*청소|인테리어|상조|장례/;
const TRAVEL = /펜션|호텔|효도\s*관광|패키지\s*여행|항공권|숙소|제주도\s*여행/;
const SHOPPING = /최저가|가격|얼마|사\s*줘|구매|생필품|식품|마트/;

export const PHARMACY_MAP_URL = "https://m.map.naver.com/search2/search.naver?query=열린약국";

const DOC_NOUN = /약관|서류|고지서|영수증|약봉투|처방전|계약서|안내문/;
const DOC_VERB = /확인|설명|봐\s*줘|읽어|풀이|해석/;
const BLURRY = /흐려|흐릿|잘 안 보여|글자가 안|판독할 수 없/;

export const NEED_PHOTO_COPY = "아직 서류를 보지 못했어요. 아래 버튼을 눌러 서류를 비춰 찍어주시면 알기 쉽게 정리해 드릴게요!";
export const BLURRY_COPY = "글씨가 흐려서 잘 안 보여요. 밝은 곳에서 글자가 크게 나오게 다시 찍어주세요!";

const EXPLAIN_TAIL = /약사|의사|안내|참고용|이에요|제품이에요/;

export function productSearchQuery(result: { itemName?: string; displayTitle?: string; title?: string }): string {
  const titleSource = result.displayTitle || result.title || "";
  const titleLine = titleSource.split("\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
  const productQuery = (result.itemName || titleSource).replace(/\s+/g, " ").trim();
  if (!productQuery || EXPLAIN_TAIL.test(productQuery)) return titleLine;
  return productQuery;
}

export function isShoppingCategory(category: SolveCategory | undefined): boolean {
  return category === "shopping_general" || category === "shopping_health" || category === "shopping_gift";
}

export function isCpaCategory(category: SolveCategory | undefined): boolean {
  return (
    category === "medical_insurance" ||
    category === "auto_tax" ||
    category === "telecom_utility" ||
    category === "finance_card" ||
    category === "home_service" ||
    category === "travel_stay"
  );
}

function compact(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function concreteProduct(value: string): boolean {
  const name = compact(value);
  if (name.length < 4 || !/[가-힣]/.test(name)) return false;
  if (/알려|추천해|어때|뭐야|방법|확인해|흐려|안 보여|판독/.test(name)) return false;
  if (/^(사진|사진을 받았어요|문서|안내|상품|제품|고지서|영수증)$/.test(name)) return false;
  if (/\d+\s?(?:mg|kg|ml|g|l|팩|개입|포|관|입|개)(?![\dA-Za-z])/i.test(name)) return true;
  const words = name.split(" ").filter((word) => word.length >= 2);
  return words.length >= 2 && name.length >= 6;
}

export function normalizeCategory(
  userQuery: string,
  hasImage = false,
  seen?: { title?: string; itemName?: string },
): SolveCategory {
  const written = compact(userQuery);
  const title = compact(seen?.title ?? "");
  const itemName = compact(seen?.itemName ?? "");
  const broad = hasImage || written.length === 0;
  const query = broad ? compact([written, title, itemName].filter(Boolean).join("\n")) : written;
  if (PHARMACY_OTC.test(query) && !HEALTH_SELLABLE.test(query)) return "pharmacy_otc";
  if (SMISHING.test(query)) return "smishing_guard";
  if (HEALTH_SELLABLE.test(query)) return "shopping_health";
  if (GIFT.test(query) || (broad && /선물/.test(query))) return "shopping_gift";
  if (MEDICAL.test(query) || (broad && MEDICAL_PHOTO.test(query))) return "medical_insurance";
  if (AUTO.test(query) || (broad && /다이렉트/.test(query))) return "auto_tax";
  if (TELECOM.test(query)) return "telecom_utility";
  if (FINANCE.test(query)) return "finance_card";
  if (HOME.test(query)) return "home_service";
  if (TRAVEL.test(query)) return "travel_stay";
  if (broad && /보험|약관|증권/.test(query)) return "medical_insurance";
  if (SHOPPING.test(query) || (hasImage && /상품|가전|식품|생필품/.test(query))) return "shopping_general";
  if (hasImage && concreteProduct(itemName)) return "shopping_general";
  return "general";
}

export function resolveActionMode(input: {
  userQuery: string;
  title: string;
  body: string;
  hasImage: boolean;
  category: SolveCategory;
  modelMode?: string;
}): ActionMode {
  const query = input.userQuery;
  if (!input.hasImage && DOC_NOUN.test(query) && DOC_VERB.test(query)) return "need_photo";
  if (input.hasImage && (input.modelMode === "blurry_photo" || BLURRY.test(`${input.title}\n${input.body}`))) return "blurry_photo";
  if (/써\s*줘|적어\s*줘|작성/.test(query) && /문자|카톡|멘트|문장|메일|답장|거절/.test(query)) return "draft_copy";
  if (/거절/.test(query) && /문자|카톡|멘트/.test(query)) return "draft_copy";
  if (isShoppingCategory(input.category)) return "product_analyzed";
  if (input.hasImage) return "doc_analyzed";
  return "simple_qa";
}

function httpsUrl(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed === "#" || trimmed === "undefined") return null;
  return /^https:\/\//i.test(trimmed) ? trimmed : null;
}

const FALLBACK_MOVING_URL = "https://dbdbdeep.com/ma/link.php?lncd=S00280362TC06129895V";
const FALLBACK_HOME_SERVICE_URL = "https://lase.kr/click.php?m=soomgo&a=A100711543&l=0000";
const FALLBACK_TRAVEL_URL = "https://lase.kr/click.php?m=hcombine2&a=A100711543&l=0000";
const FALLBACK_BUSINESS_URL = "https://newtip.net/click.php?m=signgate&a=A100711543&l=0000";
const FALLBACK_CREDIT_URL = "https://newtip.net/click.php?m=allcredit&a=A100711543&l=0000";

const MOVING_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_MOVING_URL) ?? FALLBACK_MOVING_URL;
const HOME_SERVICE_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_HOME_SERVICE_URL) ?? FALLBACK_HOME_SERVICE_URL;
const TRAVEL_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_TRAVEL_URL) ?? FALLBACK_TRAVEL_URL;
const BUSINESS_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_BUSINESS_URL) ?? FALLBACK_BUSINESS_URL;
const CREDIT_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_CREDIT_URL) ?? FALLBACK_CREDIT_URL;
const AFFILIATE_SUBID_KEY = process.env.NEXT_PUBLIC_AFFILIATE_SUBID_KEY;

export type DocTopic = "insurance" | "auto" | "receipt" | "bill" | "quote" | "contract" | "telecom" | "";

export type AffiliateLink = { label: string; href: string; disclosure: string };

export const FINANCE_AFFILIATE_DISCLOSURE =
  "본 안내는 정보 제공 목적이며, 제휴사를 통해 일정 수수료를 제공받을 수 있습니다. 계약 전 상품설명서 및 약관을 반드시 확인하세요.";
export const LIFE_AFFILIATE_DISCLOSURE =
  "이 안내는 제휴 마케팅 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";
export const AI_REPORT_NOTE = "본 분석 결과는 AI 참고용 요약이며 법적·금융적 효력을 갖지 않습니다.";

export function documentTopic(text: string): DocTopic {
  const q = compact(text);
  if (/통신비|통신\s*요금|통신\s*고지|인터넷\s*(가입|약정|요금|변경)|가전\s*렌탈|정수기\s*렌탈|공기청정기\s*렌탈|비데\s*렌탈|안마의자\s*렌탈|렌탈\s*계약/.test(q)) return "telecom";
  if (/자동차\s*보험|차량\s*보험|다이렉트\s*보험|자동차세|과태료|범칙금|교통사고|자동차|내\s*차|승용차|자가용/.test(q)) return "auto";
  if (/보험\s*증권|보험증권|보험\s*약관|처방전|진단서|실손|건강검진|진료비|병원\s*영수증|약제비|보험금/.test(q)) return "insurance";
  if (/결제\s*내역|카드\s*명세|카드\s*추천|신용카드|체크카드|연회비|생활비|공과금|전기\s*요금|가스\s*요금|수도\s*요금|관리비|영수증/.test(q)) return "receipt";
  if (/고지서|세금\s*고지/.test(q)) return "bill";
  if (/계약서|임대차|전세(?!계)|월세|근로\s*계약|용역\s*계약|부동산|인테리어|가전\s*설치|이사|원상복구|위약금|견적서/.test(q)) return "contract";
  return "";
}

type OfferCode = "MOVING" | "HOME_SERVICE" | "TRAVEL" | "BUSINESS" | "CREDIT";

const OFFER_META: Record<OfferCode, { url: string | null; label: string; finance: boolean }> = {
  MOVING: { url: MOVING_URL, label: "포장이사 무료 견적 비교하기", finance: false },
  HOME_SERVICE: { url: HOME_SERVICE_URL, label: "전문가 무료 견적 받아보기", finance: false },
  TRAVEL: { url: TRAVEL_URL, label: "항공·숙박 최저가 한눈에 비교", finance: false },
  BUSINESS: { url: BUSINESS_URL, label: "사업자 공동인증서 빠른 발급", finance: false },
  CREDIT: { url: CREDIT_URL, label: "내 신용점수·카드 혜택 무료 확인", finance: true },
};

function trackingKey(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "lase.kr" || host.endsWith(".lase.kr") || host === "newtip.net" || host.endsWith(".newtip.net")) return "u_id";
  } catch {
    // 주소가 아니면 subid 를 쓴다.
  }
  const key = AFFILIATE_SUBID_KEY?.trim() || "subid";
  return /^[\w.-]{1,40}$/.test(key) ? key : "subid";
}

function tracked(url: string, code: OfferCode, docType: string): string {
  const key = trackingKey(url);
  const hashAt = url.indexOf("#");
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const queryAt = base.indexOf("?");
  const path = queryAt >= 0 ? base.slice(0, queryAt) : base;
  const params = new URLSearchParams(queryAt >= 0 ? base.slice(queryAt + 1) : "");
  if (!params.has(key)) params.set(key, `obra_${code.toLowerCase()}_${docType}`);
  const query = params.toString();
  return query ? `${path}?${query}${hash}` : `${path}${hash}`;
}

function docSlug(text: string): string {
  if (/전세(?!계)|임대차|매매/.test(text)) return "lease";
  if (/건강검진|진료/.test(text)) return "health";
  if (/자동차/.test(text)) return "car";
  if (/대출|이자/.test(text)) return "loan";
  if (/세금|원천/.test(text)) return "tax";
  if (/통신|인터넷/.test(text)) return "telecom";
  if (/영수증|결제/.test(text)) return "receipt";
  if (/항공|호텔|숙박|여행/.test(text)) return "travel";
  if (/계약/.test(text)) return "contract";
  return "doc";
}

function offerHref(code: OfferCode, slug: string): string | null {
  const raw = OFFER_META[code].url;
  return raw ? tracked(raw, code, slug) : null;
}

const TRAVEL_ASK = /항공권|항공|호텔|숙박|여행/;
const HOME_ASK = /인테리어|시공|집\s*수리|수리\s*견적|청소|생활\s*견적|설비|보일러|에어컨/;

export function documentAffiliateOffers(text: string, hint?: string | null, userQuery?: string | null): AffiliateLink[] {
  const query = compact(userQuery || "");
  const body = compact(`${hint || ""}\n${text}`);
  const travelAsked = TRAVEL_ASK.test(query);
  const scores = new Map<OfferCode, number>();
  const add = (code: OfferCode, amount: number) => scores.set(code, (scores.get(code) ?? 0) + amount);
  const scoreSource = (source: string, weight: number, fromBody: boolean) => {
    if (!source) return;
    if (/포장\s*이사|이사|전입|임대차|부동산\s*계약|전세(?!계)|월세\s*계약/.test(source)) add("MOVING", weight);
    if (HOME_ASK.test(source) && !/자동차|차량/.test(source) && !(fromBody && travelAsked)) add("HOME_SERVICE", weight);
    if (TRAVEL_ASK.test(source)) add("TRAVEL", weight);
    if (/사업자|세금계산서|인증서/.test(source)) add("BUSINESS", weight);
    if (/대출|신용카드|신용\s*카드|금융\s*고지|이자\s*고지|카드\s*명세|명세서/.test(source)) add("CREDIT", weight);
  };
  scoreSource(query, 10, false);
  scoreSource(body, 4, true);
  if (travelAsked) {
    for (const code of [...scores.keys()]) {
      if (code !== "TRAVEL" && (scores.get(code) ?? 0) < 10) scores.delete(code);
    }
    scores.delete("HOME_SERVICE");
    add("TRAVEL", 10);
  }
  const slug = docSlug(query || body);
  const ranked = [...scores.entries()].filter(([, score]) => score > 0).sort((left, right) => right[1] - left[1]);
  const links: AffiliateLink[] = [];
  for (const [code] of ranked) {
    if (links.length >= 2) break;
    const meta = OFFER_META[code];
    const href = offerHref(code, slug);
    if (!href) continue;
    links.push({
      label: meta.label,
      href,
      disclosure: meta.finance ? FINANCE_AFFILIATE_DISCLOSURE : LIFE_AFFILIATE_DISCLOSURE,
    });
  }
  return links;
}

export function documentAffiliateOffer(text: string, hint?: string | null): AffiliateLink | null {
  return documentAffiliateOffers(text, hint)[0] ?? null;
}
