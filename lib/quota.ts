import type { PlanName } from "@/lib/billing";
import { UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import { seoulDay, seoulMonth } from "@/lib/seoul-time";
import { getAdminSupabase } from "@/lib/supabase-admin";

const memoryUsage = new Map<string, number>();
const adFreeUsage = new Map<string, number>();
const AD_FREE_MARK = "|adfree-exempt";

export function documentPreviewOnly(_plan: PlanName): boolean {
  return false;
}

export async function describeQuota(_deviceId: string, _claimedPlan: string | null) {
  return { plan: "free" as PlanName, remaining: null, limit: null };
}

export async function assertQuota(
  _deviceId: string,
  _claimedPlan: string | null,
): Promise<{ ok: true } | { ok: false; message: string; canReward: boolean; offerGift: boolean }> {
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
