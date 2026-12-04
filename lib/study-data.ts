import { dataGoKrServiceKey, fetchDataGoKr, PUBLIC_ENDPOINTS } from "@/lib/data-go-kr";
import { seoulDay } from "@/lib/seoul-time";

export const PHOTO_SOLVE_NUDGE = "시험이 2주 안으로 다가왔어요. 문제 사진을 찍어 보내 주시면 바로 풀어 드릴게요.";

const SIDO_REGION: [string, string][] = [
  ["서울", "11"],
  ["부산", "21"],
  ["대구", "22"],
  ["인천", "23"],
  ["광주", "24"],
  ["대전", "25"],
  ["울산", "26"],
  ["세종", "29"],
  ["충청북", "33"],
  ["충청남", "34"],
  ["전라북", "35"],
  ["전라남", "36"],
  ["경상북", "37"],
  ["경상남", "38"],
  ["충북", "33"],
  ["충남", "34"],
  ["전북", "35"],
  ["전남", "36"],
  ["경북", "37"],
  ["경남", "38"],
  ["경기", "31"],
  ["강원", "32"],
  ["제주", "39"],
];

type Row = Record<string, string>;

function usableKey(name: string): string {
  const value = (process.env[name] || "").trim();
  if (value.length < 8) return "";
  if (/여기에|복사한|your[_\s-]?key|changeme|placeholder|todo|xxx/i.test(value)) return "";
  return value;
}

