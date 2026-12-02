import { resolvePlan } from "@/lib/billing";
import { findLink } from "@/lib/links";
import { getAdminSupabase } from "@/lib/supabase-admin";

export type PartnerAlert = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
};

const memoryAlerts = new Map<string, PartnerAlert[]>();

const ALERT_BODY = "연결된 분이 위험한 문자를 받았어요. 돈이나 인증번호는 보내지 마세요.";

export async function notifyLinkedPartner(senderId: string, claimedPlan: string | null) {
  if (!senderId) return;
  const plan = await resolvePlan(senderId, claimedPlan);
  if (plan !== "together") return;
  const link = await findLink(senderId);
  if (!link || link.status !== "active" || !link.member_device_id) return;
  const partner = link.owner_device_id === senderId ? link.member_device_id : link.owner_device_id;
  const alert: PartnerAlert = {
    id: crypto.randomUUID(),
    title: "위험한 문자를 받았어요",
    body: ALERT_BODY,
    createdAt: new Date().toISOString(),
  };
  const list = memoryAlerts.get(partner) ?? [];
  memoryAlerts.set(partner, [alert, ...list].slice(0, 20));
  const db = getAdminSupabase();
  if (!db) return;
  await db.from("partner_alerts").insert({
    id: alert.id,
    device_id: partner,
    title: alert.title,
    body: alert.body,
  });
}

export async function listAlerts(deviceId: string): Promise<PartnerAlert[]> {
  if (!deviceId) return [];
  const db = getAdminSupabase();
  if (db) {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await db
      .from("partner_alerts")
      .select("id, title, body, created_at")
      .eq("device_id", deviceId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5);
    if (!error && data) {
      return data.map((row) => ({
        id: String(row.id),
        title: String(row.title),
        body: String(row.body),
        createdAt: String(row.created_at),
      }));
    }
  }
  return memoryAlerts.get(deviceId) ?? [];
}
