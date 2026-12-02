import { NextResponse } from "next/server";
import { cleanDeviceId } from "@/lib/device";
import { getAdminSupabase } from "@/lib/supabase-admin";

type MemoRow = {
  id: string;
  device_id: string;
  title: string;
  body: string;
  created_at: string;
};

const memory = new Map<string, MemoRow[]>();

function rowsFor(deviceId: string): MemoRow[] {
  return memory.get(deviceId) ?? [];
}

export async function GET(request: Request) {
  const deviceId = cleanDeviceId(new URL(request.url).searchParams.get("deviceId"));
  if (!deviceId) return NextResponse.json({ memos: [] });
  const db = getAdminSupabase();
  if (!db) return NextResponse.json({ memos: rowsFor(deviceId), persistence: "device" });
  const { data, error } = await db
    .from("memos")
    .select("id, title, body, created_at")
    .eq("device_id", deviceId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ memos: rowsFor(deviceId), persistence: "device" });
  return NextResponse.json({ memos: data ?? [], persistence: "remote" });
}

export async function POST(request: Request) {
  const body = (await request.json()) as { id?: string; deviceId?: string; title?: string; body?: string };
  const deviceId = cleanDeviceId(body.deviceId);
  const text = (body.body ?? "").trim().slice(0, 2000);
  if (!deviceId || !text) {
    return NextResponse.json({ error: "저장할 내용이 필요해요." }, { status: 400 });
  }
  const row: MemoRow = {
    id: body.id && /^[0-9a-f-]{16,40}$/i.test(body.id) ? body.id : crypto.randomUUID(),
    device_id: deviceId,
    title: (body.title || "메모").slice(0, 40),
    body: text,
    created_at: new Date().toISOString(),
  };
  const db = getAdminSupabase();
  if (db) {
    const { error } = await db.from("memos").insert({
      id: row.id,
      device_id: row.device_id,
      title: row.title,
      body: row.body,
    });
    if (!error) return NextResponse.json({ memo: row, persistence: "remote" });
  }
  const next = [row, ...rowsFor(deviceId)].slice(0, 100);
  memory.set(deviceId, next);
  return NextResponse.json({ memo: row, persistence: "device" });
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const deviceId = cleanDeviceId(url.searchParams.get("deviceId"));
  const id = url.searchParams.get("id") ?? "";
  if (!deviceId || !id) return NextResponse.json({ ok: true });
  const db = getAdminSupabase();
  if (db) {
    await db.from("memos").delete().eq("device_id", deviceId).eq("id", id);
  }
  memory.set(
    deviceId,
    rowsFor(deviceId).filter((row) => row.id !== id),
  );
  return NextResponse.json({ ok: true });
}
