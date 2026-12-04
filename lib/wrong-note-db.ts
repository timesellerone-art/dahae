import { getAdminSupabase } from "@/lib/supabase-admin";
import { cleanWrongNote, type WrongNote } from "@/lib/wrong-notes";

const BUCKET = "study-notes";
const memory = new Map<string, WrongNote[]>();

function tableMissing(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return /PGRST205|schema cache|does not exist|Could not find the table/i.test(`${error.code || ""} ${error.message || ""}`);
}

function ownerPath(userId: string): string {
  return userId.replace(/[^a-zA-Z0-9-]/g, "");
}

async function ensureBucket(): Promise<void> {
  const db = getAdminSupabase();
  if (!db) return;
  const { error } = await db.storage.createBucket(BUCKET, { public: false });
  if (!error) return;
  const message = error.message.toLowerCase();
  if (message.includes("exist") || message.includes("already") || message.includes("duplicate")) return;
}

function rememberMemory(userId: string, notes: WrongNote[]) {
  memory.set(userId, notes.slice(0, 40));
}

async function readBucket(userId: string): Promise<WrongNote[] | null> {
  const db = getAdminSupabase();
  if (!db) return null;
  const { data, error } = await db.storage.from(BUCKET).download(`${ownerPath(userId)}/index.json`);
  if (error || !data) return [];
  try {
    const parsed = JSON.parse(await data.text()) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(cleanWrongNote).filter((note): note is WrongNote => Boolean(note));
  } catch {
    return [];
  }
}

async function writeBucketIndex(userId: string, notes: WrongNote[]) {
  const db = getAdminSupabase();
  if (!db) return;
  const index = notes.map((note) => ({ ...note, photo: null, hasPhoto: Boolean(note.photo || note.hasPhoto) }));
  let uploaded = await db.storage.from(BUCKET).upload(`${ownerPath(userId)}/index.json`, JSON.stringify(index), {
    contentType: "application/json; charset=utf-8",
    upsert: true,
  });
  if (uploaded.error && /bucket/i.test(uploaded.error.message)) {
    await ensureBucket();
    uploaded = await db.storage.from(BUCKET).upload(`${ownerPath(userId)}/index.json`, JSON.stringify(index), {
      contentType: "application/json; charset=utf-8",
      upsert: true,
    });
  }
}

async function readBucketFile(userId: string, id: string): Promise<WrongNote | null> {
  const db = getAdminSupabase();
  if (!db) return null;
  const { data, error } = await db.storage.from(BUCKET).download(`${ownerPath(userId)}/${id}.json`);
  if (error || !data) return null;
  try {
    return cleanWrongNote(JSON.parse(await data.text()));
  } catch {
    return null;
  }
}

async function writeBucketNote(userId: string, note: WrongNote) {
  const db = getAdminSupabase();
  if (!db) return;
  const path = `${ownerPath(userId)}/${note.id}.json`;
  const body = JSON.stringify(note);
  let uploaded = await db.storage.from(BUCKET).upload(path, body, {
    contentType: "application/json; charset=utf-8",
    upsert: true,
  });
  if (uploaded.error && /bucket/i.test(uploaded.error.message)) {
    await ensureBucket();
    uploaded = await db.storage.from(BUCKET).upload(path, body, {
      contentType: "application/json; charset=utf-8",
      upsert: true,
    });
  }
}

function rowFrom(userId: string, note: WrongNote) {
  return {
    id: note.id,
    user_id: userId,
    subject: note.subject,
    unit: note.unit,
    seen: note.seen,
    summary: note.summary,
    question: note.question,
    answer: note.answer,
    photo_base64: note.photo?.base64 ?? null,
    photo_mime: note.photo?.mimeType ?? null,
    reviewed: note.reviewed,
    created_at: note.createdAt,
  };
}

function noteFromRow(row: {
  id: string;
  subject?: string | null;
  unit?: string | null;
  seen?: string | null;
  summary?: string | null;
  question?: string | null;
  answer?: string | null;
  photo_base64?: string | null;
  photo_mime?: string | null;
  reviewed?: boolean | null;
  created_at?: string | null;
}): WrongNote | null {
  return cleanWrongNote({
    id: row.id,
    subject: row.subject,
    unit: row.unit,
    seen: row.seen,
    summary: row.summary,
    question: row.question,
    answer: row.answer,
    photo: row.photo_base64 ? { base64: row.photo_base64, mimeType: row.photo_mime || "image/jpeg" } : null,
    reviewed: row.reviewed === true,
    createdAt: row.created_at,
    hasPhoto: Boolean(row.photo_base64 || row.photo_mime),
    synced: true,
  });
}

