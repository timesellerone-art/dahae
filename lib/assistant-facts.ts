import { fetchDataGoKr, PUBLIC_ENDPOINTS } from "@/lib/data-go-kr";
import { runAdviceTool, type ToolContext } from "@/lib/advice-tools";

export const ASAN = { lat: 36.7898, lng: 127.0042, sido: "충청남도", sigungu: "아산시" };

type FactRow = Record<string, string>;

export type FactPack = {
  source: string;
  status: string;
  rows: FactRow[];
};

export type AssistantFacts = {
  area: string;
  intent: string[];
  packs: FactPack[];
};

const PHOTO_BOILER = /이 사진이 무엇인지 핵심만 바로 설명해주고, 상품이면 최저가와 구매 정보를 알려줘/g;

function focus(text: string): string {
  return text.replace(PHOTO_BOILER, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

function intents(text: string): string[] {
  const found: string[] = [];
  const add = (name: string, pattern: RegExp) => {
    if (pattern.test(text)) found.push(name);
  };
  add("drug", /약|알약|영양제|건강기능|복용|처방|각인/);
  add("clinic", /약국|응급실|병원|의원|비급여/);
  add("gov", /보조금|지원금|민원|발급기|사업자|고지서|세금/);
  add("food", /영양성분|칼로리|농수산|시세|생필품|리콜|식품/);
  add("meal", /급식|학사|수행평가|학교/);
  add("career", /진로|학과|직업|연봉/);
  add("library", /도서관|책|수험서/);
  add("pet", /동물병원|동물약국|강아지|고양이|반려|분실|예방접종|놀이시설/);
  add("traffic", /주유|기름값|주차장|버스|날씨|미세먼지|관광|여행/);
  add("place", /카페|식당|맛집|디저트|카공|브런치/);
  add("shop", /최저가|추천|모델|노트북|화장품|샴푸|생활용품|구매|얼마/);
  return found.slice(0, 3);
}

function clipRows(value: unknown): FactRow[] {
  if (!value || typeof value !== "object") return [];
  const record = value as { rows?: unknown; places?: unknown };
  const list = Array.isArray(record.rows) ? record.rows : Array.isArray(record.places) ? record.places : [];
  return list.slice(0, 3).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row: FactRow = {};
    for (const [key, cell] of Object.entries(item as Record<string, unknown>)) {
      if (typeof cell === "string" || typeof cell === "number") row[key] = String(cell).replace(/<[^>]+>/g, "").slice(0, 80);
    }
    return Object.keys(row).length ? [row] : [];
  });
}

async function toolPack(source: string, name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<FactPack> {
  try {
    const result = await runAdviceTool(name, args, ctx);
    const status = result.ok === false ? "EMPTY" : "OK";
    return { source, status, rows: clipRows(result) };
  } catch {
    return { source, status: "ERROR", rows: [] };
  }
}

async function naverShop(query: string): Promise<FactPack> {
  const id = process.env.NAVER_CLIENT_ID?.trim() ?? "";
  const secret = process.env.NAVER_CLIENT_SECRET?.trim() ?? "";
  if (!id || !secret || !query) return { source: "naver-shop", status: "NO_KEY", rows: [] };
  try {
    const url = `https://openapi.naver.com/v1/search/shop.json?display=3&sort=asc&query=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: { "X-Naver-Client-Id": id, "X-Naver-Client-Secret": secret },
      signal: AbortSignal.timeout(6000),
    });
    const data = (await response.json()) as { items?: { title?: string; lprice?: string; brand?: string; maker?: string; mallName?: string }[] };
    const rows = (data.items ?? []).slice(0, 3).map((item) => ({
      name: (item.title ?? "").replace(/<[^>]+>/g, ""),
      price: item.lprice ?? "",
      brand: item.brand || item.maker || "",
      mall: item.mallName ?? "",
    }));
    return { source: "naver-shop", status: rows.length ? "OK" : "EMPTY", rows };
  } catch {
    return { source: "naver-shop", status: "ERROR", rows: [] };
  }
}

async function kakaoPlaces(query: string, ctx: ToolContext): Promise<FactPack> {
  const key = process.env.KAKAO_REST_API_KEY?.trim() ?? "";
  if (!key || !query) return { source: "kakao-local", status: "NO_KEY", rows: [] };
  try {
    const params = new URLSearchParams({ query, size: "3", sort: ctx.lng != null ? "distance" : "accuracy" });
    if (ctx.lng != null && ctx.lat != null) {
      params.set("x", String(ctx.lng));
      params.set("y", String(ctx.lat));
      params.set("radius", "5000");
    }
    const response = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${params.toString()}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: AbortSignal.timeout(6000),
    });
    const data = (await response.json()) as {
      documents?: { place_name?: string; road_address_name?: string; phone?: string; distance?: string }[];
    };
    const rows = (data.documents ?? []).slice(0, 3).map((item) => ({
      name: item.place_name ?? "",
      address: item.road_address_name ?? "",
      phone: item.phone ?? "",
      distance: item.distance ?? "",
    }));
    return { source: "kakao-local", status: rows.length ? "OK" : "EMPTY", rows };
  } catch {
    return { source: "kakao-local", status: "ERROR", rows: [] };
  }
}

async function opinet(ctx: ToolContext): Promise<FactPack> {
  const code = process.env.OPINET_API_KEY?.trim() ?? "";
  if (!code || ctx.lng == null || ctx.lat == null) return { source: "opinet", status: "NO_KEY", rows: [] };
  try {
    const params = new URLSearchParams({
      code,
      x: String(ctx.lng),
      y: String(ctx.lat),
      radius: "3000",
      sort: "1",
      prodcd: "B027",
      out: "json",
    });
    const response = await fetch(`https://www.opinet.co.kr/api/aroundAll.do?${params.toString()}`, { signal: AbortSignal.timeout(6000) });
    const data = (await response.json()) as { RESULT?: { OIL?: { OS_NM?: string; PRICE?: string | number; NEW_ADR?: string; DISTANCE?: string | number }[] } };
    const rows = (data.RESULT?.OIL ?? []).slice(0, 3).map((item) => ({
      name: item.OS_NM ?? "",
      price: String(item.PRICE ?? ""),
      address: item.NEW_ADR ?? "",
      distance: String(item.DISTANCE ?? ""),
    }));
    return { source: "opinet", status: rows.length ? "OK" : "EMPTY", rows };
  } catch {
    return { source: "opinet", status: "ERROR", rows: [] };
  }
}

async function benefit(keyword: string): Promise<FactPack> {
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, {
    page: 1,
    perPage: 3,
    returnType: "JSON",
    "cond[서비스명::LIKE]": keyword || "생활",
  });
  return {
    source: "gov24-benefit",
    status: fetched.status,
    rows: fetched.items.slice(0, 3).map((item) => ({
      name: String(item.서비스명 ?? item.svcNm ?? ""),
      target: String(item.지원대상 ?? item.대상 ?? "").slice(0, 80),
      agency: String(item.소관기관명 ?? "").slice(0, 40),
    })),
  };
}

