import type { PaidPlan } from "@/lib/constants";
import { cleanDeviceId } from "@/lib/device";
import { isGiftRequestId, normalizePaidPlan } from "@/lib/gift-labels";
import { studyPackById, type StudyPackId } from "@/lib/study-packs";
import { getAdminSupabase } from "@/lib/supabase-admin";

export type GiftPlan = PaidPlan | StudyPackId;

export type GiftRequest = {
  id: string;
  requester_user_id: string;
  requested_plan: GiftPlan;
  paid_plan: GiftPlan | null;
  status: "pending" | "completed";
  created_at: string;
};

const memory = new Map<string, GiftRequest>();

export type GiftSupabaseError = {
  message: string;
  details: string;
  hint: string;
  code: string;
};

export type GiftCreateResult =
  | { ok: true; request: GiftRequest }
  | { ok: false; error: string; supabase: GiftSupabaseError | null };

function requesterUserId(value: string): string {
  const cleaned = cleanDeviceId(value);
  if (cleaned) return cleaned;
  const raw = value.trim();
  if (raw) return raw.slice(0, 120);
  return `guest-${crypto.randomUUID()}`;
}

function supabaseError(error: { message?: string; details?: string; hint?: string; code?: string }): GiftSupabaseError {
  return {
    message: error.message ?? "",
    details: error.details ?? "",
    hint: error.hint ?? "",
    code: error.code ?? "",
  };
}

function supabaseText(error: GiftSupabaseError): string {
  return [error.message, error.details, error.hint, error.code].filter(Boolean).join(" · ");
}

function asGiftPlan(value?: string | null): GiftPlan | null {
  if (!value) return null;
  return studyPackById(value)?.id ?? normalizePaidPlan(value);
}

function asRequest(row: {
  id?: string;
  requester_user_id?: string;
  requested_plan?: string;
  paid_plan?: string | null;
  status?: string;
  created_at?: string;
}): GiftRequest | null {
  const requested = asGiftPlan(row.requested_plan);
  if (!row.id || !isGiftRequestId(row.id) || !row.requester_user_id || !requested) return null;
  if (row.status !== "pending" && row.status !== "completed") return null;
  return {
    id: row.id,
    requester_user_id: row.requester_user_id,
    requested_plan: requested,
    paid_plan: asGiftPlan(row.paid_plan),
    status: row.status,
    created_at: row.created_at || new Date().toISOString(),
  };
}

export async function createGiftRequest(deviceId: string, plan: GiftPlan): Promise<GiftCreateResult> {
  const requester = requesterUserId(deviceId);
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
    return {
      ok: false,
      error: "SUPABASE_SERVICE_ROLE_KEY로 Supabase에 접속하지 못했어요.",
      supabase: null,
    };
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
  if (error) {
    const supabase = supabaseError(error);
    return { ok: false, error: supabaseText(supabase), supabase };
  }
  if (!data) {
    return { ok: false, error: "gift_requests insert 결과가 비어 있어요.", supabase: null };
  }
  const saved = asRequest(data);
  if (!saved) {
    return { ok: false, error: "gift_requests insert 결과가 비어 있어요.", supabase: null };
  }
  memory.set(saved.id, saved);
  return { ok: true, request: saved };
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

export async function completeGiftRequest(id: string, paidPlan: GiftPlan): Promise<GiftRequest | null> {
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
