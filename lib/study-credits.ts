import { getAdminSupabase } from "@/lib/supabase-admin";

const DAY_MS = 24 * 60 * 60 * 1000;
const VALID_DAYS = 180;

function expiryIso(): string {
  return new Date(Date.now() + VALID_DAYS * DAY_MS).toISOString();
}

export async function studyBalance(deviceId: string): Promise<number> {
  const db = getAdminSupabase();
  if (!db || !deviceId) return 0;
  const { count, error: countError } = await db
    .from("study_credit_grants")
    .select("id", { count: "exact", head: true })
    .eq("device_id", deviceId);
  if (countError) return 0;
  if (!count) {
    const { error } = await db.from("study_credit_grants").insert({
      device_id: deviceId,
      remaining: 1,
      expires_at: expiryIso(),
    });
    if (error) return 0;
    return 1;
  }
  const { data, error } = await db
    .from("study_credit_grants")
    .select("remaining")
    .eq("device_id", deviceId)
    .gt("expires_at", new Date().toISOString())
    .gt("remaining", 0);
  if (error || !data) return 0;
  return data.reduce((sum, row) => sum + Number(row.remaining || 0), 0);
}

export async function consumeStudyCredit(deviceId: string): Promise<boolean> {
  const db = getAdminSupabase();
  if (!db || !deviceId) return false;
  await studyBalance(deviceId);
  const { data, error } = await db
    .from("study_credit_grants")
    .select("id, remaining")
    .eq("device_id", deviceId)
    .gt("expires_at", new Date().toISOString())
    .gt("remaining", 0)
    .order("expires_at", { ascending: true })
    .limit(1);
  const row = data?.[0];
  if (error || !row?.id) return false;
  const remaining = Number(row.remaining) - 1;
  const { data: updated, error: updateError } = await db
    .from("study_credit_grants")
    .update({ remaining })
    .eq("id", row.id)
    .eq("remaining", row.remaining)
    .select("id");
  return !updateError && Boolean(updated?.length);
}

export async function addStudyCredits(deviceId: string, credits: number): Promise<number> {
  const db = getAdminSupabase();
  if (!db || !deviceId || credits < 1) return 0;
  const { error } = await db.from("study_credit_grants").insert({
    device_id: deviceId,
    remaining: credits,
    expires_at: expiryIso(),
  });
  if (error) return 0;
  return studyBalance(deviceId);
}
