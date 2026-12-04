import { splitSeen, splitStudySections } from "@/lib/study-answer";
import { getSupabase } from "@/lib/supabase";

export type NotePhoto = { base64: string; mimeType: string };

export type WrongNote = {
  id: string;
  createdAt: string;
  subject: string;
  unit: string;
  seen: string;
  summary: string;
  question: string;
  answer: string;
  photo: NotePhoto | null;
  reviewed: boolean;
  synced?: boolean;
  hasPhoto?: boolean;
};

const KEY = "orba_wrong_notes_v1";
const TOMB_KEY = "orba_wrong_notes_deleted_v1";
const MAX_NOTES = 40;

const listeners = new Set<() => void>();

const SUBJECTS: { label: string; pattern: RegExp }[] = [
  { label: "생활과 윤리", pattern: /생활과\s*윤리/ },
  { label: "윤리와 사상", pattern: /윤리와\s*사상/ },
  { label: "한국지리", pattern: /한국지리/ },
  { label: "세계지리", pattern: /세계지리/ },
  { label: "동아시아사", pattern: /동아시아사/ },
  { label: "세계사", pattern: /세계사/ },
  { label: "정치와 법", pattern: /정치와\s*법/ },
  { label: "사회문화", pattern: /사회\s*문화|사회문화/ },
  { label: "물리학", pattern: /물리학/ },
  { label: "화학", pattern: /화학/ },
  { label: "생명과학", pattern: /생명\s*과학/ },
  { label: "지구과학", pattern: /지구\s*과학/ },
  { label: "한국사", pattern: /한국사|사료/ },
  { label: "수학", pattern: /수학|수열|방정식|함수|미분|적분|확률|로그|지수|삼각|행렬|벡터|극한|집합|공비|공차|\\frac|\\sqrt/ },
  { label: "영어", pattern: /영어/ },
  { label: "국어", pattern: /국어|문학|비문학|화법|작문|독서/ },
  { label: "과학", pattern: /과학\s*탐구|과탐/ },
  { label: "사회", pattern: /사회\s*탐구|사탐/ },
];

const UNITS: { label: string; pattern: RegExp }[] = [
  { label: "등비수열", pattern: /등비\s*수열|공비/ },
  { label: "등차수열", pattern: /등차\s*수열|공차/ },
  { label: "지수와 로그", pattern: /지수|로그/ },
  { label: "삼각함수", pattern: /삼각\s*함수/ },
  { label: "미분", pattern: /미분/ },
  { label: "적분", pattern: /적분/ },
  { label: "확률과 통계", pattern: /확률|통계/ },
  { label: "함수", pattern: /함수/ },
  { label: "방정식", pattern: /방정식/ },
  { label: "문법", pattern: /문법/ },
  { label: "독해", pattern: /독해|지문/ },
  { label: "어휘", pattern: /어휘|단어/ },
  { label: "사료", pattern: /사료/ },
];

export function isWrongNoteId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function subscribeWrongNotes(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit() {
  for (const listener of listeners) listener();
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

function cleanPhoto(value: unknown): NotePhoto | null {
  if (!value || typeof value !== "object") return null;
  const photo = value as Partial<NotePhoto>;
  const mimeType = photo.mimeType === "image/png" || photo.mimeType === "image/webp" ? photo.mimeType : "image/jpeg";
  const base64 = typeof photo.base64 === "string" ? photo.base64.replace(/\s/g, "") : "";
  if (base64.length < 32 || base64.length > 220_000 || !/^[A-Za-z0-9+/=]+$/.test(base64)) return null;
  return { base64, mimeType };
}

export function cleanWrongNote(value: unknown): WrongNote | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<WrongNote>;
  if (typeof raw.id !== "string" || !isWrongNoteId(raw.id)) return null;
  const answer = clip(raw.answer, 20000);
  if (answer.length < 8) return null;
  const createdAt = typeof raw.createdAt === "string" && !Number.isNaN(Date.parse(raw.createdAt)) ? raw.createdAt : new Date().toISOString();
  return {
    id: raw.id,
    createdAt,
    subject: clip(raw.subject, 20) || "학습",
    unit: clip(raw.unit, 24),
    seen: clip(raw.seen, 500),
    summary: clip(raw.summary, 120) || "학습 문제",
    question: clip(raw.question, 500),
    answer,
    photo: cleanPhoto(raw.photo),
    reviewed: raw.reviewed === true,
    synced: raw.synced === true,
    hasPhoto: raw.hasPhoto === true || Boolean(cleanPhoto(raw.photo)),
  };
}

function readTombstones(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(TOMB_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && isWrongNoteId(item)).slice(0, 200) : [];
  } catch {
    return [];
  }
}

