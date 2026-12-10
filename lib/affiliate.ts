import { coupangPartnersUrl } from "@/lib/coupang";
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

export function productSearchQuery(result: { itemName?: string; displayTitle?: string; title?: string; coupang_keyword?: string }): string {
  const named = result.coupang_keyword?.replace(/\s+/g, " ").trim();
  if (named) return named;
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

function envUrl(...keys: string[]): string | null {
  for (const key of keys) {
    const trimmed = process.env[key]?.trim() ?? "";
    if (!trimmed || trimmed === "#" || trimmed === "undefined") continue;
    if (/^https:\/\//i.test(trimmed)) return trimmed;
  }
  return null;
}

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

type OfferCode =
  | "INSURANCE"
  | "CAR_INSURANCE"
  | "USED_CAR"
  | "LOAN_REFINANCE"
  | "TAX_REFUND"
  | "CARD"
  | "TELECOM_INTERNET"
  | "RENTAL"
  | "MOVING_CLEANING"
  | "TRAVEL_LIFESTYLE"
  | "BUSINESS_POS_TAX"
  | "LEGAL_CONSULT"
  | "PET_KIDS_CARE"
  | "HOME_SERVICE"
  | "CREDIT"
  | "SHOPPING_COUPANG";

const OFFER_META: Record<OfferCode, { keys: string[]; label: string; finance: boolean; coupang?: boolean }> = {
  INSURANCE: {
    keys: ["NEXT_PUBLIC_AFFILIATE_INSURANCE_URL", "NEXT_PUBLIC_CPA_INSURANCE_URL", "AFFILIATE_INSURANCE_URL"],
    label: "보장 조건 비교 페이지로 이동",
    finance: true,
  },
  CAR_INSURANCE: {
    keys: ["NEXT_PUBLIC_AFFILIATE_CAR_INSURANCE_URL", "NEXT_PUBLIC_CPA_AUTO_URL"],
    label: "자동차보험 조건 비교 페이지로 이동",
    finance: true,
  },
  USED_CAR: { keys: ["NEXT_PUBLIC_AFFILIATE_USED_CAR_URL"], label: "내 차 시세 정보 확인하기", finance: false },
  LOAN_REFINANCE: { keys: ["NEXT_PUBLIC_AFFILIATE_LOAN_URL"], label: "대출 금리 조건 비교 페이지로 이동", finance: true },
  TAX_REFUND: { keys: ["NEXT_PUBLIC_AFFILIATE_TAX_URL"], label: "세금 환급 정보 확인하기", finance: false },
  CARD: {
    keys: ["NEXT_PUBLIC_AFFILIATE_CARD_URL", "NEXT_PUBLIC_CPA_CARD_URL", "AFFILIATE_CARD_URL"],
    label: "카드 혜택 정보 확인하기",
    finance: true,
  },
  TELECOM_INTERNET: {
    keys: ["NEXT_PUBLIC_AFFILIATE_TELECOM_URL", "NEXT_PUBLIC_CPA_TELECOM_URL"],
    label: "인터넷·통신 조건 정보 확인하기",
    finance: false,
  },
  RENTAL: {
    keys: ["NEXT_PUBLIC_AFFILIATE_RENTAL_URL", "NEXT_PUBLIC_CPA_RENTAL_URL", "AFFILIATE_RENTAL_URL"],
    label: "렌탈 혜택 정보 확인하기",
    finance: false,
  },
  MOVING_CLEANING: {
    keys: ["NEXT_PUBLIC_AFFILIATE_MOVING_URL"],
    label: "이사·입주 견적 정보 확인하기",
    finance: false,
  },
  HOME_SERVICE: {
    keys: ["NEXT_PUBLIC_AFFILIATE_HOME_SERVICE_URL"],
    label: "수리·청소 견적 정보 확인하기",
    finance: false,
  },
  CREDIT: {
    keys: ["NEXT_PUBLIC_AFFILIATE_CREDIT_URL"],
    label: "대출·카드 조건 비교 페이지로 이동",
    finance: true,
  },
  TRAVEL_LIFESTYLE: {
    keys: ["NEXT_PUBLIC_AFFILIATE_TRAVEL_URL", "NEXT_PUBLIC_CPA_TRAVEL_URL"],
    label: "숙박·항공 비교 페이지로 이동",
    finance: false,
  },
  BUSINESS_POS_TAX: {
    keys: ["NEXT_PUBLIC_AFFILIATE_BUSINESS_URL"],
    label: "사업자·세금계산서 정보 확인하기",
    finance: false,
  },
  LEGAL_CONSULT: {
    keys: ["NEXT_PUBLIC_AFFILIATE_LEGAL_URL"],
    label: "법률 상담 정보 확인하기",
    finance: false,
  },
  PET_KIDS_CARE: {
    keys: ["NEXT_PUBLIC_AFFILIATE_PET_KIDS_URL"],
    label: "펫·육아 혜택 정보 확인하기",
    finance: false,
  },
  SHOPPING_COUPANG: { keys: [], label: "관련 상품 최저가 보기", finance: false, coupang: true },
};

function trackingKey(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "lase.kr" || host.endsWith(".lase.kr") || host === "newtip.net" || host.endsWith(".newtip.net")) return "u_id";
  } catch {
    // 주소가 아니면 기본 키를 쓴다.
  }
  const key = process.env.NEXT_PUBLIC_AFFILIATE_SUBID_KEY?.trim() || "subid";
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
  if (/항공|숙박|여행/.test(text)) return "travel";
  if (/계약/.test(text)) return "contract";
  return "doc";
}

