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

const INSURANCE_FALLBACK = "https://www.fss.or.kr";
const AUTO_FALLBACK = "https://www.knia.or.kr";
const TELECOM_FALLBACK = "https://www.fss.or.kr";
const CARD_FALLBACK = "https://www.crefia.or.kr";
const HOME_FALLBACK = "https://www.consumer.go.kr";
const TRAVEL_FALLBACK = "https://korean.visitkorea.or.kr";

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

function httpsUrl(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() ?? "";
  return /^https:\/\//i.test(trimmed) ? trimmed : fallback;
}

export function affiliateOffer(category: SolveCategory | undefined): { label: string; href: string } | null {
  if (category === "medical_insurance") {
    return {
      label: "🏥 내 병원비 보험금 청구 & 무료 보장 점검",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_INSURANCE_URL, INSURANCE_FALLBACK),
    };
  }
  if (category === "auto_tax") {
    return {
      label: "🚗 내 차 다이렉트 보험료 1분 최저가 비교",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_AUTO_URL, AUTO_FALLBACK),
    };
  }
  if (category === "telecom_utility") {
    return {
      label: "📺 인터넷·가전 렌탈 최대 사은품·할인 확인",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_TELECOM_URL, httpsUrl(process.env.NEXT_PUBLIC_CPA_RENTAL_URL, TELECOM_FALLBACK)),
    };
  }
  if (category === "finance_card") {
    return {
      label: "💳 내 소비 패턴 맞춤 혜택 카드 비교하기",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_CARD_URL, CARD_FALLBACK),
    };
  }
  if (category === "home_service") {
    return {
      label: "🏠 우리 동네 무료 방문 견적 비교하기",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_HOME_URL, HOME_FALLBACK),
    };
  }
  if (category === "travel_stay") {
    return {
      label: "✈️ 최저가 숙소·여행 상품 바로 보기",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_TRAVEL_URL, TRAVEL_FALLBACK),
    };
  }
  return null;
}

export { coupangPartnersUrl as coupangUrl } from "@/lib/coupang";
