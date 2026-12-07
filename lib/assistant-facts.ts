import { fetchDataGoKr, PUBLIC_ENDPOINTS } from "@/lib/data-go-kr";
import { spokenArea } from "@/lib/geo";
import { runAdviceTool, type ToolContext } from "@/lib/advice-tools";

export const LOCATION_GUIDE =
  "현재 위치 확인을 위해 브라우저 위치 권한을 허용해 주시거나, 찾으시는 동네 이름(예: OO동 근처 약국)을 말씀해 주세요";

type FactRow = Record<string, string>;

export type FactPack = {
  source: string;
  status: string;
  rows: FactRow[];
};

export type AssistantFacts = {
  area: string;
  dong: string;
  intent: string[];
  packs: FactPack[];
  locationNeeded: boolean;
  guide: string;
};

const PHOTO_BOILER = /이 사진이 무엇인지 핵심만 바로 설명해주고, 상품이면 최저가와 구매 정보를 알려줘/g;

function focus(text: string): string {
  return text.replace(PHOTO_BOILER, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

function finitePair(lat: number | null | undefined, lng: number | null | undefined): { lat: number; lng: number } | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function namedPlace(text: string): string {
  const area = spokenArea(text);
  if (area?.sigungu || area?.sido) return [area.sido, area.sigungu].filter(Boolean).join(" ");
  const spot = text.match(/([가-힣A-Za-z0-9]{2,16}(?:역|동|읍|면|리))/);
  if (spot) return spot[1];
  const near = text.match(/([가-힣]{2,12})\s*(?:근처|주변|쪽)/);
  if (near && !/^(여기|우리|근처|주변)$/.test(near[1])) return near[1];
  return "";
}

function asksNearby(text: string): boolean {
  if (!text) return false;
  if (/병원비|진료비|영수증|약관|고지서|계약/.test(text) && !/근처|주변|가까운/.test(text)) return false;
  const place = /약국|응급실|병원|의원|한의원|카페|식당|맛집|주유소|주차장|동물병원|도서관|무인민원|대피소/;
  const ask = /근처|주변|가까운|여기|어디|찾아|추천|영업|문\s*연|갈\s*만|있어|오늘|지금/;
  if (/날씨|미세먼지/.test(text)) return true;
  return place.test(text) && ask.test(text);
}

function placeWord(text: string): string {
  const found = text.match(/동물병원|무인민원발급기|응급실|약국|주유소|주차장|도서관|카페|식당|맛집|병원|의원/);
  return found?.[0] ?? "장소";
}

async function kakaoRegion(lat: number, lng: number): Promise<{ sido: string; sigungu: string; dong: string } | null> {
  const key = process.env.KAKAO_REST_API_KEY?.trim() ?? "";
  if (!key) return null;
  try {
    const response = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${lng}&y=${lat}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: AbortSignal.timeout(6000),
    });
    const data = (await response.json()) as {
      documents?: { region_type?: string; region_1depth_name?: string; region_2depth_name?: string; region_3depth_name?: string }[];
    };
    const doc = data.documents?.find((item) => item.region_type === "H") ?? data.documents?.[0];
    if (!doc?.region_1depth_name && !doc?.region_2depth_name) return null;
    return {
      sido: doc.region_1depth_name ?? "",
      sigungu: doc.region_2depth_name ?? "",
      dong: doc.region_3depth_name ?? "",
    };
  } catch {
    return null;
  }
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
  lat?: number | null;
  lng?: number | null;
  sido?: string;
  sigungu?: string;
}): Promise<AssistantFacts> {
  const raw = input.text ?? "";
  const text = focus(raw);
  const picked = intents(text);
  const point = finitePair(input.lat, input.lng);
  const named = namedPlace(raw);
  const region = point ? await kakaoRegion(point.lat, point.lng) : null;
  const ctx: ToolContext = {
    lat: point?.lat,
    lng: point?.lng,
    sido: region?.sido || input.sido || "",
    sigungu: region?.sigungu || input.sigungu || "",
  };
  const dong = region?.dong || "";
  const empty: AssistantFacts = {
    area: [ctx.sido, ctx.sigungu, dong].filter(Boolean).join(" "),
    dong,
    intent: picked,
    packs: [],
    locationNeeded: false,
    guide: "",
  };
  if (!point && !named && asksNearby(text)) {
    return { ...empty, locationNeeded: true, guide: LOCATION_GUIDE };
  }
  const query = text;
  const around = dong || named;
  const jobs: Promise<FactPack>[] = [];
  if (query && picked.includes("drug")) jobs.push(toolPack("mfds-drug", "get_drug_info", { itemName: query }, ctx));
  if (point && (picked.includes("drug") || picked.includes("clinic"))) {
    jobs.push(toolPack("pharmacy-open", "search_pharmacy", {}, ctx), toolPack("emergency", "search_emergency_room", {}, ctx));
  } else if (named && (picked.includes("drug") || picked.includes("clinic"))) {
    jobs.push(kakaoPlaces(`${named} ${placeWord(text)}`, ctx));
  }
  if (picked.includes("gov")) {
    if (query) jobs.push(benefit(query));
    if (point || named || ctx.sigungu) jobs.push(toolPack("kiosk", "search_kiosk", { sigungu: ctx.sigungu }, ctx));
  }
  if (query && picked.includes("food")) {
    jobs.push(toolPack("nutrition", "get_food_nutrition", { food: query }, ctx), toolPack("agro-price", "get_agro_price", { item: query }, ctx));
  }
  if (query && picked.includes("meal")) jobs.push(toolPack("neis", "neis_schedule", { name: query }, ctx));
  if (query && picked.includes("career")) jobs.push(toolPack("career", "career_search", { query, kind: "job" }, ctx));
  if (query && picked.includes("library")) jobs.push(toolPack("library", "library_holdings", { title: query }, ctx));
  if (picked.includes("pet") && (point || named)) jobs.push(kakaoPlaces(named ? `${named} 동물병원` : "동물병원", ctx));
  if (picked.includes("traffic")) {
    if (point && /주유/.test(text)) jobs.push(opinet(ctx));
    else if (named && /주유/.test(text)) jobs.push(kakaoPlaces(`${named} 주유소`, ctx));
    if (point) jobs.push(toolPack("weather", "get_weather_air", {}, ctx));
  }
  if (picked.includes("place") && (point || named)) jobs.push(kakaoPlaces(around ? `${around} ${placeWord(text)}` : placeWord(text), ctx));
  const howtoBuy = /레시피|요리|베이킹|홈트|웨이트|덤벨|필터|메이크업|네일|캠핑|낚시|인테리어|공구|청소/.test(text) && !/응급|화상|심폐|맨몸|스트레칭|와이파이|운지/.test(text);
  if (query && (picked.includes("shop") || picked.includes("food") || picked.includes("drug") || picked.includes("library") || howtoBuy)) jobs.push(naverShop(query));
  const packs = (await Promise.all(jobs.slice(0, 4))).filter((pack) => pack.rows.length > 0 || pack.status === "NO_KEY");
  return { ...empty, packs: packs.slice(0, 3) };
}