export async function gatherAssistantFacts(input: {
  text?: string;
  lat?: number;
  lng?: number;
  sido?: string;
  sigungu?: string;
}): Promise<AssistantFacts> {
  const text = focus(input.text ?? "");
  const picked = intents(text);
  const ctx: ToolContext = {
    lat: input.lat ?? ASAN.lat,
    lng: input.lng ?? ASAN.lng,
    sido: input.sido || ASAN.sido,
    sigungu: input.sigungu || ASAN.sigungu,
  };
  const query = text || "생활";
  const jobs: Promise<FactPack>[] = [];
  if (picked.includes("drug")) {
    jobs.push(toolPack("mfds-drug", "get_drug_info", { itemName: query }, ctx));
    jobs.push(toolPack("pharmacy-open", "search_pharmacy", {}, ctx));
  }
  if (picked.includes("clinic")) jobs.push(toolPack("pharmacy-open", "search_pharmacy", {}, ctx), toolPack("emergency", "search_emergency_room", {}, ctx));
  if (picked.includes("gov")) jobs.push(benefit(query), toolPack("kiosk", "search_kiosk", {}, ctx));
  if (picked.includes("food")) jobs.push(toolPack("nutrition", "get_food_nutrition", { food: query }, ctx), toolPack("agro-price", "get_agro_price", { item: query }, ctx));
  if (picked.includes("meal")) jobs.push(toolPack("neis", "neis_schedule", { name: query }, ctx));
  if (picked.includes("career")) jobs.push(toolPack("career", "career_search", { query, kind: "job" }, ctx));
  if (picked.includes("library")) jobs.push(toolPack("library", "library_holdings", { title: query }, ctx));
  if (picked.includes("pet")) jobs.push(kakaoPlaces("동물병원", ctx));
  if (picked.includes("traffic")) jobs.push(opinet(ctx), toolPack("weather", "get_weather_air", {}, ctx));
  if (picked.includes("place")) jobs.push(kakaoPlaces(query, ctx));
  if (picked.includes("shop") || picked.includes("food") || picked.includes("drug") || picked.includes("library")) jobs.push(naverShop(query));
  const packs = (await Promise.all(jobs.slice(0, 4))).filter((pack) => pack.rows.length > 0 || pack.status === "NO_KEY");
  return {
    area: `${ctx.sido} ${ctx.sigungu}`.trim(),
    intent: picked,
    packs: packs.slice(0, 3),
  };
}

export function formatFactNote(facts: AssistantFacts | null): string {
  if (!facts || facts.packs.length === 0) return "";
  return [
    `서버 조회 위치: ${facts.area}. 아래 JSON은 공공데이터·네이버 쇼핑·카카오 로컬·오피넷에서 방금 받은 값이다.`,
    "이 값에 없는 가격, 전화번호, 영업시간, 리콜 여부, 주소는 만들지 마라. 조회가 비었으면 그 항목은 확인되지 않았다고 적고, 있는 상호·모델·금액만 써라.",
    JSON.stringify(facts),
  ].join("\n");
}
