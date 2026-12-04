import { connection } from "next/server";
import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase-admin";
import { listWrongNotes, markWrongNote, readWrongNote, removeWrongNote, saveWrongNote } from "@/lib/wrong-note-db";
import { cleanWrongNote, isWrongNoteId } from "@/lib/wrong-notes";

export const instant = false;

async function userIdFrom(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const admin = getAdminSupabase();
  if (!admin) return null;
  const verified = await admin.auth.getUser(token);
  return verified.data.user?.id ?? null;
}

export async function GET(request: Request) {
  await connection();
  const userId = await userIdFrom(request);
  if (!userId) return NextResponse.json({ notes: [] });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (id) {
    if (!isWrongNoteId(id)) return NextResponse.json({ note: null });
    return NextResponse.json({ note: await readWrongNote(userId, id) });
  }
  return NextResponse.json({ notes: await listWrongNotes(userId) });
}

export async function POST(request: Request) {
  await connection();
  const userId = await userIdFrom(request);
  if (!userId) return NextResponse.json({ saved: "device" });
  const body = (await request.json().catch(() => null)) as { note?: unknown } | null;
  const note = cleanWrongNote(body?.note);
  if (!note) return NextResponse.json({ error: "저장할 풀이가 필요해요." }, { status: 400 });
  const saved = await saveWrongNote(userId, note);
  if (!saved) return NextResponse.json({ error: "오답노트를 저장하지 못했어요." }, { status: 500 });
  return NextResponse.json({ id: note.id, saved: "db" });
}

export async function PATCH(request: Request) {
  await connection();
  const userId = await userIdFrom(request);
  if (!userId) return NextResponse.json({ saved: "device" });
  const body = (await request.json().catch(() => null)) as { id?: string; reviewed?: boolean } | null;
  const id = body?.id || "";
  if (!isWrongNoteId(id)) return NextResponse.json({ error: "노트를 찾지 못했어요." }, { status: 400 });
  const saved = await markWrongNote(userId, id, body?.reviewed === true);
  if (!saved) return NextResponse.json({ error: "복습 상태를 바꾸지 못했어요." }, { status: 500 });
  return NextResponse.json({ id, reviewed: body?.reviewed === true });
}

export async function DELETE(request: Request) {
  await connection();
  const userId = await userIdFrom(request);
  if (!userId) return NextResponse.json({ ok: true });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!isWrongNoteId(id)) return NextResponse.json({ ok: true });
  await removeWrongNote(userId, id);
  return NextResponse.json({ ok: true });
}
