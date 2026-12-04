import { canonicalPaidPlan, ONETA_PRICE, PLUS_PRICE, TOGETHER_PRICE, TOGETHER_UNLIMITED_PRICE, type PaidPlan } from "@/lib/constants";

export function isGiftRequestId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "plus" || value === "together" || value === "together_unlimited" || value === "oneta_pass";
}

export function normalizePaidPlan(value: unknown): PaidPlan | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "togetherunlimited") return "together_unlimited";
  return canonicalPaidPlan(key);
}

export function metalName(plan: PaidPlan): string {
  if (plan === "plus") return "플러스";
  if (plan === "together") return "투게더";
  if (plan === "oneta_pass") return "1타 스터디 패스";
  return "투게더 무제한";
}

export function planPrice(plan: PaidPlan): number {
  if (plan === "plus") return PLUS_PRICE;
  if (plan === "together") return TOGETHER_PRICE;
  if (plan === "oneta_pass") return ONETA_PRICE;
  return TOGETHER_UNLIMITED_PRICE;
}

export function metalLabel(plan: PaidPlan): string {
  return `${metalName(plan)} ${planPrice(plan).toLocaleString("ko-KR")}원`;
}