function writeTombstones(ids: string[]) {
  localStorage.setItem(TOMB_KEY, JSON.stringify(ids.slice(0, 200)));
}

export function readWrongNotes(): WrongNote[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    const buried = new Set(readTombstones());
    return parsed
      .map(cleanWrongNote)
      .filter((note): note is WrongNote => {
        if (!note) return false;
        return !buried.has(note.id);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, MAX_NOTES);
  } catch {
    return [];
  }
}

function persist(notes: WrongNote[]) {
  const next = notes
    .map(cleanWrongNote)
    .filter((note): note is WrongNote => Boolean(note))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_NOTES);
  const buried = new Set(readTombstones());
  const visible = next.filter((note) => !buried.has(note.id));
  try {
    localStorage.setItem(KEY, JSON.stringify(visible));
  } catch {
    const slim = visible.map((note, index) => (index < 8 ? note : { ...note, photo: null }));
    try {
      localStorage.setItem(KEY, JSON.stringify(slim));
    } catch {
      localStorage.setItem(KEY, JSON.stringify(slim.map((note) => ({ ...note, photo: null }))));
    }
  }
  emit();
}

export function wrongNoteCount(): number {
  return readWrongNotes().length;
}

export function guessStudyTags(text: string): { subject: string; unit: string } {
  const subject = SUBJECTS.find((item) => item.pattern.test(text))?.label || (/[A-Za-z]{5,}/.test(text) ? "영어" : "학습");
  const unit = UNITS.find((item) => item.pattern.test(text) && item.label !== subject)?.label || "";
  return { subject, unit };
}

function oneLine(value: string): string {
  return value
    .replace(/\$\$?/g, " ")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}_^]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildWrongNote(input: { question: string; answer: string; photo?: NotePhoto | null }): WrongNote {
  const answer = input.answer.trim();
  const question = input.question.replace(/\(사진을 첨부했어요\)/g, "").replace(/\s+/g, " ").trim();
  const { seen } = splitSeen(answer);
  const lead = splitStudySections(answer)[0]?.body || "";
  const tags = guessStudyTags(`${question}\n${seen}\n${answer}`);
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    subject: tags.subject,
    unit: tags.unit,
    seen: seen.slice(0, 500),
    summary: (oneLine(seen) || oneLine(lead) || oneLine(question) || "학습 문제").slice(0, 90),
    question: question.slice(0, 500),
    answer: answer.slice(0, 20000),
    photo: input.photo ?? null,
    reviewed: false,
    synced: false,
    hasPhoto: Boolean(input.photo),
  };
}

export function rememberWrongNote(note: WrongNote): boolean {
  const cleaned = cleanWrongNote(note);
  if (!cleaned) return false;
  const rest = readWrongNotes().filter((item) => item.id !== cleaned.id);
  persist([cleaned, ...rest]);
  return readWrongNotes().some((item) => item.id === cleaned.id);
}

export function setWrongNoteReviewed(id: string, reviewed: boolean) {
  persist(readWrongNotes().map((note) => (note.id === id ? { ...note, reviewed, synced: false } : note)));
  void patchWrongNote(id, reviewed);
}

export function forgetWrongNote(id: string) {
  const buried = readTombstones().filter((item) => item !== id);
  writeTombstones([id, ...buried]);
  persist(readWrongNotes().filter((note) => note.id !== id));
  void deleteWrongNoteRemote(id);
}