export function knowledgeFallback(source: string): Record<string, unknown> {
  return {
    ok: false,
    fallback: "gemini",
    source,
    rows: [],
    note: `${source} 키가 없어 조회하지 못했다. 기본 지식으로 답하되, 확인되지 않은 숫자·일정·합격선·도서관 이름·학교 급식은 만들지 마라.`,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function ymd(day = seoulDay()): string {
  return day.replace(/-/g, "");
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00+09:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return seoulDay(date);
}

function regionCode(sido: string): string {
  const compact = sido.replace(/\s/g, "");
  return SIDO_REGION.find(([name]) => compact.includes(name))?.[1] ?? "";
}

async function readJson(url: URL): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const body = await response.text();
  if (!response.ok) throw new Error(`http ${response.status}`);
  return JSON.parse(body) as unknown;
}

function neisRows(payload: unknown, key: string): Record<string, unknown>[] {
  if (!isRecord(payload)) return [];
  const block = payload[key];
  if (!Array.isArray(block)) return [];
  const rows: Record<string, unknown>[] = [];
  for (const part of block) {
    if (!isRecord(part) || !Array.isArray(part.row)) continue;
    for (const row of part.row) if (isRecord(row)) rows.push(row);
  }
  return rows;
}

function neisMessage(payload: unknown): string {
  if (!isRecord(payload) || !isRecord(payload.RESULT)) return "";
  const code = textOf(payload.RESULT.CODE);
  if (!code || code === "INFO-000") return "";
  if (code === "INFO-200") return "";
  return textOf(payload.RESULT.MESSAGE) || code;
}

async function neis(path: string, params: Record<string, string>): Promise<unknown | null> {
  const key = usableKey("NEIS_API_KEY");
  if (!key) return null;
  const url = new URL(`https://open.neis.go.kr/hub/${path}`);
  url.searchParams.set("KEY", key);
  url.searchParams.set("Type", "json");
  url.searchParams.set("pIndex", "1");
  url.searchParams.set("pSize", params.pSize || "10");
  for (const [name, value] of Object.entries(params)) {
    if (!value || name === "pSize") continue;
    url.searchParams.set(name, value);
  }
  return readJson(url);
}

function schoolRow(row: Record<string, unknown>): Row {
  return {
    name: textOf(row.SCHUL_NM),
    office: textOf(row.ATPT_OFCDC_SC_NM),
    officeCode: textOf(row.ATPT_OFCDC_SC_CODE),
    schoolCode: textOf(row.SD_SCHUL_CODE),
    kind: textOf(row.SCHUL_KND_SC_NM),
    address: textOf(row.ORG_RDNMA),
    phone: textOf(row.ORG_TELNO),
  };
}

async function findSchools(name: string): Promise<Row[]> {
  const payload = await neis("schoolInfo", { SCHUL_NM: name, pSize: "5" });
  if (!payload) return [];
  return neisRows(payload, "schoolInfo").map(schoolRow).filter((row) => row.name && row.schoolCode);
}

export async function searchNeisSchool(name: string): Promise<Record<string, unknown>> {
  if (!usableKey("NEIS_API_KEY")) return knowledgeFallback("나이스");
  const school = name.trim();
  if (school.length < 2) return { ok: false, error: "학교 이름이 필요합니다.", rows: [] };
  try {
    const rows = await findSchools(school);
    return { ok: true, rows: rows.slice(0, 5) };
  } catch {
    return { ok: false, error: "학교 정보를 가져오지 못했습니다.", rows: [] };
  }
}

export async function getNeisMeal(name: string, date?: string): Promise<Record<string, unknown>> {
  if (!usableKey("NEIS_API_KEY")) return knowledgeFallback("나이스");
  const school = name.trim();
  if (!school) return { ok: false, error: "학교 이름이 필요합니다.", rows: [] };
  try {
    const schools = await findSchools(school);
    if (schools.length !== 1) {
      return { ok: schools.length > 0, ambiguous: schools.length > 1, rows: schools, note: schools.length > 1 ? "같은 이름 학교가 여러 곳이다. 급식을 단정하지 말고 학교를 고르라고 안내하라." : "학교를 찾지 못했다." };
    }
    const day = (date || "").replace(/\D/g, "").slice(0, 8) || ymd();
    const payload = await neis("mealServiceDietInfo", {
      ATPT_OFCDC_SC_CODE: schools[0].officeCode,
      SD_SCHUL_CODE: schools[0].schoolCode,
      MLSV_YMD: day,
      pSize: "5",
    });
    const message = payload ? neisMessage(payload) : "조회 실패";
    const rows = payload
      ? neisRows(payload, "mealServiceDietInfo").map((row) => ({
          date: textOf(row.MLSV_YMD),
          meal: textOf(row.MMEAL_SC_NM),
          menu: textOf(row.DDISH_NM),
          kcal: textOf(row.CAL_INFO),
        }))
      : [];
    return { ok: !message, school: schools[0].name, rows, error: rows.length ? undefined : message || "급식 정보가 없습니다." };
  } catch {
    return { ok: false, error: "급식을 가져오지 못했습니다.", rows: [] };
  }
}

export async function getNeisSchedule(name: string): Promise<Record<string, unknown>> {
  if (!usableKey("NEIS_API_KEY")) return knowledgeFallback("나이스");
  const school = name.trim();
  if (!school) return { ok: false, error: "학교 이름이 필요합니다.", rows: [] };
  try {
    const schools = await findSchools(school);
    if (schools.length !== 1) {
      return { ok: schools.length > 0, ambiguous: schools.length > 1, rows: schools, note: schools.length > 1 ? "같은 이름 학교가 여러 곳이다. 일정을 단정하지 말고 학교를 고르라고 안내하라." : "학교를 찾지 못했다." };
    }
    const from = ymd();
    const to = ymd(addDays(seoulDay(), 21));
    const payload = await neis("SchoolSchedule", {
      ATPT_OFCDC_SC_CODE: schools[0].officeCode,
      SD_SCHUL_CODE: schools[0].schoolCode,
      AA_FROM_YMD: from,
      AA_TO_YMD: to,
      pSize: "100",
    });
    const rows = payload
      ? neisRows(payload, "SchoolSchedule").map((row) => ({
          date: textOf(row.AA_YMD),
          name: textOf(row.EVENT_NM),
          content: textOf(row.EVENT_CNTNT),
        }))
      : [];
    const today = seoulDay();
    const soon = rows.filter((row) => {
      if (!/시험|고사|학력평가|모의고사/.test(`${row.name} ${row.content}`)) return false;
      const digits = row.date.replace(/\D/g, "");
      if (digits.length !== 8) return false;
      const iso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
      const delta = Math.round((Date.parse(`${iso}T00:00:00+09:00`) - Date.parse(`${today}T00:00:00+09:00`)) / 86400000);
      return delta >= 0 && delta <= 14;
    });
    return {
      ok: true,
      school: schools[0].name,
      rows: rows.slice(0, 12),
      examsSoon: soon.slice(0, 4),
      photoSolveNudge: soon.length ? PHOTO_SOLVE_NUDGE : "",
    };
  } catch {
    return { ok: false, error: "학사일정을 가져오지 못했습니다.", rows: [] };
  }
}

function collectRecords(node: unknown, out: Record<string, unknown>[] = [], depth = 0): Record<string, unknown>[] {
  if (depth > 8 || out.length > 40) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectRecords(item, out, depth + 1);
    return out;
  }
  if (!isRecord(node)) return out;
  const scalars = Object.values(node).filter((value) => typeof value === "string" || typeof value === "number");
  if (scalars.length >= 2) out.push(node);
  for (const value of Object.values(node)) {
    if (value && typeof value === "object") collectRecords(value, out, depth + 1);
  }
  return out;
}

