import { cache } from "react";
import { getAdminSupabase } from "@/lib/supabase-admin";

const BUCKET = "study-shares";

export type StudyShare = {
  id: string;
  question: string;
  answer: string;
  summary: string;
  createdAt: string;
};

const memory = new Map<string, StudyShare>();

const PHOTO_NOISE = /이 사진이 무엇인지|이 사진 좀 봐줘/;

export function isStudyShareId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function oneLine(value: string): string {
  return value.replace(/\(사진을 첨부했어요\)/g, "").replace(/\s+/g, " ").trim();
}

export function studyShareSummary(question: string, answer: string): string {
  const asked = oneLine(question);
  const source = !asked || PHOTO_NOISE.test(asked) ? answer : asked;
  const plain = source.replace(/\[[^\]]+\]/g, " ").replace(/\s+/g, " ").trim();
  return (plain || "학습 문제 정밀 풀이").slice(0, 110);
}

export function studyShareHeading(share: Pick<StudyShare, "question" | "summary">): string {
  const asked = oneLine(share.question);
  if (!asked || PHOTO_NOISE.test(asked)) return share.summary;
  return asked;
}

async function ensureBucket(): Promise<void> {
  const db = getAdminSupabase();
  if (!db) return;
  const { error } = await db.storage.createBucket(BUCKET, { public: false });
  if (!error) return;
  const message = error.message.toLowerCase();
  if (message.includes("exist") || message.includes("already") || message.includes("duplicate")) return;
}

export async function createStudyShare(question: string, answer: string, requestedId?: string): Promise<StudyShare | null> {
  const id = requestedId && isStudyShareId(requestedId) ? requestedId : crypto.randomUUID();
  const cleanedQuestion = question.replace(/\u0000/g, "").trim().slice(0, 800);
  const cleanedAnswer = answer.replace(/\u0000/g, "").trim().slice(0, 20000);
  if (cleanedAnswer.length < 20) return null;
  const row: StudyShare = {
    id,
    question: cleanedQuestion || "학습 문제",
    answer: cleanedAnswer,
    summary: studyShareSummary(cleanedQuestion, cleanedAnswer),
    createdAt: new Date().toISOString(),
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
      summary: typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary : studyShareSummary(parsed.question ?? "", parsed.answer),
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : new Date().toISOString(),
    };
    memory.set(id, row);
    return row;
  } catch {
    return null;
  }
});
