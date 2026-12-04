import type { PaidPlan } from "@/lib/constants";
import { cleanDeviceId } from "@/lib/device";
import { isGiftRequestId, isPaidPlan } from "@/lib/gift-labels";
import { getAdminSupabase } from "@/lib/supabase-admin";

export type GiftRequest = {
  id: string;
  requester_user_id: string;
  requested_plan: PaidPlan;
  paid_plan: PaidPlan | null;
  status: "pending" | "completed";
  created_at: string;
};

const memory = new Map<string, GiftRequest>();

function asRequest(row: {
  id?: string;
  requester_user_id?: string;
  requested_plan?: string;
  paid_plan?: string | null;
  status?: string;
  created_at?: string;
}): GiftRequest | null {
  if (!row.id || !isGiftRequestId(row.id) || !row.requester_user_id || !isPaidPlan(row.requested_plan)) return null;
  if (row.status !== "pending" && row.status !== "completed") return null;
  return {
    id: row.id,
    requester_user_id: row.requester_user_id,
    requested_plan: row.requested_plan,
    paid_plan: isPaidPlan(row.paid_plan) ? row.paid_plan : null,
    status: row.status,
    created_at: row.created_at || new Date().toISOString(),
  };
}

export async function createGiftRequest(deviceId: string, plan: PaidPlan): Promise<GiftRequest | null> {
  const requester = cleanDeviceId(deviceId);
  if (!requester) return null;
  const draft: GiftRequest = {
    id: crypto.randomUUID(),
    requester_user_id: requester,
    requested_plan: plan,
    paid_plan: null,
    status: "pending",
    created_at: new Date().toISOString(),
  };
  const db = getAdminSupabase();
  if (!db) {
    memory.set(draft.id, draft);
    return draft;
  }
  const { data, error } = await db
    .from("gift_requests")
    .insert({
      id: draft.id,
      requester_user_id: draft.requester_user_id,
      requested_plan: draft.requested_plan,
      paid_plan: null,
      status: "pending",
    })
    .select("id, requester_user_id, requested_plan, paid_plan, status, created_at")
    .single();
  if (error || !data) return null;
  const saved = asRequest(data);
  if (saved) memory.set(saved.id, saved);
  return saved;
}

export async function readGiftRequest(id: string): Promise<GiftRequest | null> {
  if (!isGiftRequestId(id)) return null;
  const db = getAdminSupabase();
  if (db) {
    const { data, error } = await db
      .from("gift_requests")
      .select("id, requester_user_id, requested_plan, paid_plan, status, created_at")
      .eq("id", id)
      .maybeSingle();
    if (!error && data) {
      const row = asRequest(data);
      if (row) memory.set(row.id, row);
      return row;
    }
  }
  return memory.get(id) ?? null;
}

export async function completeGiftRequest(id: string, paidPlan: PaidPlan): Promise<GiftRequest | null> {
  const current = await readGiftRequest(id);
  if (!current) return null;
  if (current.status === "completed") return current;
  const next: GiftRequest = { ...current, paid_plan: paidPlan, status: "completed" };
  memory.set(id, next);
  const db = getAdminSupabase();
  if (!db) return next;
  const { data, error } = await db
    .from("gift_requests")
    .update({ paid_plan: paidPlan, status: "completed" })
    .eq("id", id)
    .eq("status", "pending")
    .select("id, requester_user_id, requested_plan, paid_plan, status, created_at")
    .maybeSingle();
  if (error) return next;
  if (!data) return (await readGiftRequest(id)) ?? next;
  const saved = asRequest(data);
  if (saved) memory.set(saved.id, saved);
  return saved ?? next;
}
