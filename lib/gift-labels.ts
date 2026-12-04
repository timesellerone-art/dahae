import { PLUS_PRICE, TOGETHER_PRICE, UNLIMITED_PRICE, type PaidPlan } from "@/lib/constants";

export function isGiftRequestId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

const PLAN_ALIAS: Record<string, PaidPlan> = {
  plus: "plus",
  bronze: "plus",
  together: "together",
  silver: "together",
  unlimited: "unlimited",
  together_unlimited: "unlimited",
  togetherunlimited: "unlimited",
  gold: "unlimited",
};

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "plus" || value === "together" || value === "unlimited";
}

export function normalizePaidPlan(value: unknown): PaidPlan | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return PLAN_ALIAS[key] ?? null;
}

export function metalName(plan: PaidPlan): string {
  if (plan === "plus") return "플러스";
  if (plan === "unlimited") return "투게더 무제한";
  return "투게더";
}

export function planPrice(plan: PaidPlan): number {
  if (plan === "plus") return PLUS_PRICE;
  if (plan === "unlimited") return UNLIMITED_PRICE;
  return TOGETHER_PRICE;
}

export function metalLabel(plan: PaidPlan): string {
  return `${metalName(plan)} ${planPrice(plan).toLocaleString("ko-KR")}원`;
}
