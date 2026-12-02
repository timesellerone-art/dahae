import type { SolveCategory } from "@/lib/types";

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
