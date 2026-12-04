import {
  ONETA_ORDER_NAME,
  ONETA_PRICE,
  PLUS_MONTHLY_LIMIT,
  PLUS_ORDER_NAME,
  PLUS_PRICE,
  TOGETHER_MONTHLY_LIMIT,
  TOGETHER_ORDER_NAME,
  TOGETHER_PRICE,
  TOGETHER_UNLIMITED_ORDER_NAME,
  TOGETHER_UNLIMITED_PRICE,
  type PaidPlan,
} from "@/lib/constants";

export const ONETA_COMPARE = "월 100만 원 학원비 대신 39,900원으로 24시간 1타 정밀 풀이";
export const PLAN_TERM = "월간 이용권 (결제일로부터 30일)";

export type CatalogPlan = {
  id: PaidPlan;
  amount: number;
  orderName: string;
  label: string;
  detail: string;
};

export const PLAN_CARDS: CatalogPlan[] = [
  {
    id: "plus",
    amount: PLUS_PRICE,
    orderName: PLUS_ORDER_NAME,
    label: "플러스",
    detail: `1인 · 월 ${PLUS_MONTHLY_LIMIT.toLocaleString("ko-KR")}회(일 20회) · 5초 광고 제거 · ${PLAN_TERM}`,
  },
  {
    id: "together",
    amount: TOGETHER_PRICE,
    orderName: TOGETHER_ORDER_NAME,
    label: "투게더",
    detail: `2인 · 월 ${TOGETHER_MONTHLY_LIMIT.toLocaleString("ko-KR")}회(일 50회) · 5초 광고 제거 · ${PLAN_TERM}`,
  },
  {
    id: "together_unlimited",
    amount: TOGETHER_UNLIMITED_PRICE,
    orderName: TOGETHER_UNLIMITED_ORDER_NAME,
    label: "투게더 무제한",
    detail: `2인 · 완전 무제한 · 5초 광고 제거 · ${PLAN_TERM}`,
  },
  {
    id: "oneta_pass",
    amount: ONETA_PRICE,
    orderName: ONETA_ORDER_NAME,
    label: "1타 스터디 패스",
    detail: `전 과목 1타 정밀 풀이 1일 60회 + 평가원 기출 DB + 오답노트 + 5초 광고 제거 · ${PLAN_TERM}`,
  },
];

export function plansForAge(ageGroup?: string | null): CatalogPlan[] {
  if (ageGroup !== "10대") return PLAN_CARDS;
  const featured = PLAN_CARDS.find((plan) => plan.id === "oneta_pass");
  if (!featured) return PLAN_CARDS;
  return [featured, ...PLAN_CARDS.filter((plan) => plan.id !== "oneta_pass")];
}
