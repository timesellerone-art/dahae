import { cache } from "react";
import { getAdminSupabase } from "@/lib/supabase-admin";
import { studyShareTitle } from "@/lib/study-share-text";

const BUCKET = "study-shares";

export type StudySharePhoto = { base64: string; mimeType: string };

export type StudyShare = {
  id: string;
  question: string;
  answer: string;
  summary: string;
  createdAt: string;
  photo: StudySharePhoto | null;
};

const memory = new Map<string, StudyShare>();

export function isStudyShareId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function studyShareSummary(question: string, answer: string): string {
  return studyShareTitle(question, answer);
}

export function studyShareHeading(share: Pick<StudyShare, "question" | "answer">): string {
  return studyShareTitle(share.question, share.answer);
}

function cleanSharePhoto(value: unknown): StudySharePhoto | null {
  if (!value || typeof value !== "object") return null;
  const photo = value as Partial<StudySharePhoto>;
  const mimeType = photo.mimeType === "image/png" || photo.mimeType === "image/webp" ? photo.mimeType : "image/jpeg";
  const base64 = typeof photo.base64 === "string" ? photo.base64.replace(/\s/g, "") : "";
  if (base64.length < 32 || base64.length > 220_000 || !/^[A-Za-z0-9+/=]+$/.test(base64)) return null;
  return { base64, mimeType };
}

async function ensureBucket(): Promise<void> {
  const db = getAdminSupabase();
  if (!db) return;
  const { error } = await db.storage.createBucket(BUCKET, { public: false });
  if (!error) return;
  const message = error.message.toLowerCase();
  if (message.includes("exist") || message.includes("already") || message.includes("duplicate")) return;
}

export async function createStudyShare(question: string, answer: string, requestedId?: string, photo?: unknown): Promise<StudyShare | null> {
  const id = requestedId && isStudyShareId(requestedId) ? requestedId : crypto.randomUUID();
  const cleanedQuestion = question
    .replace(/\u0000/g, "")
    .replace(/이 사진이 무엇인지 핵심만 바로 설명해주고, 상품이면 최저가와 구매 정보를 알려줘/g, "")
    .replace(/\(사진을 첨부했어요\)/g, "")
    .trim()
    .slice(0, 800);
  const cleanedAnswer = answer.replace(/\u0000/g, "").trim().slice(0, 20000);
  if (cleanedAnswer.length < 20) return null;
  const row: StudyShare = {
    id,
    question: cleanedQuestion || "학습 문제",
    answer: cleanedAnswer,
    summary: studyShareSummary(cleanedQuestion, cleanedAnswer),
    createdAt: new Date().toISOString(),
    photo: cleanSharePhoto(photo),
  };
  const db = getAdminSupabase();
  if (!db) {
    memory.set(id, row);
    return row;
  }
  const file = `${id}.json`;
  const payload = JSON.stringify(row);
  let uploaded = await db.storage.from(BUCKET).upload(file, payload, {
    contentType: "application/json; charset=utf-8",
    upsert: false,
  });
  if (uploaded.error && /bucket/i.test(uploaded.error.message)) {
    await ensureBucket();
    uploaded = await db.storage.from(BUCKET).upload(file, payload, {
      contentType: "application/json; charset=utf-8",
      upsert: false,
    });
  }
  if (uploaded.error) return null;
  memory.set(id, row);
  return row;
}

export const readStudyShare = cache(async (id: string): Promise<StudyShare | null> => {
  if (!isStudyShareId(id)) return null;
  const cached = memory.get(id);
  if (cached) return cached;
  const db = getAdminSupabase();
  if (!db) return null;
  const { data, error } = await db.storage.from(BUCKET).download(`${id}.json`);
  if (error || !data) return null;
  try {
    const parsed = JSON.parse(await data.text()) as Partial<StudyShare>;
    if (parsed.id !== id || typeof parsed.answer !== "string" || !parsed.answer.trim()) return null;
    const row: StudyShare = {
      id,
      question: typeof parsed.question === "string" ? parsed.question : "학습 문제",
      answer: parsed.answer,
      summary: studyShareSummary(typeof parsed.question === "string" ? parsed.question : "", parsed.answer),
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : new Date().toISOString(),
      photo: cleanSharePhoto(parsed.photo),
    };
    memory.set(id, row);
    return row;
  } catch {
    return null;
  }
});
