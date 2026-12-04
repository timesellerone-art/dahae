import { canonicalPaidPlan, isPairPlan, REWARD_BONUS, type PaidPlan } from "@/lib/constants";
import { findLink } from "@/lib/links";
import { getAdminSupabase } from "@/lib/supabase-admin";
import { seoulDay } from "@/lib/seoul-time";

export type PlanName = "free" | PaidPlan;

type StoredSub = {
  plan: PaidPlan;
  until: string;
  amount: number;
};

const subs = new Map<string, StoredSub>();
const rewards = new Map<string, string>();

function fresh(deviceId: string): StoredSub | null {
  const stored = subs.get(deviceId);
  if (!stored) return null;
  if (new Date(stored.until).getTime() <= Date.now()) return null;
  return stored;
}

export async function readSubscription(deviceId: string): Promise<StoredSub | null> {
  if (!deviceId) return null;
  const db = getAdminSupabase();
  if (db) {
    const { data, error } = await db
      .from("subscriptions")
      .select("plan, current_period_end, amount")
      .eq("device_id", deviceId)
      .in("status", ["active", "cancel_requested"])
      .order("current_period_end", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data?.current_period_end && new Date(data.current_period_end).getTime() > Date.now()) {
      const planName = canonicalPaidPlan(data.plan) ?? "plus";
      const stored: StoredSub = {
        plan: planName,
        until: data.current_period_end,
        amount: data.amount ?? 0,
      };
      subs.set(deviceId, stored);
      return stored;
    }
    if (error) return fresh(deviceId);
  }
  return fresh(deviceId);
}

export async function activateSubscription(input: {
  deviceId: string;
  plan: PaidPlan;
  until: string;
  orderId: string;
  paymentKey: string;
  amount: number;
}) {
  if (!input.deviceId) return;
  subs.set(input.deviceId, { plan: input.plan, until: input.until, amount: input.amount });
  const db = getAdminSupabase();
  if (!db) return;
  await db.from("subscriptions").upsert(
    {
      device_id: input.deviceId,
      plan: input.plan,
      status: "active",
      order_id: input.orderId,
      payment_key: input.paymentKey,
      amount: input.amount,
      current_period_end: input.until,
    },
    { onConflict: "order_id" },
  );
}

export type PaymentRow = {
  plan: string;
  amount: number | null;
  status: string;
  current_period_end: string | null;
  created_at: string;
  order_id: string | null;
};

export async function listPayments(deviceId: string): Promise<PaymentRow[]> {
  if (!deviceId) return [];
  const db = getAdminSupabase();
  if (!db) return [];
  const { data } = await db
    .from("subscriptions")
    .select("plan, amount, status, current_period_end, created_at, order_id")
    .eq("device_id", deviceId)
    .order("created_at", { ascending: false })
    .limit(12);
  return (data ?? []) as PaymentRow[];
}

export async function requestCancel(deviceId: string): Promise<boolean> {
  if (!deviceId) return false;
  const db = getAdminSupabase();
  if (!db) return false;
  const { error } = await db
    .from("subscriptions")
    .update({ status: "cancel_requested" })
    .eq("device_id", deviceId)
    .eq("status", "active");
  return !error;
}

export async function resolvePlan(deviceId: string, claimedPlan: string | null): Promise<PlanName> {
  const own = deviceId ? await readSubscription(deviceId) : null;
  const link = deviceId ? await findLink(deviceId) : null;
  const partnerId =
    link?.status === "active" && link.member_device_id
      ? link.owner_device_id === deviceId
        ? link.member_device_id
        : link.owner_device_id
      : "";
  const partner = partnerId ? await readSubscription(partnerId) : null;
  if (own?.plan === "oneta_pass") return "oneta_pass";
  if (own?.plan === "together_unlimited" || partner?.plan === "together_unlimited") return "together_unlimited";
  if (own?.plan === "together" || partner?.plan === "together") return "together";
  if (own) return own.plan;
  const claimed = canonicalPaidPlan(claimedPlan);
  if (!getAdminSupabase() && claimed) return claimed;
  return "free";
}

export async function partnerIds(deviceId: string, plan: PlanName): Promise<string[]> {
  if (!deviceId) return [];
  if (!isPairPlan(plan)) return [deviceId];
  const link = await findLink(deviceId);
  if (link?.status === "active" && link.member_device_id) {
    return [link.owner_device_id, link.member_device_id];
  }
  return [deviceId];
}

export async function hasRewardToday(deviceId: string): Promise<boolean> {
  if (!deviceId) return false;
  const day = seoulDay();
  if (rewards.get(deviceId) === day) return true;
  const db = getAdminSupabase();
  if (!db) return false;
  const { data, error } = await db
    .from("ad_rewards")
    .select("reward_day")
    .eq("device_id", deviceId)
    .eq("reward_day", day)
    .maybeSingle();
  if (error || !data) return false;
  rewards.set(deviceId, day);
  return true;
}

export async function grantReward(
  deviceId: string,
): Promise<{ ok: true; bonus: number } | { ok: false; message: string }> {
  if (!deviceId) return { ok: false, message: "기기 정보가 필요해요." };
  const plan = await resolvePlan(deviceId, null);
  if (plan !== "free") return { ok: false, message: "이용 중인 요금제는 광고 충전이 없어요." };
  if (await hasRewardToday(deviceId)) return { ok: false, message: "오늘은 이미 광고로 3회를 받았어요." };
  const day = seoulDay();
  rewards.set(deviceId, day);
  const db = getAdminSupabase();
  if (db) {
    const { error } = await db.from("ad_rewards").insert({ device_id: deviceId, reward_day: day, bonus: REWARD_BONUS });
    if (error) {
      rewards.delete(deviceId);
      return { ok: false, message: "광고 보상을 저장하지 못했어요. 다시 시도해 주세요." };
    }
  }
  return { ok: true, bonus: REWARD_BONUS };
}
