import { getAdminSupabase } from "@/lib/supabase-admin";

export type LinkRecord = {
  invite_code: string;
  owner_device_id: string;
  member_device_id: string | null;
  status: "pending" | "active";
};

const memory = new Map<string, LinkRecord>();
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (value) => ALPHABET[value % ALPHABET.length]).join("");
}

function pick(rows: LinkRecord[]): LinkRecord | null {
  const active = rows.find((row) => row.status === "active" && row.member_device_id);
  return active ?? rows[0] ?? null;
}

function remember(row: LinkRecord) {
  memory.set(row.invite_code, row);
}

function fromMemory(deviceId: string): LinkRecord | null {
  const rows: LinkRecord[] = [];
  for (const row of memory.values()) {
    if (row.owner_device_id === deviceId || row.member_device_id === deviceId) rows.push(row);
  }
  return pick(rows);
}

export async function findLink(deviceId: string): Promise<LinkRecord | null> {
  if (!deviceId) return null;
  const db = getAdminSupabase();
  if (db) {
    const { data, error } = await db
      .from("family_links")
      .select("invite_code, owner_device_id, member_device_id, status")
      .or(`owner_device_id.eq.${deviceId},member_device_id.eq.${deviceId}`)
      .order("created_at", { ascending: false })
      .limit(10);
    if (!error && data) {
      const rows = data.map((row) => ({
        invite_code: String(row.invite_code),
        owner_device_id: String(row.owner_device_id),
        member_device_id: row.member_device_id ? String(row.member_device_id) : null,
        status: row.status === "active" ? "active" : "pending",
      })) satisfies LinkRecord[];
      const chosen = pick(rows);
      if (chosen) remember(chosen);
      return chosen;
    }
  }
  return fromMemory(deviceId);
}

export async function findLinkByCode(code: string): Promise<LinkRecord | null> {
  const normalized = code.trim().toUpperCase();
  const db = getAdminSupabase();
  if (db) {
    const { data, error } = await db
      .from("family_links")
      .select("invite_code, owner_device_id, member_device_id, status")
      .eq("invite_code", normalized)
      .maybeSingle();
    if (!error && data) {
      const row: LinkRecord = {
        invite_code: String(data.invite_code),
        owner_device_id: String(data.owner_device_id),
        member_device_id: data.member_device_id ? String(data.member_device_id) : null,
        status: data.status === "active" ? "active" : "pending",
      };
      remember(row);
      return row;
    }
    if (!error && !data) return null;
  }
  return memory.get(normalized) ?? null;
}

export async function createLink(ownerId: string): Promise<LinkRecord> {
  const row: LinkRecord = {
    invite_code: makeCode(),
    owner_device_id: ownerId,
    member_device_id: null,
    status: "pending",
  };
  const db = getAdminSupabase();
  if (db) {
    const { error } = await db.from("family_links").insert(row);
    if (error) throw new Error("코드를 만들지 못했어요.");
  }
  remember(row);
  return row;
}

export async function joinLink(
  code: string,
  deviceId: string,
): Promise<{ link: LinkRecord } | { error: string; status: number }> {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalized)) {
    return { error: "코드 6자리를 확인해 주세요.", status: 400 };
  }
  const row = await findLinkByCode(normalized);
  if (!row) return { error: "없는 코드예요.", status: 404 };
  if (row.owner_device_id === deviceId || row.member_device_id === deviceId) {
    return { link: row };
  }
  if (row.member_device_id && row.member_device_id !== deviceId) {
    return { error: "이미 두 사람이 연결됐어요.", status: 409 };
  }
  const next: LinkRecord = { ...row, member_device_id: deviceId, status: "active" };
  const db = getAdminSupabase();
  if (db) {
    const { error } = await db
      .from("family_links")
      .update({ member_device_id: deviceId, status: "active" })
      .eq("invite_code", normalized);
    if (error) return { error: "연결하지 못했어요.", status: 500 };
  }
  remember(next);
  return { link: next };
}

export async function ensureLinkForPayment(ownerId: string, memberId: string | null): Promise<string> {
  const existing = await findLink(ownerId);
  if (existing && (existing.owner_device_id === ownerId || existing.member_device_id === ownerId)) {
    if (memberId && memberId !== ownerId && !existing.member_device_id) {
      const joined = await joinLink(existing.invite_code, memberId);
      if ("link" in joined) return joined.link.invite_code;
    }
    return existing.invite_code;
  }
  const created = await createLink(ownerId);
  if (memberId && memberId !== ownerId) {
    const joined = await joinLink(created.invite_code, memberId);
    if ("link" in joined) return joined.link.invite_code;
  }
  return created.invite_code;
}
