import { fetchDataGoKr, PUBLIC_ENDPOINTS } from "@/lib/data-go-kr";
import { reverseGeocode, spokenArea } from "@/lib/geo";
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
  lockButtons: boolean;
  placeMiss: boolean;
  placeFailed: boolean;
  askedDistrict: string;
  deviceDistrict: string;
};

export const NO_STORE = "조회된 매장 정보가 없습니다";

const STORE_SOURCES = new Set(["kakao-local", "opinet", "pharmacy-open", "emergency"]);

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
  const record = value as { rows?: unknown; places?: unknown; forecast?: unknown; air?: unknown; markets?: unknown };
  const list: unknown[] = [];
  if (Array.isArray(record.rows)) list.push(...record.rows);
  if (Array.isArray(record.places)) list.push(...record.places);
  if (Array.isArray(record.forecast)) list.push(...record.forecast);
  if (Array.isArray(record.air)) list.push(...record.air);
  if (Array.isArray(record.markets)) {
    for (const market of record.markets) {
      if (market && typeof market === "object" && Array.isArray((market as { rows?: unknown }).rows)) list.push(...((market as { rows: unknown[] }).rows));
    }
  }
  return list.slice(0, 6).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row: FactRow = {};
    for (const [key, cell] of Object.entries(item as Record<string, unknown>)) {
      if (typeof cell === "string" || typeof cell === "number") row[key] = String(cell).replace(/<[^>]+>/g, "").slice(0, 80);
    }
    if (row.address && !row.district) row.district = districtFrom(row.address);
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

function districtFrom(address: string): string {
  const tokens = address.match(/[가-힣]{2,12}(?:시|군|구)/g) ?? [];
  const gu = tokens.filter((token) => token.endsWith("구") && !token.includes("특별"));
  const city = tokens.filter((token) => /(시|군)$/.test(token) && !/특별|광역|자치/.test(token));
  return gu.at(-1) || city.at(-1) || "";
}

function kakaoRow(item: { place_name?: string; road_address_name?: string; address_name?: string; phone?: string; distance?: string }): FactRow {
  const address = item.road_address_name || item.address_name || "";
  return {
    name: item.place_name ?? "",
    address,
    district: districtFrom(address),
    phone: item.phone ?? "",
    distance: item.distance ?? "",
  };
}

async function kakaoPlaces(query: string, ctx: ToolContext, biasToDevice: boolean): Promise<FactPack> {
  const key = process.env.KAKAO_REST_API_KEY?.trim() ?? "";
  if (!key || !query) return { source: "kakao-local", status: "NO_KEY", rows: [] };
  try {
    const params = new URLSearchParams({ query, size: "3", sort: biasToDevice && ctx.lng != null ? "distance" : "accuracy" });
    if (biasToDevice && ctx.lng != null && ctx.lat != null) {
      params.set("x", String(ctx.lng));
      params.set("y", String(ctx.lat));
      params.set("radius", "5000");
    }
    const response = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${params.toString()}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return { source: "kakao-local", status: "ERROR", rows: [] };
    const data = (await response.json()) as {
      documents?: { place_name?: string; road_address_name?: string; address_name?: string; phone?: string; distance?: string }[];
    };
    const rows = (data.documents ?? []).slice(0, 3).map(kakaoRow);
    return { source: "kakao-local", status: rows.length ? "OK" : "EMPTY", rows };
  } catch {
    return { source: "kakao-local", status: "ERROR", rows: [] };
  }
}