function mergeNotes(local: WrongNote[], remote: WrongNote[]): WrongNote[] {
  const buried = new Set(readTombstones());
  const map = new Map<string, WrongNote>();
  for (const note of remote) {
    if (!buried.has(note.id)) map.set(note.id, { ...note, synced: true });
  }
  for (const note of local) {
    if (buried.has(note.id)) continue;
    const other = map.get(note.id);
    if (!other) {
      map.set(note.id, note);
      continue;
    }
    map.set(note.id, {
      ...other,
      ...note,
      photo: note.photo ?? other.photo,
      reviewed: note.reviewed,
      hasPhoto: Boolean(note.photo || other.photo || note.hasPhoto || other.hasPhoto),
      synced: note.synced === true,
    });
  }
  return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_NOTES);
}

async function authHeaders(): Promise<Record<string, string>> {
  const supabase = getSupabase();
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

async function postWrongNote(note: WrongNote, headers: Record<string, string>): Promise<boolean> {
  const response = await fetch("/api/study-notes", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ note }),
  });
  return response.ok;
}

export async function pushWrongNote(note: WrongNote): Promise<void> {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return;
    const ok = await postWrongNote(note, headers);
    if (!ok) return;
    persist(readWrongNotes().map((item) => (item.id === note.id ? { ...item, synced: true } : item)));
  } catch {
    // 이 브라우저 저장은 이미 끝났고, 계정 동기화는 다음 열람에서 다시 시도한다.
  }
}

async function patchWrongNote(id: string, reviewed: boolean) {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return;
    const response = await fetch("/api/study-notes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ id, reviewed }),
    });
    if (!response.ok) return;
    persist(readWrongNotes().map((item) => (item.id === id ? { ...item, reviewed, synced: true } : item)));
  } catch {
    // 체크 상태는 이 브라우저에 남아 있다.
  }
}

async function deleteWrongNoteRemote(id: string) {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return;
    await fetch(`/api/study-notes?id=${encodeURIComponent(id)}`, { method: "DELETE", headers });
  } catch {
    // 삭제 표시는 이 브라우저에 남아 다음 동기화에서 다시 지운다.
  }
}

export async function syncWrongNotes(): Promise<WrongNote[]> {
  const local = readWrongNotes();
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return local;
    for (const note of local) {
      if (note.synced) continue;
      const ok = await postWrongNote(note, headers);
      if (ok) persist(readWrongNotes().map((item) => (item.id === note.id ? { ...item, synced: true } : item)));
    }
    const response = await fetch("/api/study-notes", { headers });
    if (!response.ok) return readWrongNotes();
    const data = (await response.json()) as { notes?: unknown };
    const remote = Array.isArray(data.notes) ? data.notes.map(cleanWrongNote).filter((note): note is WrongNote => Boolean(note)) : [];
    persist(mergeNotes(readWrongNotes(), remote));
    const pending = readWrongNotes().filter((note) => note.hasPhoto && !note.photo).slice(0, 12);
    await Promise.all(
      pending.map(async (note) => {
        const one = await fetch(`/api/study-notes?id=${encodeURIComponent(note.id)}`, { headers });
        if (!one.ok) return;
        const body = (await one.json()) as { note?: unknown };
        const full = cleanWrongNote(body.note);
        if (!full?.photo) return;
        persist(readWrongNotes().map((item) => (item.id === full.id ? { ...item, photo: full.photo, hasPhoto: true } : item)));
      }),
    );
    return readWrongNotes();
  } catch {
    return readWrongNotes();
  }
}

async function canvasJpeg(image: CanvasImageSource, width: number, height: number, edge: number, quality: number): Promise<string> {
  const scale = Math.min(1, edge / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, targetWidth, targetHeight);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("blob");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

export async function shrinkNotePhoto(photo: NotePhoto): Promise<NotePhoto | null> {
  if (typeof window === "undefined") return null;
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("image"));
    image.src = `data:${photo.mimeType || "image/jpeg"};base64,${photo.base64}`;
  });
  let edge = 960;
  let quality = 0.72;
  let base64 = await canvasJpeg(image, image.naturalWidth, image.naturalHeight, edge, quality);
  while (base64.length > 160_000 && (edge > 640 || quality > 0.56)) {
    if (quality > 0.56) quality = Math.round((quality - 0.08) * 100) / 100;
    else edge = Math.round(edge * 0.85);
    base64 = await canvasJpeg(image, image.naturalWidth, image.naturalHeight, edge, quality);
  }
  return base64.length <= 220_000 ? { base64, mimeType: "image/jpeg" } : null;
}