function shoppingKeyword(text: string): string {
  if (/혈압|혈당/.test(text)) return "혈압계";
  if (/건강검진|처방전|영양/.test(text)) return "영양제";
  if (/동물|반려|펫/.test(text)) return "반려동물 용품";
  if (/자동차|정비|타이어/.test(text)) return "차량용품";
  if (/이사|입주|잔금/.test(text)) return "이사 박스";
  if (/생필품|마트|식당|카페/.test(text)) return "생필품";
  return "생활용품";
}

function offerHref(meta: { keys: string[]; coupang?: boolean }, code: OfferCode, slug: string, keyword: string): string | null {
  const raw = meta.coupang ? coupangPartnersUrl(keyword) : envUrl(...meta.keys);
  return raw ? tracked(raw, code, slug) : null;
}

export function documentAffiliateOffers(text: string, hint?: string | null): AffiliateLink[] {
  const q = compact(`${hint || ""}\n${text}`);
  const scores = new Map<OfferCode, number>();
  const add = (code: OfferCode, amount: number) => scores.set(code, (scores.get(code) ?? 0) + amount);
  if (/보험\s*증권|보험증권|보험\s*약관|진료비|건강검진|처방전|실손|진단서/.test(q)) add("INSURANCE", 5);
  if (/자동차\s*보험|차량\s*보험|다이렉트\s*보험|주유\s*영수증|정비\s*영수증|과태료/.test(q)) add("CAR_INSURANCE", 6);
  if (/자동차\s*등록|자동차등록증|정비\s*명세|노후\s*차|주행거리|중고차/.test(q)) add("USED_CAR", 5);
  if (/부채\s*증명|전세\s*자금|급여\s*명세|원천징수/.test(q)) add("LOAN_REFINANCE", 4);
  if (/대출|신용카드|신용\s*카드|금융\s*고지|이자\s*고지|명세서|카드\s*명세/.test(q)) add("CREDIT", 7);
  if (/원천징수|종합소득|부가세|재산세|연말정산|세금\s*고지|환급/.test(q)) add("TAX_REFUND", 5);
  if (/영수증|결제\s*내역|마트|식당|카페|주유|배달|할부/.test(q) && !/명세서|신용카드|금융\s*고지/.test(q)) add("CARD", 4);
  if (/통신비|휴대폰|인터넷|IPTV|약정\s*만료|알뜰폰|결합/.test(q)) add("TELECOM_INTERNET", 5);
  if (/전세(?!계)|임대차/.test(q)) add("TELECOM_INTERNET", 2);
  if (/렌탈|정수기|비데|가전\s*견적|사무\s*기기|할부/.test(q)) add("RENTAL", 5);
  if (/이사|전입|임대차|부동산|전세(?!계)/.test(q)) add("MOVING_CLEANING", 6);
  if (/인테리어|수리|청소|설비|보일러|에어컨/.test(q)) add("HOME_SERVICE", 6);
  if (/항공권|항공|숙박|여행|예약\s*확인|예약확인|바우처|청첩|예식|상조/.test(q)) add("TRAVEL_LIFESTYLE", 6);
  if (/사업자\s*(등록|계약)|세금계산서|인증서|가맹|식자재|포스|단말기/.test(q)) add("BUSINESS_POS_TAX", 6);
  if (/내용증명|지급명령|소장|독촉|임금\s*체불|전세\s*사기/.test(q)) add("LEGAL_CONSULT", 6);
  if (/동물\s*병원|반려|펫|산후조리|어린이집|학원비/.test(q)) add("PET_KIDS_CARE", 6);
  if (/건강검진|처방전|영양제|혈압|생필품|이사|반려|자동차/.test(q)) add("SHOPPING_COUPANG", 3);
  if (/영수증/.test(q) && !/진료비|보험|세금|통신|대출|임대|자동차|동물|학원|산후|내용증명|사업자|가맹/.test(q)) {
    add("CARD", 6);
    add("SHOPPING_COUPANG", 5);
  }
  if (hint === "insurance") add("INSURANCE", 3);
  if (hint === "auto") add("CAR_INSURANCE", 3);
  if (hint === "receipt") add("CARD", 3);
  if (hint === "bill") add("TAX_REFUND", 2);
  if (hint === "telecom") add("TELECOM_INTERNET", 3);
  if (hint === "contract") {
    add("LOAN_REFINANCE", 2);
    add("MOVING_CLEANING", 2);
  }
  if (hint === "quote") add("HOME_SERVICE", 3);
  const slug = docSlug(q);
  const ranked = [...scores.entries()].filter(([, score]) => score > 0).sort((left, right) => right[1] - left[1]);
  const links: AffiliateLink[] = [];
  for (const [code] of ranked) {
    if (links.length >= 2) break;
    const meta = OFFER_META[code];
    const href = offerHref(meta, code, slug, shoppingKeyword(q));
    if (!href) continue;
    links.push({
      label: meta.coupang ? `${shoppingKeyword(q)} 최저가 보기` : meta.label,
      href,
      disclosure: meta.finance ? FINANCE_AFFILIATE_DISCLOSURE : LIFE_AFFILIATE_DISCLOSURE,
    });
  }
  return links;
}

