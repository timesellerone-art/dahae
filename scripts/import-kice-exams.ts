import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Type } from "@google/genai";
import { generateJson } from "@/lib/gemini-json";
import {
  canonicalExamSubject,
  PAST_EXAM_CREATE_SQL,
  PAST_EXAM_MONTH,
  PAST_EXAM_RLS_SQL,
  PAST_EXAM_TYPE,
  PAST_EXAM_YEAR,
} from "@/lib/past-exam";
import { supabaseProjectUrl } from "@/lib/supabase-url";

const exec = promisify(execFile);
const ROOT = path.resolve(process.cwd());
const DATA = path.join(ROOT, "data", "kice-exams");
const CACHE = path.join(DATA, ".cache");
const PROMPT_VERSION = "v1";

const PAPERS = [
  { base: "국어", paper: "국어영역_정답표.pdf", answer: "국어영역_정답표 (1).pdf", batch: 2 },
  { base: "수학", paper: "수학영역_정답표.pdf", answer: "수학영역_정답표 (1).pdf", batch: 1 },
  { base: "영어", paper: "영어영역_정답표.pdf", answer: "영어영역_정답표 (1).pdf", batch: 2 },
  { base: "한국사", paper: "한국사영역_정답표.pdf", answer: "한국사영역_정답표 (1).pdf", batch: 2 },
] as const;

const LISTENING = "영어영역듣기평가대본.pdf";

const ANSWER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    rows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.NUMBER },
          answer: { type: Type.STRING },
          kind: { type: Type.STRING },
          track: { type: Type.STRING },
        },
        required: ["number", "answer", "kind", "track"],
      },
    },
  },
  required: ["rows"],
};

const QUESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    form: { type: Type.STRING },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.NUMBER },
          track: { type: Type.STRING },
          question_latex: { type: Type.STRING },
          choices: { type: Type.ARRAY, items: { type: Type.STRING } },
          has_figure: { type: Type.STRING },
        },
        required: ["number", "track", "question_latex", "choices", "has_figure"],
      },
    },
  },
  required: ["form", "questions"],
};

const LISTEN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.NUMBER },
          script: { type: Type.STRING },
        },
        required: ["number", "script"],
      },
    },
  },
  required: ["items"],
};

type Official = { subject: string; number: number; answer: string; kind: "choice" | "short" };
type Question = { subject: string; number: number; latex: string; choices: string[]; hasFigure: boolean; script: string };