async function kakaoCategory(code: string, ctx: ToolContext): Promise<FactPack> {
  const key = process.env.KAKAO_REST_API_KEY?.trim() ?? "";
  if (!key || ctx.lng == null || ctx.lat == null) return { source: "kakao-local", status: "NO_KEY", rows: [] };
  try {
    const params = new URLSearchParams({
      category_group_code: code,
      x: String(ctx.lng),
      y: String(ctx.lat),
      radius: "5000",
      sort: "distance",
      size: "3",
    });
    const response = await fetch(`https://dapi.kakao.com/v2/local/search/category.json?${params.toString()}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return { source: "kakao-local", status: "ERROR", rows: [] };
    const data = (await response.json()) as {
      documents?: { place_name?: string; road_address_name?: string; address_name?: string; phone?: string; distance?: string }[];
    };
    const rows = (data.documents ?? []).slice(0, 3).map(kakaoRow);
    return { source: "kakao-local", status: rows.length ? "OK" : "EMPTY", rows };
  } catch {
    return { source: "kakao-local", status: "ERROR", rows: [] };
  }
}

async function kakaoGas(ctx: ToolContext): Promise<FactPack> {
  return kakaoCategory("OL7", ctx);
}

async function pharmacies(ctx: ToolContext, named: string): Promise<FactPack> {
  if (named) return kakaoPlaces(`${named} 약국`, ctx, false);
  const live = ctx.lat != null ? await toolPack("pharmacy-open", "search_pharmacy", {}, ctx) : { source: "pharmacy-open", status: "EMPTY", rows: [] };
  if (live.rows.length) return { ...live, source: "pharmacy-open" };
  const nearby = await kakaoCategory("PM9", ctx);
  return nearby.rows.length ? nearby : live;
}

const OPINET_SIDO: Record<string, string> = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  광주광역시: "광주",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원도: "강원",
  강원특별자치도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전라북도: "전북",
  전북특별자치도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  제주특별자치도: "제주",
};

function opinetLabel(name: string): string {
  const compact = name.replace(/\s/g, "");
  return OPINET_SIDO[compact] || compact.replace(/특별자치도|특별자치시|특별시|광역시|도$/g, "");
}

function parseOpinet(text: string): { RESULT?: { OIL?: Record<string, unknown>[]; AREA?: Record<string, unknown>[] } } | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as { RESULT?: { OIL?: Record<string, unknown>[]; AREA?: Record<string, unknown>[] } };
  } catch {
    return null;
  }
}

async function opinetAreas(code: string, area?: string): Promise<{ code: string; name: string }[]> {
  const params = new URLSearchParams({ code, out: "json" });
  if (area) params.set("area", area);
  const response = await fetch(`https://www.opinet.co.kr/api/areaCode.do?${params.toString()}`, { signal: AbortSignal.timeout(4000) });
  const data = parseOpinet(await response.text());
  const list = data?.RESULT?.OIL ?? data?.RESULT?.AREA ?? [];
  return list.flatMap((item) => {
    const id = String(item.AREA_CD ?? item.AREA_CODE ?? "");
    const name = String(item.AREA_NM ?? item.AREA_NAME ?? "");
    return id && name ? [{ code: id, name }] : [];
  });
}

function matchArea(areas: { code: string; name: string }[], label: string): string {
  const stem = opinetLabel(label).replace(/\s/g, "");
  if (stem.length < 2) return "";
  const ranked = areas
    .map((area) => {
      const name = opinetLabel(area.name).replace(/\s/g, "");
      const score = name === stem ? 100 + name.length : stem.includes(name) ? name.length : name.includes(stem) ? stem.length : 0;
      return { code: area.code, score };
    })
    .sort((left, right) => right.score - left.score);
  return ranked[0]?.score ? ranked[0].code : "";
}

async function opinetLow(code: string, areaCode: string, district: string): Promise<FactPack> {
  const params = new URLSearchParams({ code, out: "json", prodcd: "B027", area: areaCode, cnt: "3" });
  const response = await fetch(`https://www.opinet.co.kr/api/lowTop10.do?${params.toString()}`, { signal: AbortSignal.timeout(4000) });
  const data = parseOpinet(await response.text());
  const rows = (data?.RESULT?.OIL ?? []).slice(0, 3).map((item) => {
    const address = String(item.NEW_ADR ?? item.VAN_ADR ?? item.ADDR ?? "");
    const found = districtFrom(address) || district;
    return {
      name: String(item.OS_NM ?? ""),
      price: String(item.PRICE ?? ""),
      address: address || found,
      district: found,
      distance: String(item.DISTANCE ?? ""),
    };
  });
  return { source: "opinet", status: rows.length ? "OK" : "EMPTY", rows };
}

async function opinetPrices(ctx: ToolContext, hint: string): Promise<FactPack> {
  const code = process.env.OPINET_API_KEY?.trim() ?? "";
  const empty: FactPack = { source: "opinet", status: code ? "EMPTY" : "NO_KEY", rows: [] };
  if (!code) return empty;
  const spoken = hint ? spokenArea(hint) : null;
  const sidoName = spoken?.sido || (!hint ? ctx.sido : "") || "";
  const sigunguName = spoken?.sigungu || (!hint ? ctx.sigungu : "") || "";
  if (!sidoName && !sigunguName) return empty;
  const sidos = await opinetAreas(code);
  const sidoCode = matchArea(sidos, sidoName);
  const towns = sidoCode ? await opinetAreas(code, sidoCode) : [];
  const areaCode = matchArea(towns, sigunguName);
  if (areaCode.length < 4) return empty;
  const district = towns.find((area) => area.code === areaCode)?.name || sigunguName;
  return opinetLow(code, areaCode, districtFrom(district) || district);
}

async function gasStations(ctx: ToolContext, hint: string): Promise<FactPack> {
  const empty: FactPack = { source: "kakao-local", status: "EMPTY", rows: [] };
  const [priced, nearby] = await Promise.all([
    opinetPrices(ctx, hint).catch(() => ({ source: "opinet", status: "ERROR", rows: [] })),
    hint ? kakaoPlaces(`${hint} 주유소`, ctx, false) : kakaoGas(ctx),
  ]);
  const base = nearby.rows.length ? nearby.rows : priced.rows;
  const rows: FactRow[] = base.slice(0, 3).flatMap((row) => {
    const right = (row.name || "").replace(/\s/g, "");
    const twin = priced.rows.find((item) => {
      const left = (item.name || "").replace(/\s/g, "");
      return Boolean(left && right) && (left.includes(right) || right.includes(left));
    });
    const next: FactRow = {
      ...row,
      price: twin?.price || row.price || "",
      district: row.district || twin?.district || districtFrom(row.address || ""),
    };
    return next.name ? [next] : [];
  });
  if (!rows.length) {
    if (nearby.status === "ERROR" && !priced.rows.length) return { source: "kakao-local", status: "ERROR", rows: [] };
    return nearby.rows.length ? nearby : priced.rows.length ? priced : empty;
  }
  return { source: nearby.rows.length ? "kakao-local" : "opinet", status: "OK", rows };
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

function marked(text: string, label: string): string {
  const hit = text.match(new RegExp(`${label}\\s+([^\\s,]{2,40})`));
  return hit?.[1]?.trim() ?? "";
}

function schoolName(text: string): string {
  return text.match(/([가-힣A-Za-z0-9]{2,30}(?:초등학교|중학교|고등학교|대학교))/)?.[1] ?? "";
}

export async function gatherAssistantFacts(input: {
  text?: string;
  extra?: string;
  lat?: number | null;
  lng?: number | null;
  sido?: string;
  sigungu?: string;
  lockButtons?: boolean;
}): Promise<AssistantFacts> {
  const raw = input.text ?? "";
  const text = focus(raw);
  const blended = `${text} ${input.extra ?? ""}`.replace(/\s+/g, " ").trim();
  const picked = intents(blended);
  const point = finitePair(input.lat, input.lng);
  const named = namedPlace(raw);
  const spoken = spokenArea(raw);
  const region = point ? await kakaoRegion(point.lat, point.lng) : null;
  const backup = point && !region ? await reverseGeocode(point.lat, point.lng).catch(() => null) : null;
  const deviceSido = region?.sido || backup?.sido || input.sido || "";
  const deviceSigungu = region?.sigungu || backup?.sigungu || input.sigungu || "";
  const askedDistrict = spoken?.sigungu || raw.match(/([가-힣0-9]{2,16}역)/)?.[1] || "";
  const deviceDistrict = districtFrom(`${deviceSido} ${deviceSigungu}`) || deviceSigungu;
  const ctx: ToolContext = {
    lat: spoken ? undefined : point?.lat,
    lng: spoken ? undefined : point?.lng,
    sido: spoken?.sido || deviceSido,
    sigungu: spoken?.sigungu || deviceSigungu,
  };
  const dong = spoken ? "" : region?.dong || "";
  const empty: AssistantFacts = {
    area: [ctx.sido, ctx.sigungu, dong].filter(Boolean).join(" "),
    dong,
    intent: picked,
    packs: [],
    locationNeeded: false,
    guide: "",
    lockButtons: Boolean(input.lockButtons),
    placeMiss: false,
    placeFailed: false,
    askedDistrict,
    deviceDistrict,
  };
  if (!point && !named && asksNearby(text)) {
    return { ...empty, locationNeeded: true, guide: LOCATION_GUIDE };
  }
  const drug = marked(blended, "약품명");
  const foodName = marked(blended, "식품명");
  const book = marked(blended, "도서관소장");
  const biz = blended.match(/사업자번호\s*(\d{10})/)?.[1] ?? "";
  const school = schoolName(blended);
  const priceItem = blended.match(/([가-힣]{1,10})\s*(?:시세|도매가|소매가)/)?.[1] ?? "";
  const jobs: Promise<FactPack>[] = [];
  const here: ToolContext = spoken ? ctx : { ...ctx, lat: point?.lat, lng: point?.lng };
  if (/주유/.test(text) && (named || here.sigungu || here.lat != null)) jobs.push(gasStations(here, named));
  if (/약국/.test(text) && (named || here.lat != null)) jobs.push(pharmacies(here, named));
  if (/응급실|병원|의원/.test(text) && (named || here.lat != null)) {
    if (named) jobs.push(kakaoPlaces(`${named} ${placeWord(text)}`, here, false));
    else {
      jobs.push(toolPack("emergency", "search_emergency_room", {}, here));
      jobs.push(kakaoPlaces(placeWord(text), here, true));
    }
  }
  if ((picked.includes("place") || /주차장|도서관/.test(text)) && (point || named)) {
    const word = /도서관/.test(text) ? "도서관" : /주차/.test(text) ? "주차장" : placeWord(text);
    jobs.push(kakaoPlaces(named ? `${named} ${word}` : word, here, !named));
  }
  if (picked.includes("pet") && (point || named)) jobs.push(kakaoPlaces(named ? `${named} 동물병원` : "동물병원", here, !named));
  if (/날씨|미세먼지/.test(text) && (here.lat != null || here.sido || here.sigungu)) jobs.push(toolPack("weather", "get_weather_air", {}, here));
  if (school && /급식/.test(blended)) jobs.push(toolPack("neis-meal", "neis_meal", { name: school }, ctx));
  if (school && /학사|일정|수행평가/.test(blended)) jobs.push(toolPack("neis", "neis_schedule", { name: school }, ctx));
  if (priceItem) jobs.push(toolPack("agro-price", "get_agro_price", { item: priceItem }, ctx));
  if (foodName) jobs.push(toolPack("nutrition", "get_food_nutrition", { food: foodName }, ctx));
  if (drug) jobs.push(toolPack("mfds-drug", "get_drug_info", { itemName: drug }, ctx));
  if (biz) jobs.push(toolPack("nts-business", "verify_business", { businessNumber: biz }, ctx));
  if (book) jobs.push(toolPack("library", "library_holdings", { title: book }, ctx));
  if (picked.includes("gov")) {
    jobs.push(benefit(blended.slice(0, 40)));
    if (/민원|발급|고지|공문|서류/.test(blended) || point || named || ctx.sigungu) jobs.push(toolPack("kiosk", "search_kiosk", { sigungu: ctx.sigungu }, ctx));
  }
  if (picked.includes("career")) jobs.push(toolPack("career", "career_search", { query: text || blended, kind: "job" }, ctx));
  const howtoBuy = /레시피|요리|베이킹|홈트|웨이트|덤벨|필터|메이크업|네일|캠핑|낚시|인테리어|공구|청소|수리/.test(text) && !/응급|화상|심폐|맨몸|와이파이|운지/.test(text);
  if ((picked.includes("shop") || howtoBuy) && text) jobs.push(naverShop(text));
  const ran = await Promise.all(jobs.slice(0, 8));
  const stores = ran.filter((pack) => STORE_SOURCES.has(pack.source));
  const placeMiss = stores.length > 0 && stores.every((pack) => pack.status === "EMPTY");
  const placeFailed = stores.length > 0 && !stores.some((pack) => pack.rows.length > 0) && !placeMiss;
  const packs = ran.filter((pack) => pack.rows.length > 0 || pack.status === "NO_KEY").slice(0, 4);
  return { ...empty, packs, placeMiss, placeFailed };
}

export function bindPlaceAction(name: string, facts: AssistantFacts | null): { label: string; query: string } {
  const raw = name.replace(/\s+/g, " ").trim();
  const rows = (facts?.packs ?? [])
    .filter((pack) => STORE_SOURCES.has(pack.source))
    .flatMap((pack) => pack.rows)
    .flatMap((row) => {
      const next: FactRow = { ...row, district: row.district || districtFrom(row.address || "") };
      return next.name && next.district ? [next] : [];
    });
  const hit = raw
    ? rows.find((row) => raw === row.name || raw.includes(row.name) || row.name.includes(raw))
    : undefined;
  const row = hit || rows[0];
  if (row?.district && row.name) {
    return { label: row.name.replace(/\s+/g, " ").trim(), query: `${row.district} ${row.name}`.replace(/\s+/g, " ").trim() };
  }
  const district = facts?.askedDistrict || facts?.deviceDistrict || "";
  const label = raw.replace(/\s+/g, " ").trim();
  if (!district || !label) return { label: "", query: "" };
  return { label, query: `${district} ${label}`.replace(/\s+/g, " ").trim() };
}

export function formatFactNote(facts: AssistantFacts | null): string {
  if (!facts) return "";
  if (facts.locationNeeded) {
    return `위치 좌표와 질문 속 지역명이 없다. 동네를 추측하지 말고 reply에 이 문장만 써라: ${facts.guide}`;
  }
  if (facts.packs.length === 0 && !facts.placeMiss && !facts.placeFailed && !facts.askedDistrict && !facts.deviceDistrict) return "";
  const where = facts.askedDistrict ? `질문 지역 ${facts.askedDistrict}` : facts.deviceDistrict ? `기기 위치 ${facts.deviceDistrict}` : facts.area || "좌표만 확인됨";
  const placeLine = facts.placeMiss
    ? `장소 조회 결과가 비었다. reply는 이 문장만 써라: ${NO_STORE}`
    : facts.placeFailed
      ? `장소 API가 응답하지 않았다. 매장이 없다고 쓰지 마라. 지도 지역은 ${facts.askedDistrict || facts.deviceDistrict}만 쓴다. 다른 지역 GPS를 붙이지 마라. 전화번호와 유가처럼 응답에 없는 숫자는 만들지 마라.`
      : "장소의 지도 검색 지역은 각 매장 row의 district다. 사용자 GPS의 시·도를 다른 지역 매장에 붙이지 마라. 본문에 1순위: 라는 문구를 쓰지 마라.";
  return [
    `서버 조회 위치: ${where}. 아래 JSON은 방금 받은 값이다.`,
    placeLine,
    "이 값에 없는 가격, 전화번호, 영업시간, 주소는 만들지 마라.",
    JSON.stringify(facts),
  ].join("\n");
}
