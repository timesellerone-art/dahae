import { partnerIds, resolvePlan, type PlanName } from "@/lib/billing";
import { UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import {
  FREE_DAILY_LIMIT,
  PLUS_DAILY_LIMIT,
  PLUS_MONTHLY_LIMIT,
  TOGETHER_DAILY_LIMIT,
  TOGETHER_MONTHLY_LIMIT,
} from "@/lib/constants";
import { seoulDay, seoulMonth } from "@/lib/seoul-time";
import { getAdminSupabase } from "@/lib/supabase-admin";

const memoryUsage = new Map<string, number>();
const adFreeUsage = new Map<string, number>();
const AD_FREE_MARK = "|adfree-exempt";

async function usageCount(
  ids: string[],
  start: string,
  keyFor: (id: string) => string,
  adFreeOnly = false,
): Promise<number> {
  const usable = ids.filter(Boolean);
  const db = getAdminSupabase();
  if (db && usable.length > 0) {
    let query = db
      .from("usage_logs")
      .select("id", { count: "exact", head: true })
      .in("device_id", usable)
      .gte("created_at", start);
    if (adFreeOnly) query = query.not("model", "like", `%${AD_FREE_MARK}`);
    const { count, error } = await query;
    if (!error && count != null) return count;
  }
  const source = adFreeOnly ? adFreeUsage : memoryUsage;
  return usable.reduce((sum, id) => sum + (source.get(keyFor(id)) ?? 0), 0);
}

function untilSeoulMidnight(now = new Date()): string {
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const [hour, minute] = clock.split(":").map((part) => Number(part));
  const left = 24 * 60 - ((hour || 0) * 60 + (minute || 0));
  const hours = Math.floor(left / 60);
  const mins = left % 60;
  if (hours <= 0) return `${Math.max(1, mins)}분 뒤`;
  if (mins === 0) return `${hours}시간 뒤`;
  return `${hours}시간 ${mins}분 뒤`;
}

export function documentPreviewOnly(plan: PlanName): boolean {
  return plan === "free";
}

function limits(plan: PlanName): { daily: number; monthly: number | null } {
  if (plan === "together_unlimited") return { daily: Number.POSITIVE_INFINITY, monthly: null };
  if (plan === "together") return { daily: TOGETHER_DAILY_LIMIT, monthly: TOGETHER_MONTHLY_LIMIT };
  if (plan === "plus") return { daily: PLUS_DAILY_LIMIT, monthly: PLUS_MONTHLY_LIMIT };
  return { daily: FREE_DAILY_LIMIT, monthly: null };
}

export async function describeQuota(deviceId: string, claimedPlan: string | null) {
  const plan = await resolvePlan(deviceId, claimedPlan);
  if (UNLIMITED_TEST_MODE) return { plan, remaining: null, limit: null };
  const ids = await partnerIds(deviceId, plan);
  if (plan === "together_unlimited") return { plan, remaining: null, limit: null };
  if (plan === "free") {
    const dailyCount = ids.length
      ? await usageCount(ids, `${seoulDay()}T00:00:00+09:00`, (id) => `${id}:d:${seoulDay()}`)
      : 0;
    return { plan, remaining: Math.max(0, FREE_DAILY_LIMIT - dailyCount), limit: FREE_DAILY_LIMIT };
  }
  const dailyCount = ids.length
    ? await usageCount(ids, `${seoulDay()}T00:00:00+09:00`, (id) => `${id}:d:${seoulDay()}`)
    : 0;
  const limit = limits(plan).daily;
  return { plan, remaining: Math.max(0, limit - dailyCount), limit };
}

export async function assertQuota(
  deviceId: string,
  claimedPlan: string | null,
): Promise<{ ok: true } | { ok: false; message: string; canReward: boolean; offerGift: boolean }> {
  if (UNLIMITED_TEST_MODE) return { ok: true };
  const plan = await resolvePlan(deviceId, claimedPlan);
  if (plan === "together_unlimited") return { ok: true };
  const ids = await partnerIds(deviceId, plan);
  const day = seoulDay();
  const month = seoulMonth();
  if (plan === "free") {
    const dailyCount = ids.length
      ? await usageCount(ids, `${day}T00:00:00+09:00`, (id) => `${id}:d:${day}`)
      : 0;
    if (dailyCount >= FREE_DAILY_LIMIT) {
      return {
        ok: false,
        message: `오늘 무료 3회를 다 썼어요. ${untilSeoulMidnight()} 자정에 다시 열려요. 이어서 쓰려면 플러스(5,900원)나 투게더(9,900원·14,500원)로 올려 주세요.`,
        canReward: false,
        offerGift: false,
      };
    }
    return { ok: true };
  }
  const cap = limits(plan);
  const dailyCount = await usageCount(ids, `${day}T00:00:00+09:00`, (id) => `${id}:d:${day}`);
  const monthlyCount =
    cap.monthly == null ? 0 : await usageCount(ids, `${month}-01T00:00:00+09:00`, (id) => `${id}:m:${month}`);
  const offerGift = false;
  const canReward = false;
  if (cap.monthly != null && monthlyCount >= cap.monthly) {
    const message =
      plan === "together"
        ? `이번 달 두 사람 합산 ${TOGETHER_MONTHLY_LIMIT.toLocaleString("ko-KR")}회를 다 썼어요.`
        : `이번 달 ${PLUS_MONTHLY_LIMIT.toLocaleString("ko-KR")}회를 다 썼어요.`;
    return { ok: false, message, canReward: false, offerGift: false };
  }
  if (dailyCount >= cap.daily) {
    const message =
      plan === "together"
        ? `오늘 두 사람 합산 ${TOGETHER_DAILY_LIMIT}회를 다 썼어요.`
        : `오늘 ${PLUS_DAILY_LIMIT}회를 다 썼어요. ${untilSeoulMidnight()} 자정에 다시 열려요.`;
    return { ok: false, message, canReward, offerGift };
  }
  return { ok: true };
}

export async function logUsage(entry: {
  deviceId: string;
  intent: string;
  hasImage: boolean;
  model: string;
  adFreeExempt?: boolean;
}) {
  if (UNLIMITED_TEST_MODE) return;
  const id = entry.deviceId || "anon";
  const dayKey = `${id}:d:${seoulDay()}`;
  const monthKey = `${id}:m:${seoulMonth()}`;
  memoryUsage.set(dayKey, (memoryUsage.get(dayKey) ?? 0) + 1);
  memoryUsage.set(monthKey, (memoryUsage.get(monthKey) ?? 0) + 1);
  if (!entry.adFreeExempt) adFreeUsage.set(dayKey, (adFreeUsage.get(dayKey) ?? 0) + 1);
  if (memoryUsage.size > 8000) {
    memoryUsage.clear();
    adFreeUsage.clear();
  }
  const db = getAdminSupabase();
  if (!db || !entry.deviceId) return;
  try {
    await db.from("users").upsert(
      { device_id: entry.deviceId, updated_at: new Date().toISOString() },
      { onConflict: "device_id" },
    );
    await db.from("usage_logs").insert({
      device_id: entry.deviceId,
      intent: entry.intent,
      has_image: entry.hasImage,
      model: entry.adFreeExempt ? `${entry.model}${AD_FREE_MARK}` : entry.model,
    });
  } catch (error) {
    console.error("usage log failed", error instanceof Error ? error.message : error);
  }
}