export async function listWrongNotes(userId: string): Promise<WrongNote[]> {
  const db = getAdminSupabase();
  if (!db) return memory.get(userId) ?? [];
  const selected = await db
    .from("study_wrong_notes")
    .select("id, subject, unit, seen, summary, question, answer, reviewed, created_at, photo_mime")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(40);
  if (!selected.error) {
    return (selected.data ?? []).map((row) => noteFromRow(row)).filter((note): note is WrongNote => Boolean(note));
  }
  if (!tableMissing(selected.error)) return memory.get(userId) ?? [];
  const stored = await readBucket(userId);
  return stored ?? memory.get(userId) ?? [];
}

export async function readWrongNote(userId: string, id: string): Promise<WrongNote | null> {
  const db = getAdminSupabase();
  if (!db) return (memory.get(userId) ?? []).find((note) => note.id === id) ?? null;
  const selected = await db.from("study_wrong_notes").select("*").eq("user_id", userId).eq("id", id).maybeSingle();
  if (!selected.error) return selected.data ? noteFromRow(selected.data) : null;
  if (!tableMissing(selected.error)) return null;
  const { data, error } = await db.storage.from(BUCKET).download(`${ownerPath(userId)}/${id}.json`);
  if (error || !data) return null;
  try {
    return cleanWrongNote(JSON.parse(await data.text()));
  } catch {
    return null;
  }
}

export async function saveWrongNote(userId: string, note: WrongNote): Promise<boolean> {
  const db = getAdminSupabase();
  if (!db) {
    const next = [note, ...(memory.get(userId) ?? []).filter((item) => item.id !== note.id)];
    rememberMemory(userId, next);
    return true;
  }
  const existing = await db.from("study_wrong_notes").select("user_id").eq("id", note.id).maybeSingle();
  if (tableMissing(existing.error)) {
    const current = (await readBucket(userId)) ?? [];
    const next = [note, ...current.filter((item) => item.id !== note.id)].slice(0, 40);
    await writeBucketNote(userId, note);
    await writeBucketIndex(userId, next);
    return true;
  }
  if (existing.data && existing.data.user_id !== userId) return false;
  const saved = await db.from("study_wrong_notes").upsert(rowFrom(userId, note), { onConflict: "id" });
  if (saved.error) return false;
  return true;
}

export async function markWrongNote(userId: string, id: string, reviewed: boolean): Promise<boolean> {
  const db = getAdminSupabase();
  if (!db) {
    rememberMemory(
      userId,
      (memory.get(userId) ?? []).map((note) => (note.id === id ? { ...note, reviewed } : note)),
    );
    return true;
  }
  const saved = await db.from("study_wrong_notes").update({ reviewed }).eq("user_id", userId).eq("id", id);
  if (!saved.error) return true;
  if (!tableMissing(saved.error)) return false;
  const current = (await readBucket(userId)) ?? [];
  const next = current.map((note) => (note.id === id ? { ...note, reviewed } : note));
  await writeBucketIndex(userId, next);
  const full = await readBucketFile(userId, id);
  if (full) await writeBucketNote(userId, { ...full, reviewed });
  return true;
}

export async function removeWrongNote(userId: string, id: string): Promise<void> {
  const db = getAdminSupabase();
  if (!db) {
    rememberMemory(
      userId,
      (memory.get(userId) ?? []).filter((note) => note.id !== id),
    );
    return;
  }
  const removed = await db.from("study_wrong_notes").delete().eq("user_id", userId).eq("id", id);
  if (!removed.error) return;
  if (!tableMissing(removed.error)) return;
  const current = ((await readBucket(userId)) ?? []).filter((note) => note.id !== id);
  await db.storage.from(BUCKET).remove([`${ownerPath(userId)}/${id}.json`]);
  await writeBucketIndex(userId, current);
}