function pick(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = textOf(row[key]);
    if (value) return value.slice(0, 240);
  }
  return "";
}

export async function searchCareer(query: string, kind: string): Promise<Record<string, unknown>> {
  const key = usableKey("CAREER_API_KEY");
  if (!key) return knowledgeFallback("커리어넷");
  const word = query.trim();
  if (word.length < 1) return { ok: false, error: "검색어가 필요합니다.", rows: [] };
  const jobs = kind !== "major";
  const majors = kind !== "job";
  try {
    const calls: Array<Promise<Row[]>> = [];
    if (jobs) calls.push(career("JOB", "job_dic_list", { searchJobNm: word }));
    if (majors) calls.push(career("MAJOR", "univ_list", { searchTitle: word }));
    const rows = (await Promise.all(calls)).flat().slice(0, 6);
    return { ok: rows.length > 0, rows, error: rows.length ? undefined : "해당 직업·학과를 찾지 못했습니다." };
  } catch {
    return { ok: false, error: "커리어넷 조회에 실패했습니다.", rows: [] };
  }
}

async function career(svcCode: string, gubun: string, extra: Record<string, string>): Promise<Row[]> {
  const key = usableKey("CAREER_API_KEY");
  const url = new URL("https://www.career.go.kr/cnet/openapi/getOpenApi");
  url.searchParams.set("apiKey", key);
  url.searchParams.set("svcType", "api");
  url.searchParams.set("svcCode", svcCode);
  url.searchParams.set("contentType", "json");
  url.searchParams.set("gubun", gubun);
  url.searchParams.set("thisPage", "1");
  url.searchParams.set("perPage", "5");
  for (const [name, value] of Object.entries(extra)) url.searchParams.set(name, value);
  const payload = await readJson(url);
  return collectRecords(payload)
    .map((row) => ({
      name: pick(row, ["job", "jobNm", "job_nm", "mClass", "facilName", "schDptNm", "major", "knowDptNm"]),
      summary: pick(row, ["jobSum", "summary", "schDptIntro", "department", "aptdIntro"]),
      school: pick(row, ["schNm", "schoolName", "univNm"]),
    }))
    .filter((row) => row.name);
}

export async function searchScholarship(input: { keyword: string; sido: string; sigungu: string }): Promise<Record<string, unknown>> {
  if (!dataGoKrServiceKey()) return knowledgeFallback("공공데이터포털");
  const keyword = input.keyword.trim() || "장학금";
  const localName = input.sigungu || input.sido;
  try {
    const fetched = localName
      ? await Promise.all([
          fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 20, returnType: "JSON", "cond[소관기관명::LIKE]": localName }),
          fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 20, returnType: "JSON", "cond[서비스명::LIKE]": keyword }),
          fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 20, returnType: "JSON", "cond[서비스명::LIKE]": localName }),
        ])
      : [await fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 15, returnType: "JSON", "cond[서비스명::LIKE]": keyword })];
    if (fetched.some((item) => item.status === "NO_KEY")) return knowledgeFallback("공공데이터포털");
    const failed = fetched.find((item) => item.status === "ERROR");
    if (failed && fetched.every((item) => item.status !== "OK")) return { ok: false, error: failed.message || "지원 서비스를 가져오지 못했습니다.", rows: [] };
    const stem = keyword.slice(0, 2);
    const pool = fetched.flatMap((item) => item.items).filter((item) => {
      const blob = JSON.stringify(item);
      if (!localName) return true;
      return blob.includes(localName) && blob.includes(stem);
    });
    const seen = new Set<string>();
    const rows = pool.map((item) => ({
      name: textOf(item["서비스명"] ?? item.svcNm),
      summary: textOf(item["서비스목적요약"] ?? item["지원내용"]),
      who: textOf(item["지원대상"]),
      org: textOf(item["소관기관명"]),
    })).filter((row) => {
      if (!row.name || seen.has(row.name)) return false;
      seen.add(row.name);
      return true;
    }).slice(0, 6);
    return {
      ok: rows.length > 0,
      local: Boolean(localName),
      rows,
      error: rows.length ? undefined : localName ? "해당 지자체 지원 서비스를 찾지 못했습니다." : "지원 서비스를 찾지 못했습니다.",
    };
  } catch {
    return { ok: false, error: "지원 서비스 조회에 실패했습니다.", rows: [] };
  }
}