type PageInfo = { page: number; form: "odd" | "even" | "unknown"; image: string; chars: number; text: string; dir: string };

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([^#=\s]+)\s*=\s*(.*)$/);
    if (!match || process.env[match[1]]) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}

function keyOf(subject: string, number: number): string {
  return `${subject}#${number}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function readAnswer(raw: string, kindRaw: string): { answer: string; kind: "choice" | "short" } | null {
  const text = raw.trim().replace(/\s/g, "");
  const circled = "①②③④⑤".indexOf(text);
  if (circled >= 0) return { answer: String(circled + 1), kind: "choice" };
  const short = /short|주관|단답/.test(kindRaw);
  if (/^[1-5]$/.test(text) && !short) return { answer: text, kind: "choice" };
  if (/^\d{1,4}$/.test(text)) return { answer: String(Number(text)), kind: "short" };
  return null;
}

function subjectOf(base: string, track: string, number: number): string | null {
  const elective = canonicalExamSubject(base, track || "공통");
  if (!elective) return null;
  if (elective.includes("(")) return elective;
  if (base === "국어" && number >= 35) return null;
  if (base === "수학" && number >= 23) return null;
  return elective;
}

function hash(value: string): string {
  return crypto.createHash("sha1").update(value).digest("hex").slice(0, 20);
}

async function cachedJson(label: string, run: () => Promise<unknown>): Promise<unknown> {
  const file = path.join(CACHE, "gemini", `${hash(PROMPT_VERSION + label)}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
  const value = await run();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
  return value;
}

async function runSql(sql: string): Promise<void> {
  const url = supabaseProjectUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) throw new Error("Supabase URL 또는 service role 키가 없습니다.");
  const ref = new URL(url).hostname.split(".")[0];
  const attempts = [
    ["pg", `${url}/pg/query`],
    ["pg-meta", `${url}/pg-meta/default/query`],
    ["management", `https://api.supabase.com/v1/projects/${ref}/database/query`],
  ];
  const errors: string[] = [];
  for (const [via, endpoint] of attempts) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ query: sql }),
    });
    const body = await response.text();
    if (response.ok) {
      console.log(`sql ok via ${via}`);
      return;
    }
    errors.push(`${via} ${response.status} ${body.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  throw new Error(`past_exam_questions를 만들지 못했습니다. service role 키는 조회만 되고 CREATE TABLE은 거절됩니다. ${errors.join(" | ")}`);
}

async function ensureTable(admin: SupabaseClient) {
  await runSql(PAST_EXAM_CREATE_SQL);
  await runSql(PAST_EXAM_RLS_SQL);
  await runSql("notify pgrst, 'reload schema';");
  const { error } = await admin.from("past_exam_questions").select("id").limit(1);
  if (error) throw new Error(`테이블 확인 실패: ${error.message}`);
  console.log("past_exam_questions ready");
}

function adminClient(): SupabaseClient {
  const url = supabaseProjectUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) throw new Error("Supabase URL 또는 service role 키가 없습니다.");
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function renderPdf(pdf: string): Promise<PageInfo[]> {
  const dir = path.join(CACHE, "pages", hash(pdf));
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(CACHE, "render_pdf.py");
  if (!fs.existsSync(script)) {
    fs.writeFileSync(
      script,
      [
        "import json, sys",
        "from pathlib import Path",
        "import fitz",
        "src = Path(sys.argv[1])",
        "out = Path(sys.argv[2])",
        "out.mkdir(parents=True, exist_ok=True)",
        "doc = fitz.open(src)",
        "meta = []",
        "for i, page in enumerate(doc):",
        "    text = page.get_text('text') or ''",
        "    form = 'unknown'",
        "    if '짝수' in text and '홀수' not in text:",
        "        form = 'even'",
        "    elif '홀수' in text:",
        "        form = 'odd'",
        "    dest = out / f'p{i+1:03d}.jpg'",
        "    if not dest.exists():",
        "        pix = page.get_pixmap(matrix=fitz.Matrix(2.4, 2.4), alpha=False)",
        "        try:",
        "            pix.save(str(dest), jpg_quality=88)",
        "        except TypeError:",
        "            pix.save(str(dest))",
        "    (out / f'p{i+1:03d}.txt').write_text(text, encoding='utf-8')",
        "    meta.append({'page': i + 1, 'form': form, 'image': dest.name, 'chars': len(text)})",
        "print(json.dumps({'pages': meta}, ensure_ascii=False))",
      ].join("\n"),
      "utf8",
    );
  }
  const { stdout } = await exec("python", [script, path.join(DATA, pdf), dir], {
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    maxBuffer: 8_000_000,
  });
  const line = stdout
    .trim()
    .split(/\r?\n/)
    .filter((item) => item.startsWith("{"))
    .pop();
  if (!line) throw new Error(`${pdf} 렌더 결과를 읽지 못했습니다.`);
  const parsed = JSON.parse(line) as { pages: { page: number; form: PageInfo["form"]; image: string; chars: number }[] };
  return parsed.pages.map((page) => ({
    ...page,
    dir,
    text: fs.readFileSync(path.join(dir, page.image.replace(/\.jpg$/, ".txt")), "utf8"),
  }));
}

function imagePart(page: PageInfo): { mimeType: string; data: string } {
  return { mimeType: "image/jpeg", data: fs.readFileSync(path.join(page.dir, page.image)).toString("base64") };
}

function oddPages(pages: PageInfo[]): PageInfo[] {
  return pages.filter((page) => page.form !== "even");
}

function batches(pages: PageInfo[], size: number): PageInfo[][] {
  const out: PageInfo[][] = [];
  let bucket: PageInfo[] = [];
  for (const page of pages) {
    if (page.form === "unknown") {
      if (bucket.length) out.push(bucket);
      out.push([page]);
      bucket = [];
      continue;
    }
    bucket.push(page);
    if (bucket.length >= size) {
      out.push(bucket);
      bucket = [];
    }
  }
  if (bucket.length) out.push(bucket);
  return out;
}

async function gemini(apiKey: string, label: string, prompt: string, pages: PageInfo[], schema: object): Promise<unknown> {
  console.log(`gemini ${label}`);
  return cachedJson(label, () =>
    generateJson({
      apiKey,
      prompt,
      images: pages.map(imagePart),
      schema,
      maxOutputTokens: 8192,
      timeoutMs: 120000,
    }),
  );
}

function addOfficial(target: Map<string, Official>, base: string, row: Record<string, unknown>, errors: string[]) {
  const number = Math.round(Number(row.number));
  if (!Number.isInteger(number) || number < 1 || number > 45) return;
  const subject = subjectOf(base, String(row.track ?? ""), number);
  if (!subject) {
    errors.push(`${base} ${number} track=${String(row.track ?? "")}`);
    return;
  }
  const parsed = readAnswer(String(row.answer ?? ""), String(row.kind ?? ""));
  if (!parsed || (parsed.kind === "choice" && !/^[1-5]$/.test(parsed.answer))) {
    errors.push(`${subject} ${number} answer=${String(row.answer ?? "")}`);
    return;
  }
  const id = keyOf(subject, number);
  const prev = target.get(id);
  if (prev && prev.answer !== parsed.answer) errors.push(`conflict ${id}`);
  else target.set(id, { subject, number, answer: parsed.answer, kind: parsed.kind });
}

function assertAnswerCoverage(official: Map<string, Official>) {
  const count = (subject: string) => [...official.values()].filter((item) => item.subject === subject).length;
  const rules: [string, number][] = [
    ["국어", 30],
    ["국어(화법과 작문)", 8],
    ["국어(언어와 매체)", 8],
    ["수학", 15],
    ["수학(확률과 통계)", 5],
    ["수학(미적분)", 5],
    ["수학(기하)", 5],
    ["영어", 40],
    ["한국사", 18],
  ];
  const gaps = rules.filter(([subject, min]) => count(subject) < min).map(([subject, min]) => `${subject} ${count(subject)}/${min}`);
  if (gaps.length) throw new Error(`정답표 교차검증 실패: ${gaps.join(", ")}`);
}

function addQuestion(target: Map<string, Question>, base: string, row: Record<string, unknown>) {
  const number = Math.round(Number(row.number));
  if (!Number.isInteger(number) || number < 1 || number > 45) return;
  const subject = subjectOf(base, String(row.track ?? ""), number);
  if (!subject) return;
  const latex = String(row.question_latex ?? "").trim();
  const choices = asArray(row.choices).map((item) => String(item).trim()).filter(Boolean).slice(0, 5);
  const hasFigure = /yes|true|1|예/.test(String(row.has_figure ?? "").toLowerCase());
  const id = keyOf(subject, number);
  const next: Question = { subject, number, latex, choices, hasFigure, script: "" };
  const prev = target.get(id);
  if (!prev || next.latex.length > prev.latex.length) {
    target.set(id, { ...next, choices: next.choices.length >= (prev?.choices.length ?? 0) ? next.choices : prev?.choices ?? [], hasFigure: hasFigure || Boolean(prev?.hasFigure), script: prev?.script ?? "" });
  } else if (prev) {
    target.set(id, { ...prev, choices: next.choices.length > prev.choices.length ? next.choices : prev.choices, hasFigure: prev.hasFigure || hasFigure });
  }
}

function questionPrompt(base: string, only: Official[] = []): string {
  const focus = only.length
    ? `다음 문항만 추출한다: ${only.map((item) => `${item.subject} ${item.number}번`).join(", ")}. 다른 번호는 넣지 마라.`
    : "보이는 문항만 넣는다.";
  return `너는 2027학년도 대학수학능력시험 홀수형 ${base} 문제지를 그대로 옮긴다. 정답을 맞히거나 해설하지 마라. ${focus}
짝수형 페이지면 form은 짝수이고 questions는 빈 배열이다. 홀수형이면 form은 홀수다.
question_latex에는 그 문항이 참조하는 지문과 발문을 함께 넣는다. 수식은 LaTeX로 쓴다. 그림이 있으면 has_figure는 yes이고 그림은 [그림]이라고만 적는다. 그림 속 숫자를 지어내지 마라.
choices는 보이는 보기 본문만 번호 없이 넣는다. 주관식이면 빈 배열이다.
track은 공통, 화법과 작문, 언어와 매체, 확률과 통계, 미적분, 기하 중 페이지에 보이는 것이다. 영어와 한국사는 공통이다.
표에 없는 문항을 만들지 마라.`;
}

function pageMightContain(page: PageInfo, number: number): boolean {
  if (page.chars < 40) return true;
  return new RegExp(`(?:^|\\n)\\s*${number}\\s*\\.`, "m").test(page.text);
}

function incomplete(found: Map<string, Question>, expected: Official[]): Official[] {
  return expected.filter((item) => {
    const question = found.get(keyOf(item.subject, item.number));
    if (!question || question.latex.length < 8) return true;
    return item.kind === "choice" && question.choices.length < 4;
  });
}

async function extractQuestions(apiKey: string, base: string, pages: PageInfo[], batch: number, expected: Official[]): Promise<Map<string, Question>> {
  const found = new Map<string, Question>();
  const usable = oddPages(pages);
  for (const group of batches(usable, batch)) {
    const label = `${base}-q-${group.map((page) => page.page).join("-")}`;
    const parsed = asRecord(await gemini(apiKey, label, questionPrompt(base), group, QUESTION_SCHEMA));
    if (String(parsed.form ?? "").includes("짝수")) continue;
    for (const row of asArray(parsed.questions)) addQuestion(found, base, asRecord(row));
  }
  const missing = incomplete(found, expected);
  if (!missing.length) return found;
  const candidates = usable.filter((page) => missing.some((item) => pageMightContain(page, item.number)));
  for (const group of batches(candidates.length ? candidates : usable, 1)) {
    const label = `${base}-retry-${missing.map((item) => `${item.subject}${item.number}`).join(".")}-p${group.map((page) => page.page).join("-")}`;
    const parsed = asRecord(await gemini(apiKey, label, questionPrompt(base, missing), group, QUESTION_SCHEMA));
    if (String(parsed.form ?? "").includes("짝수")) continue;
    for (const row of asArray(parsed.questions)) addQuestion(found, base, asRecord(row));
  }
  return found;
}

async function main() {
  loadEnv();
  const apiKey = process.env.GEMINI_API_KEY || "";
  if (!apiKey) throw new Error("GEMINI_API_KEY가 없습니다.");
  const admin = adminClient();
  await ensureTable(admin);

  const official = new Map<string, Official>();
  const questions = new Map<string, Question>();
  for (const paper of PAPERS) {
    const answerPages = oddPages(await renderPdf(paper.answer)).filter((page) => page.form === "odd");
    const page = answerPages[0];
    if (!page) throw new Error(`${paper.base} 홀수형 정답표 페이지가 없습니다.`);
    let errors: string[] = [];
    const parsed = asRecord(
      await gemini(
        apiKey,
        `${paper.base}-answer`,
        `이 이미지는 2027학년도 대학수학능력시험 ${paper.base} 영역 홀수형 정답표다. 배점 2, 3, 4는 정답이 아니다. 객관식 kind는 choice이고 answer는 1부터 5다. 주관식 kind는 short이고 answer는 정답 칸의 정수다. track은 공통, 화법과 작문, 언어와 매체, 확률과 통계, 미적분, 기하 중 열 제목이다. 영어와 한국사는 공통이다. 표에 없는 번호는 넣지 마라.`,
        [page],
        ANSWER_SCHEMA,
      ),
    );
    for (const row of asArray(parsed.rows)) addOfficial(official, paper.base, asRecord(row), errors);
    if (errors.length) console.log(`${paper.base} answer warnings ${errors.length}`);
    console.log(`${paper.base} answers ${[...official.values()].filter((item) => item.subject === paper.base || item.subject.startsWith(`${paper.base}(`)).length}`);
  }
  assertAnswerCoverage(official);

  for (const paper of PAPERS) {
    const pages = await renderPdf(paper.paper);
    const expected = [...official.values()].filter((item) => item.subject === paper.base || item.subject.startsWith(`${paper.base}(`));
    const found = await extractQuestions(apiKey, paper.base, pages, paper.batch, expected);
    for (const [id, question] of found) questions.set(id, question);
    console.log(`${paper.base} questions ${found.size}`);
  }

  const listeningPages = await renderPdf(LISTENING);
  const scripts = new Map<number, string>();
  const readScripts = (parsed: unknown) => {
    for (const row of asArray(asRecord(parsed).items)) {
      const number = Math.round(Number(asRecord(row).number));
      const script = String(asRecord(row).script ?? "").trim();
      if (number >= 1 && number <= 17 && script.length > (scripts.get(number)?.length ?? 0)) scripts.set(number, script);
    }
  };
  for (const group of batches(listeningPages, 3)) {
    readScripts(
      await gemini(
        apiKey,
        `listen-${group.map((page) => page.page).join("-")}`,
        "2027학년도 수능 영어 듣기 대본이다. 문항 번호와 영어 대사를 그대로 옮겨라. 해설이나 정답을 쓰지 마라.",
        group,
        LISTEN_SCHEMA,
      ),
    );
  }
  const missingScripts = Array.from({ length: 17 }, (_, index) => index + 1).filter((number) => (scripts.get(number)?.length ?? 0) < 20);
  if (missingScripts.length) {
    for (const group of batches(listeningPages, 2)) {
      readScripts(
        await gemini(
          apiKey,
          `listen-retry-${missingScripts.join(".")}-p${group.map((page) => page.page).join("-")}`,
          `2027학년도 수능 영어 듣기 대본이다. 다음 번호만 옮겨라: ${missingScripts.join(", ")}. 영어 대사를 그대로 쓰고 해설이나 정답은 쓰지 마라.`,
          group,
          LISTEN_SCHEMA,
        ),
      );
    }
  }
  for (const [number, script] of scripts) {
    const item = questions.get(keyOf("영어", number));
    if (item) item.script = script;
  }

  const missing: string[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const item of official.values()) {
    const question = questions.get(keyOf(item.subject, item.number));
    const script = item.subject === "영어" && item.number <= 17 ? question?.script ?? "" : "";
    const choices = item.kind === "short" ? [] : question?.choices ?? [];
    if (!question || question.latex.length < 8 || (item.kind === "choice" && choices.length < 4) || (item.subject === "영어" && item.number <= 17 && script.length < 20)) {
      missing.push(keyOf(item.subject, item.number));
      continue;
    }
    rows.push({
      exam_year: PAST_EXAM_YEAR,
      exam_month: PAST_EXAM_MONTH,
      exam_type: PAST_EXAM_TYPE,
      subject: item.subject,
      question_number: item.number,
      question_latex: question.latex.slice(0, 12000),
      listening_script: script || null,
      choices,
      official_answer: item.answer,
      has_figure: question.hasFigure,
      is_verified: true,
    });
  }
  if (missing.length || rows.length !== official.size) {
    console.log(`검증 실패 ${rows.length}/${official.size} 누락 ${missing.slice(0, 30).join(", ")}`);
    process.exitCode = 1;
    return;
  }
  for (let index = 0; index < rows.length; index += 80) {
    const { error } = await admin.from("past_exam_questions").upsert(rows.slice(index, index + 80), {
      onConflict: "exam_year,exam_month,exam_type,subject,question_number",
    });
    if (error) throw new Error(error.message);
  }
  const { count, error } = await admin
    .from("past_exam_questions")
    .select("id", { count: "exact", head: true })
    .eq("exam_year", PAST_EXAM_YEAR)
    .eq("exam_type", PAST_EXAM_TYPE)
    .eq("is_verified", true);
  if (error) throw new Error(error.message);
  console.log(`verified rows ${count}`);
  if (count !== rows.length) throw new Error(`적재 건수 불일치 ${count} != ${rows.length}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "import failed");
  process.exitCode = 1;
});