export function documentAffiliateOffer(text: string, hint?: string | null): AffiliateLink | null {
  return documentAffiliateOffers(text, hint)[0] ?? null;
}

function offer(label: string, href: string | null, disclosure: string): AffiliateLink | null {
  return href ? { label, href, disclosure } : null;
}

export function affiliateOffer(category: SolveCategory | undefined): AffiliateLink | null {
  if (category === "medical_insurance") {
    return offer(
      "보장 조건 비교 페이지로 이동",
      envUrl("NEXT_PUBLIC_AFFILIATE_INSURANCE_URL", "NEXT_PUBLIC_CPA_INSURANCE_URL", "AFFILIATE_INSURANCE_URL"),
      FINANCE_AFFILIATE_DISCLOSURE,
    );
  }
  if (category === "auto_tax") {
    return offer(
      "자동차보험 조건 비교 페이지로 이동",
      envUrl("NEXT_PUBLIC_AFFILIATE_CAR_INSURANCE_URL", "NEXT_PUBLIC_CPA_AUTO_URL"),
      FINANCE_AFFILIATE_DISCLOSURE,
    );
  }
  if (category === "telecom_utility") {
    return offer(
      "인터넷·통신 조건 정보 확인하기",
      envUrl("NEXT_PUBLIC_AFFILIATE_TELECOM_URL", "NEXT_PUBLIC_CPA_TELECOM_URL"),
      LIFE_AFFILIATE_DISCLOSURE,
    );
  }
  if (category === "finance_card") {
    return offer(
      "카드 혜택 정보 확인하기",
      envUrl("NEXT_PUBLIC_AFFILIATE_CARD_URL", "NEXT_PUBLIC_CPA_CARD_URL", "AFFILIATE_CARD_URL"),
      FINANCE_AFFILIATE_DISCLOSURE,
    );
  }
  if (category === "home_service") {
    return offer(
      "수리·청소 견적 정보 확인하기",
      envUrl("NEXT_PUBLIC_AFFILIATE_HOME_SERVICE_URL"),
      LIFE_AFFILIATE_DISCLOSURE,
    );
  }
  if (category === "travel_stay") {
    return offer(
      "여행·생활 정보 확인하기",
      envUrl("NEXT_PUBLIC_AFFILIATE_TRAVEL_URL", "NEXT_PUBLIC_CPA_TRAVEL_URL"),
      LIFE_AFFILIATE_DISCLOSURE,
    );
  }
  return null;
}

export { coupangPartnersUrl as coupangUrl } from "@/lib/coupang";
