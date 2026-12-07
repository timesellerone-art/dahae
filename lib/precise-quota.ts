import { ONETA_DAILY_PRECISE, type PaidPlan } from "@/lib/constants";
import { UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import { seoulDay } from "@/lib/seoul-time";
import { getAdminSupabase } from "@/lib/supabase-admin";

export const PRECISE_FALLBACK_NOTICE =
  "오늘의 정밀 풀이(60회)를 모두 사용했어요. 빠른 기본 풀이 모드로 자동 전환됩니다.";
export const ONETA_LOCK =
  "정밀 풀이는 문제 풀이권이 있을 때 이어집니다.";

const preciseMemory = new Map<string, number>();

async function countMarked(deviceId: string, mark: string, day: string | null): Promise<number> {
  const db = getAdminSupabase();
  if (db && deviceId) {
    let query = db.from("usage_logs").select("id", { count: "exact", head: true }).eq("device_id", deviceId).like("model", `%${mark}%`);
    if (day) query = query.gte("created_at", `${day}T00:00:00+09:00`);
    const { count, error } = await query;
    if (!error && count != null) return count;
  }
  let sum = 0;
  for (const [key, value] of preciseMemory) {
    if (!key.startsWith(`${deviceId}:${mark}:`)) continue;
    if (day && !key.endsWith(`:${day}`)) continue;
    sum += value;
  }
  return sum;
}

export function rememberPrecise(deviceId: string) {
  if (!deviceId) return;
  const key = `${deviceId}:|oneta-precise:${seoulDay()}`;
  preciseMemory.set(key, (preciseMemory.get(key) ?? 0) + 1);
}

export async function preciseRemaining(deviceId: string, plan: PaidPlan | "free"): Promise<number | null> {
  if (plan !== "oneta_pass") return null;
  const used = await countMarked(deviceId, "|oneta-precise", seoulDay());
  return Math.max(0, ONETA_DAILY_PRECISE - used);
}

export async function preciseMode(deviceId: string): Promise<"precise" | "fast"> {
  if (UNLIMITED_TEST_MODE) return "precise";
  const used = await countMarked(deviceId, "|oneta-precise", seoulDay());
  return used >= ONETA_DAILY_PRECISE ? "fast" : "precise";
}
