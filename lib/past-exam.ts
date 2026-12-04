import { Type } from "@google/genai";
import { generateJson } from "@/lib/gemini-json";
import { getAdminSupabase } from "@/lib/supabase-admin";

export const PAST_EXAM_YEAR = 2027;
export const PAST_EXAM_MONTH = 11;
export const PAST_EXAM_TYPE = "수능";

export const PAST_EXAM_CREATE_SQL = `create table if not exists public.past_exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_year integer not null,
  exam_month integer not null,
  exam_type text not null,
  subject text not null,
  question_number integer not null,
  question_latex text not null default '',
  listening_script text,
  choices jsonb not null default '[]'::jsonb,
  official_answer text not null,
  has_figure boolean not null default false,
  is_verified boolean not null default false,
  unique (exam_year, exam_month, exam_type, subject, question_number)
);`;

export const PAST_EXAM_RLS_SQL = "alter table public.past_exam_questions enable row level security;";

export type ExamHit = {
  subject: string;
  questionNumber: number;
  officialAnswer: string;
  sentence: string;
};

export function officialExamSentence(answer: string): string {
  return `이 문제는 평가원 공식 기출이며 확정 정답은 [${answer}]이다. 반드시 이 정답을 기준으로 1타 강사 풀이를 전개하라`;
}

export function enforceOfficialExam(reply: string, answer: string): string {
  const sentence = officialExamSentence(answer);
  if (reply.includes(sentence)) return reply;
  return `${sentence}\n\n${reply}`.trim();
}

export function canonicalExamSubject(base: string, track = ""): string | null {
  const compact = `${base} ${track}`.replace(/\s/g, "");
  const area = compact.includes("한국사")
    ? "한국사"
    : compact.includes("국어")
      ? "국어"
      : compact.includes("수학")
        ? "수학"
        : compact.includes("영어")
          ? "영어"
          : "";
  if (!area) return null;
  if (area === "영어" || area === "한국사") return area;
  if (compact.includes("화법") || compact.includes("화작")) return "국어(화법과 작문)";
  if (compact.includes("언어와매체") || compact.includes("언매")) return "국어(언어와 매체)";
  if (compact.includes("확률") || compact.includes("확통")) return "수학(확률과 통계)";
  if (compact.includes("미적")) return "수학(미적분)";
  if (area === "수학" && /기하/.test(track)) return "수학(기하)";
  if (!track.trim() || /공통/.test(track) || track.replace(/\s/g, "") === area) return area;
  return null;
}

function rawBase64(value: string): string {
  const matched = value.match(/^data:[^;]+;base64,([\s\S]*)$/i);
  return (matched ? matched[1] : value).replace(/\s/g, "");
}

function mentionedYear(text: string): number | null {
  const match = text.match(/20\d{2}/);
  return match ? Number(match[0]) : null;
}

function questionNumber(text: string): number | null {
  const match = text.match(/(?:문항\s*)?(\d{1,2})\s*번/);
  if (!match) return null;
  const number = Number(match[1]);
  return number >= 1 && number <= 45 ? number : null;
}

function subjectFromText(text: string, number: number): string | null {
  const area = /한국사/.test(text) ? "한국사" : /국어/.test(text) ? "국어" : /수학/.test(text) ? "수학" : /영어/.test(text) ? "영어" : "";
  if (!area) return null;
  const elective = /화법과\s*작문|화작/.test(text)
    ? "화법과 작문"
    : /언어와\s*매체|언매/.test(text)
      ? "언어와 매체"
      : /확률과\s*통계|확통/.test(text)
        ? "확률과 통계"
        : /미적분/.test(text)
          ? "미적분"
          : /기하/.test(text)
            ? "기하"
            : "";
  if (elective) return canonicalExamSubject(area, elective);
  if (area === "국어" && number >= 35) return null;
  if (area === "수학" && number >= 23) return null;
  return area;
}

async function lookupVerified(subject: string, questionNumberValue: number): Promise<ExamHit | null> {
  const admin = getAdminSupabase();
  if (!admin) return null;
  const { data, error } = await admin
    .from("past_exam_questions")
    .select("subject, question_number, official_answer, is_verified")
    .eq("exam_year", PAST_EXAM_YEAR)
    .eq("exam_month", PAST_EXAM_MONTH)
    .eq("exam_type", PAST_EXAM_TYPE)
    .eq("subject", subject)
    .eq("question_number", questionNumberValue)
    .eq("is_verified", true)
    .maybeSingle();
  if (error || !data) return null;
  const answer = typeof data.official_answer === "string" ? data.official_answer.trim() : "";
  if (!answer || data.is_verified !== true) return null;
  return {
    subject: String(data.subject),
    questionNumber: Number(data.question_number),
    officialAnswer: answer,
    sentence: officialExamSentence(answer),
  };
}

function shouldIdentifyImage(text: string): boolean {
  if (!text.trim()) return true;
  return /수능|기출|평가원|모의고사|학력평가|문제\s*풀|풀어|정답|해설|문항|국어\s*영역|수학\s*영역|영어\s*영역|한국사/.test(text);
}

const IDENTIFY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    match: { type: Type.STRING },
    subject: { type: Type.STRING },
    track: { type: Type.STRING },
    questionNumber: { type: Type.NUMBER },
    year: { type: Type.NUMBER },
  },
  required: ["match", "subject", "track", "questionNumber", "year"],
};

export async function matchVerifiedExam(input: {
  apiKey?: string;
  text: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<ExamHit | null> {
  if (!getAdminSupabase()) return null;
  const text = input.text.trim();
  const year = mentionedYear(text);
  if (year && year !== PAST_EXAM_YEAR) return null;
  const number = questionNumber(text);
  if (number && /국어|수학|영어|한국사|수능|기출/.test(text)) {
    const subject = subjectFromText(text, number);
    if (subject) {
      const hit = await lookupVerified(subject, number);
      if (hit) return hit;
    }
  }
  if (!input.apiKey || !input.imageBase64 || !input.mimeType || !shouldIdentifyImage(text)) return null;
  try {
    const parsed = await generateJson({
      apiKey: input.apiKey,
      prompt:
        "사진이 2027학년도 대학수학능력시험 홀수형 문제이면 match는 yes다. 아니면 no다. 약, 고지서, 상품, 풍경이면 no다. subject는 국어, 수학, 영어, 한국사 중 하나다. 선택 과목이 보이면 track에 화법과 작문, 언어와 매체, 확률과 통계, 미적분, 기하 중 하나를 넣고, 없으면 공통이다. questionNumber는 보이는 문항 번호다. 여러 문항이면 가장 앞에 완성된 문항 번호다. year는 2027이 아니면 0이다.",
      images: [{ mimeType: input.mimeType, data: rawBase64(input.imageBase64) }],
      maxOutputTokens: 200,
      timeoutMs: 12000,
      schema: IDENTIFY_SCHEMA,
    }) as { match?: unknown; subject?: unknown; track?: unknown; questionNumber?: unknown; year?: unknown };
    if (String(parsed.match).toLowerCase() !== "yes") return null;
    if (Number(parsed.year) && Number(parsed.year) !== PAST_EXAM_YEAR) return null;
    const found = Number(parsed.questionNumber);
    if (!Number.isInteger(found) || found < 1 || found > 45) return null;
    const subject = canonicalExamSubject(String(parsed.subject ?? ""), String(parsed.track ?? ""));
    if (!subject) return null;
    return lookupVerified(subject, found);
  } catch {
    return null;
  }
}
