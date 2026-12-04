export const FREE_DAILY_LIMIT = 3;
export const REWARD_BONUS = 3;
export const PLUS_DAILY_LIMIT = 20;
export const PLUS_MONTHLY_LIMIT = 600;
export const TOGETHER_DAILY_LIMIT = 50;
export const TOGETHER_MONTHLY_LIMIT = 1500;
export const PLUS_PRICE = 5900;
export const TOGETHER_PRICE = 9900;
export const TOGETHER_UNLIMITED_PRICE = 14500;
export const UNLIMITED_PRICE = TOGETHER_UNLIMITED_PRICE;
export const ONETA_PRICE = 39900;
export const ONETA_DAILY_PRECISE = 60;
export const PRECISE_TRIALS = 2;
export const PLUS_DAYS = 30;
export const PLUS_ORDER_NAME = "ORBA 플러스 30일";
export const TOGETHER_ORDER_NAME = "ORBA 투게더 30일";
export const TOGETHER_UNLIMITED_ORDER_NAME = "ORBA 투게더 무제한 30일";
export const UNLIMITED_ORDER_NAME = TOGETHER_UNLIMITED_ORDER_NAME;
export const ONETA_ORDER_NAME = "ORBA 1타 스터디 패스 30일";
export const APP_NAME = "ORBA";

export type PaidPlan = "plus" | "together" | "together_unlimited" | "oneta_pass";

export function canonicalPaidPlan(value: unknown): PaidPlan | null {
  if (value === "plus" || value === "bronze") return "plus";
  if (value === "together" || value === "silver") return "together";
  if (value === "together_unlimited" || value === "unlimited" || value === "gold") return "together_unlimited";
  if (value === "oneta_pass" || value === "oneta" || value === "platinum") return "oneta_pass";
  return null;
}

export function isPairPlan(plan: string | null | undefined): boolean {
  return plan === "together" || plan === "together_unlimited";
}

export const VOICE_HINTS = [
  "예) 지금 문 연 약국 찾아줘",
  "예) 문자 내용 말로 들려주기",
  "예) 거래처 카톡 대신 써줘",
  "예) 현관 비번 기억해줘",
];

export const PHOTO_HINTS = [
  "예) 약봉투·고지서 쉬운 풀이",
  "예) 냉장고 재료 요리 추천",
  "예) 영수증 더치페이 계산",
];

export const WELCOME_LINE = "무엇이든 말하거나 비춰보세요";

export const WELCOME_SPEECH = "ORBA예요. 무엇이든 말하거나, 사진을 비춰 주세요.";
