import type { ActionMode, SolveCategory } from "@/lib/types";

const MEDICAL = /약봉투|병원비|보험증권|처방전|진료비|보험금|병원\s*영수증/;
const AUTO = /자동차세|과태료|정비\s*명세|자동차\s*보험|범칙금/;
const TELECOM = /통신비|전기세|전기\s*요금|관리비|가전\s*렌탈|인터넷\s*요금|가스\s*요금|수도\s*요금/;
const SHOPPING = /최저가|쿠팡|상품|단백질|프로틴|기프티콘|마트|구매/;
const FORCE_MEDICAL = /보험|실비|약관|청구|병원|진료|처방|약봉투|의사|약사/;
const FORCE_AUTO = /자동차세|과태료|범칙금|정비|타이어|차량|운전자/;
const FORCE_TELECOM = /통신비|요금제|인터넷|전기\s*요금|관리비|가스\s*요금|렌탈|정수기|고지서/;
const FORCE_GENERAL = /스미싱|문자|사기|택배\s*사칭|링크\s*의심|약국|영업시간|번역|일정(?!액)|메모|날씨/;

const INSURANCE_FALLBACK = "https://www.fss.or.kr";
const AUTO_FALLBACK = "https://www.knia.or.kr";
const RENTAL_FALLBACK = "https://www.fss.or.kr";

export function classifySolveCategory(text: string, modelCategory?: string): SolveCategory {
  const blob = text.replace(/\s+/g, " ");
  if (MEDICAL.test(blob)) return "medical_insurance";
  if (AUTO.test(blob)) return "auto_tax";
  if (TELECOM.test(blob)) return "telecom_utility";
  if (SHOPPING.test(blob)) return "shopping";
  if (
    modelCategory === "shopping" ||
    modelCategory === "medical_insurance" ||
    modelCategory === "auto_tax" ||
    modelCategory === "telecom_utility" ||
    modelCategory === "general"
  ) {
    return modelCategory;
  }
  return "general";
}

export function normalizeCategory(
  rawCategory: string | undefined,
  title: string,
  body: string,
  userQuery: string,
): SolveCategory {
  const blob = `${userQuery}\n${title}\n${body}`;
  if (FORCE_MEDICAL.test(blob)) return "medical_insurance";
  if (FORCE_AUTO.test(blob)) return "auto_tax";
  if (FORCE_TELECOM.test(blob)) return "telecom_utility";
  if (FORCE_GENERAL.test(blob)) return "general";
  if (
    rawCategory === "shopping" ||
    rawCategory === "medical_insurance" ||
    rawCategory === "auto_tax" ||
    rawCategory === "telecom_utility" ||
    rawCategory === "general"
  ) {
    return rawCategory;
  }
  return "general";
}

const DOC_NOUN = /약관|서류|고지서|영수증|약봉투|처방전|계약서|안내문/;
const DOC_VERB = /확인|설명|봐\s*줘|읽어|풀이|해석/;
const BLURRY = /흐려|흐릿|잘 안 보여|글자가 안|판독할 수 없/;

export const NEED_PHOTO_COPY = "아직 서류를 보지 못했어요. 아래 버튼을 눌러 서류를 비춰 찍어주시면 알기 쉽게 정리해 드릴게요!";
export const BLURRY_COPY = "글씨가 흐려서 잘 안 보여요. 밝은 곳에서 글자가 크게 나오게 다시 찍어주세요!";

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
  if (input.category === "shopping" || /최저가/.test(query)) return "product_analyzed";
  if (input.hasImage) return "doc_analyzed";
  return "simple_qa";
}

export function categoryForQuery(category: SolveCategory, userQuery: string): SolveCategory {
  if (/최저가/.test(userQuery) && !DOC_NOUN.test(userQuery) && !/보험|실비|병원|자동차세|과태료|통신비|고지서/.test(userQuery)) {
    return "shopping";
  }
  return category;
}

function httpsUrl(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() ?? "";
  return /^https:\/\//i.test(trimmed) ? trimmed : fallback;
}

export function affiliateOffer(category: SolveCategory | undefined): { label: string; href: string } | null {
  if (category === "medical_insurance") {
    return {
      label: "내 병원비 보험금 청구 & 무료 보장 점검하기",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_INSURANCE_URL, INSURANCE_FALLBACK),
    };
  }
  if (category === "auto_tax") {
    return {
      label: "내 차 다이렉트 보험료 1분 비교하기",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_AUTO_URL, AUTO_FALLBACK),
    };
  }
  if (category === "telecom_utility") {
    return {
      label: "인터넷·가전 렌탈 월 요금 할인 혜택 확인하기",
      href: httpsUrl(process.env.NEXT_PUBLIC_CPA_RENTAL_URL, RENTAL_FALLBACK),
    };
  }
  return null;
}