function libraryFailure(payload: unknown): Record<string, unknown> | null {
  if (!isRecord(payload) || !isRecord(payload.response)) return null;
  const message = textOf(payload.response.error);
  if (!message) return null;
  if (/활성화|인증|auth|key/i.test(message)) {
    return {
      ...knowledgeFallback("도서관 정보나루"),
      note: "도서관 정보나루 키를 쓸 수 없다. 기본 지식으로 답하되, 확인되지 않은 도서관 이름과 소장 여부는 만들지 마라.",
    };
  }
  return { ok: false, error: message, rows: [] };
}

async function libraryGet(path: string, params: Record<string, string>): Promise<unknown | null> {
  const key = usableKey("LIBRARY_API_KEY");
  if (!key) return null;
  const url = new URL(`https://data4library.kr/api/${path}`);
  url.searchParams.set("authKey", key);
  url.searchParams.set("format", "json");
  for (const [name, value] of Object.entries(params)) if (value) url.searchParams.set(name, value);
  return readJson(url);
}

export async function searchLibraries(input: { region: string; sigungu: string }): Promise<Record<string, unknown>> {
  if (!usableKey("LIBRARY_API_KEY")) return knowledgeFallback("도서관 정보나루");
  const code = regionCode(input.region);
  if (!code) return { ok: false, error: "도서관 지역이 필요합니다.", rows: [] };
  try {
    const payload = await libraryGet("libSrch", { region: code, pageNo: "1", pageSize: "30" });
    const inactive = libraryFailure(payload);
    if (inactive) return inactive;
    const stem = input.sigungu.replace(/(시|군|구)$/g, "");
    const rows = collectRecords(payload)
      .map((row) => ({
        name: pick(row, ["libName", "lbrryNm"]),
        address: pick(row, ["address", "adres"]),
        phone: pick(row, ["tel", "telNo", "phone"]),
        code: pick(row, ["libCode"]),
      }))
      .filter((row) => row.name && (!stem || `${row.address}${row.name}`.includes(stem)))
      .slice(0, 5);
    return { ok: rows.length > 0, rows, error: rows.length ? undefined : "해당 지역 도서관을 찾지 못했습니다." };
  } catch {
    return { ok: false, error: "도서관 조회에 실패했습니다.", rows: [] };
  }
}

export async function searchLibraryHoldings(input: { title: string; region: string }): Promise<Record<string, unknown>> {
  if (!usableKey("LIBRARY_API_KEY")) return knowledgeFallback("도서관 정보나루");
  const title = input.title.trim();
  if (title.length < 2) return { ok: false, error: "도서명이 필요합니다.", rows: [] };
  try {
    const found = await libraryGet("srchBooks", { keyword: title, pageNo: "1", pageSize: "3" });
    const inactive = libraryFailure(found);
    if (inactive) return inactive;
    const books = collectRecords(found)
      .map((row) => ({
        title: pick(row, ["bookname", "bookName"]),
        authors: pick(row, ["authors", "author"]),
        isbn: pick(row, ["isbn13", "isbn"]),
        publisher: pick(row, ["publisher", "publication"]),
      }))
      .filter((row) => row.title && row.isbn);
    const book = books[0];
    if (!book) return { ok: false, error: "해당 도서를 찾지 못했습니다.", rows: [] };
    const held = await libraryGet("libSrchByBook", { isbn: book.isbn, region: regionCode(input.region), pageNo: "1", pageSize: "5" });
    const heldFailure = libraryFailure(held);
    if (heldFailure) return heldFailure;
    const libraries = collectRecords(held)
      .map((row) => ({
        name: pick(row, ["libName", "lbrryNm"]),
        address: pick(row, ["address", "adres"]),
        hasBook: "있음",
      }))
      .filter((row) => row.name)
      .slice(0, 5);
    return {
      ok: true,
      book,
      rows: libraries,
      note: libraries.length ? "아래 도서관 소장 결과만 말한다." : "도서는 찾았지만 소장 도서관은 응답에 없다. 도서관 이름을 만들지 마라.",
    };
  } catch {
    return { ok: false, error: "도서 소장 조회에 실패했습니다.", rows: [] };
  }
}