const PLACE_SCOPE = /시|군|구|동|읍|면|로|길/;

export function bindPlaceAction(name: string, facts: AssistantFacts | null): { label: string; query: string } {
  const raw = name.replace(/\s+/g, " ").trim();
  if (!raw) return { label: "", query: "" };
  const hit = facts?.packs
    .flatMap((pack) => pack.rows)
    .find((row) => {
      const rowName = (row.name || "").trim();
      return Boolean(rowName) && (raw === rowName || raw.includes(rowName) || rowName.includes(raw));
    });
  const label = (hit?.name || raw).replace(/\s+/g, " ").trim();
  const road = (hit?.address || "").replace(/\s+/g, " ").trim();
  if (road && PLACE_SCOPE.test(road)) return { label, query: road.includes(label) ? road : `${road} ${label}` };
  const region = [facts?.area, facts?.dong && !facts.area.includes(facts.dong) ? facts.dong : ""]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (region && PLACE_SCOPE.test(region) && !label.includes(region)) return { label, query: `${region} ${label}` };
  if (raw !== label && PLACE_SCOPE.test(raw) && raw.includes(label)) return { label, query: raw };
  return { label: "", query: "" };
}

export function formatFactNote(facts: AssistantFacts | null): string {
  if (!facts) return "";
  if (facts.locationNeeded) {
    return `위치 좌표와 질문 속 지역명이 없다. 동네를 추측하지 말고 reply에 이 문장만 써라: ${facts.guide}`;
  }
  if (facts.packs.length === 0) return "";
  const where = facts.area || "좌표만 확인됨";
  return [
    `서버 조회 위치: ${where}. 아래 JSON은 카카오 역지오코딩·공공데이터·네이버 쇼핑·카카오 로컬·오피넷에서 방금 받은 값이다.`,
    "이 값에 없는 가격, 전화번호, 영업시간, 리콜 여부, 주소, 동네는 만들지 마라. 조회가 비었으면 그 항목은 확인되지 않았다고 적고, 있는 상호·모델·금액만 써라.",
    JSON.stringify(facts),
  ].join("\n");
}
