import { canonicalPaidPlan } from "@/lib/constants";
import { getAdminSupabase } from "@/lib/supabase-admin";

type SubscriptionRow = {
  plan?: string | null;
  status?: string | null;
  current_period_end?: string | null;
  expires_at?: string | null;
};

function periodStillOpen(row: SubscriptionRow, now: number): boolean {
  const until = row.expires_at || row.current_period_end;
  if (!until) return false;
  const time = new Date(until).getTime();
  return Number.isFinite(time) && time > now;
}

export async function hasActiveOnetaPass(deviceId: string): Promise<boolean> {
  if (!deviceId) return false;
  const db = getAdminSupabase();
  if (!db) return false;
  const now = Date.now();
  const primary = await db
    .from("subscriptions")
    .select("plan, status, current_period_end, expires_at")
    .eq("device_id", deviceId)
    .eq("plan", "oneta_pass")
    .eq("status", "active");
  let rows = (primary.data ?? []) as SubscriptionRow[];
  if (primary.error) {
    const fallback = await db
      .from("subscriptions")
      .select("plan, status, current_period_end")
      .eq("device_id", deviceId)
      .eq("status", "active");
    if (fallback.error || !fallback.data) return false;
    rows = fallback.data as SubscriptionRow[];
  }
  return rows.some((row) => canonicalPaidPlan(row.plan) === "oneta_pass" && row.status === "active" && periodStillOpen(row, now));
}
