import { fetchDataGoKr, PUBLIC_ENDPOINTS, type PublicFetchResult } from "@/lib/data-go-kr";
import { cleanFactValue } from "@/lib/public-sanitize";
import { seoulDay } from "@/lib/seoul-time";
import type { Intent, PublicItem, SolveAction, SolveResult } from "@/lib/types";

export type PublicKind =
  | "tourism"
  | "apt"
  | "kiosk"
  | "farmPrice"
  | "necessity"
  | "nutrition"
  | "ev"
  | "parking"
  | "bus"
  | "air"
  | "weather"
  | "benefit"
  | "pill"
  | "drug"
  | "business"
  | "nonpay"
  | "indemnity"
  | "auto";

type Coords = { lat: number; lng: number } | null;

const BUS_CITY: Record<string, string> = {
  서울: "11",
  부산: "21",
  대구: "22",
  인천: "23",
  광주: "24",
  대전: "25",
  울산: "26",
  세종: "12",
  경기: "31",
  강원: "32",
  충북: "33",
  충남: "34",
  전북: "35",
  전남: "36",
  경북: "37",
  경남: "38",
  제주: "39",
};

const AIR_SIDO = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주", "세종"];

const KAMIS_SGG: Record<string, string> = {
  서울: "1101",
  부산: "2100",
  대구: "2200",
  인천: "2300",
  광주: "2401",
  대전: "2501",
  울산: "2601",
  세종: "2701",
  수원: "3111",
  성남: "3112",
  의정부: "3113",
  고양: "3138",
  용인: "3145",
  춘천: "3211",
  강릉: "3214",
  청주: "3311",
  천안: "3411",
  전주: "3511",
  순천: "3613",
  포항: "3711",
  안동: "3714",
  창원: "3814",
  김해: "3818",
  제주: "3911",
};

const LAWD: Record<string, string> = {
  종로구: "11110",
  용산구: "11170",
  성동구: "11200",
  광진구: "11215",
  동대문구: "11230",
  중랑구: "11260",
  성북구: "11290",
  강북구: "11305",
  도봉구: "11320",
  노원구: "11350",
  은평구: "11380",
  서대문구: "11410",
  마포구: "11440",
  양천구: "11470",
  강서구: "11500",
  구로구: "11530",
  금천구: "11545",
  영등포구: "11560",
  동작구: "11590",
  관악구: "11620",
  서초구: "11650",
  강남구: "11680",
  송파구: "11710",
  강동구: "11740",
  해운대구: "26350",
  수영구: "26500",
  부산진구: "26230",
  수성구: "27260",
  달서구: "27290",
  분당구: "41135",
  일산동구: "41285",
  일산서구: "41287",
  세종시: "36110",
  세종특별자치시: "36110",
};

const PUBLIC_KIND_RULES: Array<[PublicKind, RegExp]> = [
  ["business", /사업자\s*등록|사업자\s*번호|통신판매|휴업자|폐업자/],
  ["pill", /알약|낱알|이\s*약\s*(뭐|이름)|약\s*모양|각인/],
  ["drug", /약/],
  ["nutrition", /영양성분|칼로리|열량|영양\s*정보/],
  ["air", /미세먼지|초미세|대기오염|대기질/],
  ["weather", /날씨|기상|예보|비\s*와|눈\s*와/],
  ["bus", /버스/],
  ["parking", /주차장|주차할/],
  ["ev", /충전소|전기차/],
  ["kiosk", /무인\s*민원|민원\s*발급기/],
  ["benefit", /보조금|지원금|복지\s*혜택|정부\s*지원|정부\s*혜택/],
  ["nonpay", /비급여|병원비/],
  ["indemnity", /실손|보험료/],
  ["auto", /자동차\s*보험|자동차보험/],
  ["apt", /실거래|아파트\s*매매|아파트\s*시세/],
  ["necessity", /생필품|참가격/],
  ["farmPrice", /도매|소매가|농산물|농수산/],
  ["tourism", /축제|관광|여행지|가볼\s*만/],
];

export function publicKinds(text: string): PublicKind[] {
  const q = text.replace(/\s+/g, " ").trim();
  if (!q) return [];
  return PUBLIC_KIND_RULES.filter(([kind, pattern]) => {
    if (kind === "drug") return pattern.test(q) && /효능|복용|부작용|주의사항|e약/.test(q);
    if (kind === "bus") return pattern.test(q) && /도착|언제|몇\s*분/.test(q);
    return pattern.test(q);
  }).map(([kind]) => kind);
}

export function classifyPublicQuery(text: string): PublicKind | null {
  return publicKinds(text)[0] ?? null;
}

function direct(text: string): boolean {
  return text.replace(/\s/g, "").length <= 80;
}

function textOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (!text || text === "null" || text === "-") return "";
    return text;
  }
  return "";
}

function field(item: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = textOf(item[key]);
    if (value) return value;
  }
  return "";
}

function keyword(text: string, pattern: RegExp): string {
  return text.replace(pattern, " ").replace(/[?.!]/g, " ").replace(/\s+/g, " ").trim();
}

function regionToken(text: string): string {
  const matches = text.match(/[가-힣]{1,12}(?:특별자치시|특별시|광역시|시|군|구|동|읍|면)/g) ?? [];
  return matches.at(-1) ?? "";
}

function cityCode(text: string, table: Record<string, string>, fallback: string): string {
  const keys = Object.keys(table).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (text.includes(key)) return table[key];
  }
  return fallback;
}

function lawdCode(text: string): string {
  const compact = text.replace(/\s/g, "");
  const keys = Object.keys(LAWD).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (compact.includes(key)) return LAWD[key];
  }
  return "";
}

function shiftYmd(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  const nextMonth = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const nextDay = String(utc.getUTCDate()).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${nextMonth}-${nextDay}`;
}

function seoulClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    date: `${read("year")}${read("month")}${read("day")}`,
    hour: Number(read("hour")) % 24,
    minute: Number(read("minute")) || 0,
  };
}

function toGrid(lat: number, lng: number): { nx: number; ny: number } {
  const degrad = Math.PI / 180;
  const re = 6371.00877 / 5;
  const slat1 = 30 * degrad;
  const slat2 = 60 * degrad;
  const olon = 126 * degrad;
  const olat = 38 * degrad;
  let sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5));
  let sf = (Math.pow(Math.tan(Math.PI * 0.25 + slat1 * 0.5), sn) * Math.cos(slat1)) / sn;
  let ro = (re * sf) / Math.pow(Math.tan(Math.PI * 0.25 + olat * 0.5), sn);
  const ra = (re * sf) / Math.pow(Math.tan(Math.PI * 0.25 + lat * degrad * 0.5), sn);
  let theta = lng * degrad - olon;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return {
    nx: Math.floor(ra * Math.sin(theta) + 43 + 0.5),
    ny: Math.floor(ro - ra * Math.cos(theta) + 136 + 0.5),
  };
}

function mapOf(name: string, latText: string, lngText: string): string {
  const lat = Number(latText);
  const lng = Number(lngText);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
    return `https://map.naver.com/p/directions/-/${lng},${lat},${encodeURIComponent(name)},PLACE_POI/-/walk`;
  }
  return `https://map.naver.com/p/search/${encodeURIComponent(name)}`;
}

function won(value: string): string {
  const amount = Number(value.replace(/,/g, "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(amount)) return value;
  return `${Math.round(amount).toLocaleString("ko-KR")}원`;
}

function answered(input: {
  title: string;
  body: string;
  speech: string;
  items?: PublicItem[];
  intent?: Intent;
  mapQuery?: string;
}): SolveResult {
  const actions: SolveAction[] = [];
  if (!input.items?.length && input.mapQuery) {
    actions.push({ type: "MAP_DIRECTION", label: "지도에서 찾기", payload: input.mapQuery });
  }
  return {
    intent: input.intent ?? "GENERAL_HELP",
    summarySpeech: input.speech,
    displayTitle: input.title,
    displayBody: input.body,
    riskLevel: "SAFE",
    actions,
    items: input.items,
    source: "live",
  };
}

class MissingPublicKey extends Error {}

function fromStatus(fetched: PublicFetchResult, title: string, noun: string, mapQuery?: string): SolveResult | null {
  if (fetched.status === "NO_KEY") throw new MissingPublicKey();
  if (fetched.status === "ERROR") {
    return answered({
      title,
      speech: `${noun} 정보를 지금 가져오지 못했어요. 잠시 후 다시 물어봐 주세요.`,
      body: "정보를 불러오지 못했어요. 잠시 후 다시 누르거나, 지도에서 바로 검색해 주세요.",
      mapQuery,
    });
  }
  if (fetched.status === "EMPTY" || fetched.items.length === 0) {
    return answered({
      title,
      speech: `${noun} 자료를 찾지 못했어요.`,
      body: `지금 조건으로는 ${noun} 결과가 없어요. 이름이나 지역을 조금 바꿔 다시 물어봐 주세요.`,
      mapQuery,
    });
  }
  return null;
}

async function fetchFlexible(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  optional: Record<string, string | number | undefined>,
): Promise<PublicFetchResult> {
  const fetched = await fetchDataGoKr(endpoint, { ...params, ...optional });
  const hasOptional = Object.values(optional).some((value) => value != null && value !== "");
  if (fetched.status === "ERROR" && hasOptional) return fetchDataGoKr(endpoint, params);
  return fetched;
}

async function tourism(text: string, coords: Coords): Promise<SolveResult | null> {
  const name = keyword(text, /축제|관광지|관광|여행지|가볼만한|가볼만|근처|주변|알려줘|찾아줘|어디/g);
  const mobile = { MobileOS: "ETC", MobileApp: "dahae", _type: "json", pageNo: 1, numOfRows: 5 };
  const fetched = /축제/.test(text)
    ? await fetchDataGoKr(PUBLIC_ENDPOINTS.tourismFestival, { ...mobile, eventStartDate: seoulDay().replace(/-/g, ""), arrange: "D" })
    : coords && name.length < 2
      ? await fetchDataGoKr(PUBLIC_ENDPOINTS.tourismLocation, {
          ...mobile,
          mapX: coords.lng,
          mapY: coords.lat,
          radius: 3000,
          arrange: "E",
        })
      : await fetchDataGoKr(PUBLIC_ENDPOINTS.tourismKeyword, { ...mobile, keyword: name || "관광지", arrange: "Q" });
  const fallback = fromStatus(fetched, "관광 정보", "관광", name || "관광지");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).flatMap((item) => {
    const title = cleanFactValue(field(item, ["title", "addr1"]));
    if (!title) return [];
    return [{
      name: title,
      badge: field(item, ["contenttypeid"]),
      detail: field(item, ["dist"]) ? `${field(item, ["dist"])}m` : "",
      address: field(item, ["addr1", "addr2"]),
      phone: field(item, ["tel"]),
      mapUrl: mapOf(title, field(item, ["mapy"]), field(item, ["mapx"])),
      detailUrl: field(item, ["contentid"])
        ? `https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid=${field(item, ["contentid"])}`
        : undefined,
    }];
  });
  const first = items[0];
  return answered({
    title: /축제/.test(text) ? "축제 정보" : "관광 정보",
    speech: `${first?.name ?? "관광지"} 정보를 찾았어요.`,
    body: "한국관광공사 국문 관광정보에서 가져온 결과예요.",
    items,
  });
}

async function apt(text: string): Promise<SolveResult | null> {
  const code = lawdCode(text);
  if (!code) {
    return answered({
      title: "아파트 실거래가",
      speech: "아파트 실거래가를 보려면 구 이름이 필요해요.",
      body: "예를 들어 강남구, 해운대구처럼 구 이름을 같이 말해 주세요.",
    });
  }
  const month = shiftYmd(seoulDay(), -32).replace(/-/g, "").slice(0, 6);
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.aptTrade, { LAWD_CD: code, DEAL_YMD: month, pageNo: 1, numOfRows: 10 });
  const fallback = fromStatus(fetched, "아파트 실거래가", "실거래");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).flatMap((item) => {
    const name = cleanFactValue(field(item, ["aptNm"]));
    if (!name) return [];
    const area = field(item, ["excluUseAr"]);
    const amount = field(item, ["dealAmount"]);
    const when = `${field(item, ["dealYear"])}.${field(item, ["dealMonth"])}.${field(item, ["dealDay"])}`.replace(/\.+/g, ".").replace(/^\.|\.$/g, "");
    return [{
      name,
      badge: when,
      detail: [amount ? `${amount.trim()}만원` : "", area ? `${area}㎡` : "", field(item, ["floor"]) ? `${field(item, ["floor"])}층` : ""]
        .filter(Boolean)
        .join(" · "),
      address: [field(item, ["umdNm"]), field(item, ["jibun"]), field(item, ["roadNm"])].filter(Boolean).join(" "),
    }];
  });
  return answered({
    title: "아파트 실거래가",
    speech: `${items[0]?.name ?? "아파트"} 거래 자료를 찾았어요.`,
    body: `${month.slice(0, 4)}년 ${Number(month.slice(4))}월 국토교통부 아파트 매매 실거래가예요.`,
    items,
    intent: "PRICE_CHECK",
  });
}

async function kiosk(text: string): Promise<SolveResult | null> {
  const token = regionToken(text);
  const endpoint = /제증명|등본|초본|증명서/.test(text) ? PUBLIC_ENDPOINTS.kioskCert : PUBLIC_ENDPOINTS.kioskInstall;
  const fetched = await fetchFlexible(
    endpoint,
    { pageNo: 1, numOfRows: 10, returnType: "json" },
    token ? { "cond[SGG_NM::LIKE]": token } : {},
  );
  const fallback = fromStatus(fetched, "무인민원발급기", "무인민원발급기", token || "무인민원발급기");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).flatMap((item) => {
    const name = cleanFactValue(field(item, ["INSTL_PLC_NM", "INST_NM", "KIOSK_NM", "fcltyNm", "instlPlace"]));
    if (!name) return [];
    return [{
      name,
      badge: field(item, ["USE_YN", "useYn"]),
      detail: [field(item, ["WKDAY_OPER_BGNG_HR", "weekdayOpen"]), field(item, ["WKDAY_OPER_END_HR", "weekdayClose"])]
        .filter(Boolean)
        .join("–"),
      address: field(item, ["RDNMADR", "ROAD_NM_ADDR", "rdnmadr", "LOTNO_ADDR", "addr", "SGG_NM"]),
      phone: field(item, ["TELNO", "phoneNumber", "tel"]),
      mapUrl: mapOf(name, field(item, ["LAT", "lat", "latitude"]), field(item, ["LOT", "lng", "longitude"])),
    }];
  });
  return answered({
    title: "무인민원발급기",
    speech: `${items[0]?.name ?? "발급기"} 위치를 찾았어요.`,
    body: "행정안전부 무인민원발급기 설치정보예요. 가기 전에 운영시간을 한 번 더 확인해 주세요.",
    items,
    mapQuery: "무인민원발급기",
  });
}

function priceItem(item: Record<string, unknown>, fallbackName: string): PublicItem {
  const name = field(item, ["item_nm", "itemNm", "goodName", "prdlstNm", "품목명"]) || fallbackName;
  const price = field(item, ["exam_avg_prc", "avg_prc", "goodPrice", "prc", "조사일평균가격", "todayPrice"]);
  return {
    name,
    badge: field(item, ["se_nm", "grd_nm", "gradeName"]),
    detail: [price ? won(price) : "", field(item, ["unit", "unit_nm"]), field(item, ["vrty_nm", "kindName"])].filter(Boolean).join(" · "),
    address: field(item, ["sgg_nm", "market_nm", "entpName", "entpAddr"]),
  };
}

async function farmPrice(text: string): Promise<SolveResult | null> {
  const retail = /소매/.test(text);
  const se = retail ? "01" : "02";
  const name = keyword(text, /도매가|도매|소매가|소매|농산물|농수산|가격|시세|알려줘|얼마/g);
  const recent = await fetchDataGoKr(PUBLIC_ENDPOINTS.recentPrice, {
    pageNo: 1,
    numOfRows: 20,
    returnType: "JSON",
    "cond[se_cd::EQ]": se,
  });
  const sgg = cityCode(text, KAMIS_SGG, "");
  const end = shiftYmd(seoulDay(), -1);
  const start = shiftYmd(seoulDay(), -7);
  const region = await fetchDataGoKr(PUBLIC_ENDPOINTS.regionPrice, {
    pageNo: 1,
    numOfRows: 10,
    returnType: "JSON",
    "cond[se_cd::EQ]": se,
    "cond[sgg_cd::EQ]": sgg || "1101",
    "cond[exmn_ymd::GTE]": start,
    "cond[exmn_ymd::LTE]": end,
  });
  const pool = [...(recent.status === "OK" ? recent.items : []), ...(region.status === "OK" ? region.items : [])];
  if (recent.status === "NO_KEY" && region.status === "NO_KEY") return null;
  if (pool.length === 0) {
    return fromStatus(recent.status === "ERROR" ? recent : region, "농산물 가격", "가격") ?? answered({
      title: "농산물 가격",
      speech: "가격 자료를 찾지 못했어요.",
      body: "지금 조건으로는 도매·소매 가격이 안 보여요.",
      intent: "PRICE_CHECK",
    });
  }
  const matched = name ? pool.filter((item) => JSON.stringify(item).includes(name)) : pool;
  const chosen = (matched.length ? matched : pool).slice(0, 5).map((item) => priceItem(item, "농산물"));
  return answered({
    title: retail ? "소매 가격" : "도매 가격",
    speech: `${chosen[0]?.name ?? "농산물"} 가격을 찾았어요.`,
    body: "한국농수산식품유통공사 최근일자·지역별 도소매가격이에요.",
    items: chosen,
    intent: "PRICE_CHECK",
  });
}

function lastFriday(): string {
  const today = seoulDay();
  const weekday = new Date(`${today}T12:00:00+09:00`).getDay();
  const sinceFriday = (weekday + 2) % 7;
  return shiftYmd(today, -sinceFriday).replace(/-/g, "");
}

async function necessity(text: string): Promise<SolveResult | null> {
  const name = keyword(text, /생필품|참가격|가격|얼마|알려줘/g);
  const products = await fetchDataGoKr(PUBLIC_ENDPOINTS.necessityProduct, { pageNo: 1, numOfRows: 30 });
  const fallback = fromStatus(products, "생필품 가격", "생필품");
  if (fallback && products.status !== "OK") return fallback;
  const matched = name
    ? products.items.filter((item) => field(item, ["goodName", "goodId"]).includes(name) || JSON.stringify(item).includes(name))
    : products.items;
  const chosen = (matched.length ? matched : products.items).slice(0, 5);
  if (chosen.length === 0) {
    return answered({
      title: "생필품 가격",
      speech: "생필품 자료를 찾지 못했어요.",
      body: "상품 이름을 조금 바꿔 다시 물어봐 주세요.",
      intent: "PRICE_CHECK",
    });
  }
  const firstId = field(chosen[0], ["goodId"]);
  const priced = firstId
    ? await fetchDataGoKr(PUBLIC_ENDPOINTS.necessityPrice, { goodId: firstId, goodInspectDay: lastFriday(), pageNo: 1, numOfRows: 5 })
    : null;
  const priceRows = priced?.status === "OK" ? priced.items : [];
  const items = chosen.map((item, index) => {
    const base = priceItem(item, "생필품");
    const price = index === 0 && priceRows[0] ? priceItem(priceRows[0], base.name) : null;
    return price ? { ...base, detail: price.detail || base.detail, address: price.address || base.address, badge: "조사일 가격" } : base;
  });
  return answered({
    title: "생필품 가격",
    speech: `${items[0]?.name ?? "생필품"} 가격 정보를 찾았어요.`,
    body: "한국소비자원 생필품 가격 정보예요. 조사일 기준이라 오늘 매장 가격과 다를 수 있어요.",
    items,
    intent: "PRICE_CHECK",
  });
}

async function nutrition(text: string): Promise<SolveResult | null> {
  const name = keyword(text, /영양성분|영양정보|칼로리|열량|알려줘|얼마/g);
  if (name.length < 1) {
    return answered({
      title: "영양성분",
      speech: "어떤 음식의 영양성분인지 이름을 같이 말해 주세요.",
      body: "예를 들어 김치 칼로리처럼 음식 이름을 넣어 주세요.",
    });
  }
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.nutrition, { pageNo: 1, numOfRows: 5, type: "json", FOOD_NM_KR: name });
  const fallback = fromStatus(fetched, "영양성분", "영양성분");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => {
    const bits = Object.entries(item)
      .filter(([key, value]) => /ENER|KCAL|PROT|FAT|CARB|NUTR|AMT_NUM/i.test(key) && textOf(value))
      .slice(0, 4)
      .map(([key, value]) => `${key} ${textOf(value)}`);
    return {
      name: field(item, ["FOOD_NM_KR", "foodNm", "DESC_KOR"]) || name,
      detail: bits.join(" · "),
      address: field(item, ["MAKER_NM", "FOOD_CAT1_NM"]),
    };
  });
  return answered({
    title: "영양성분",
    speech: `${items[0]?.name ?? name} 영양 정보를 찾았어요.`,
    body: "식품의약품안전처 식품영양성분 자료예요.",
    items,
  });
}

async function ev(text: string, coords: Coords): Promise<SolveResult | null> {
  const zcode = cityCode(text, BUS_CITY, "");
  if (!coords && !zcode) {
    return answered({
      title: "전기차 충전소",
      speech: "현재 위치를 확인하지 못했어요.",
      body: "현재 위치 확인을 위해 브라우저 위치 권한을 허용해 주시거나, 찾으시는 동네 이름(예: OO동 근처 약국)을 말씀해 주세요",
    });
  }
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.evCharger, {
    pageNo: 1,
    numOfRows: 30,
    dataType: "JSON",
    zcode: zcode || undefined,
  });
  const fallback = fromStatus(fetched, "전기차 충전소", "충전소", "전기차 충전소");
  if (fallback) return fallback;
  const fastOnly = /급속/.test(text);
  const rows = fetched.items.filter((item) => {
    if (!fastOnly) return true;
    const kind = field(item, ["chgerType", "chargerType", "kind"]);
    return kind === "02" || /급속/.test(JSON.stringify(item));
  });
  const items = (rows.length ? rows : fetched.items)
    .map((item) => {
      const name = cleanFactValue(field(item, ["statNm", "csNm", "name"]));
      if (!name) return null;
      const lat = field(item, ["lat", "latitude"]);
      const lng = field(item, ["lng", "lon", "longitude"]);
      const distance = coords && lat && lng ? distanceMeters(coords.lat, coords.lng, Number(lat), Number(lng)) : Number.POSITIVE_INFINITY;
      return {
        distance,
        card: {
          name,
          badge: fastOnly ? "급속" : field(item, ["useTime"]),
          detail: field(item, ["useTime", "busiNm"]),
          address: field(item, ["addr", "address"]),
          phone: field(item, ["busiCall", "tel"]),
          mapUrl: mapOf(name, lat, lng),
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5)
    .map((entry) => entry.card);
  return answered({
    title: "전기차 충전소",
    speech: `${items[0]?.name ?? "충전소"} 정보를 찾았어요.`,
    body: "한국환경공단 공공급속 충전기 정보예요.",
    items,
    mapQuery: "전기차 충전소",
  });
}

function distanceMeters(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  if (!Number.isFinite(toLat) || !Number.isFinite(toLng)) return Number.POSITIVE_INFINITY;
  const earth = 6371000;
  const dLat = ((toLat - fromLat) * Math.PI) / 180;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const left = Math.sin(dLat / 2) ** 2;
  const right = Math.cos((fromLat * Math.PI) / 180) * Math.cos((toLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(left + right)));
}

async function parking(text: string, coords: Coords): Promise<SolveResult | null> {
  const token = regionToken(text);
  const fetched = await fetchFlexible(
    PUBLIC_ENDPOINTS.parking,
    { pageNo: 1, numOfRows: 50, type: "json" },
    token ? { "cond[rdnmadr::LIKE]": token } : {},
  );
  const fallback = fromStatus(fetched, "주차장", "주차장", token || "공영주차장");
  if (fallback) return fallback;
  const items = fetched.items
    .map((item) => {
      const name = cleanFactValue(field(item, ["prkplceNm"]));
      if (!name) return null;
      const lat = field(item, ["latitude", "lat"]);
      const lng = field(item, ["longitude", "lng"]);
      const distance = coords ? distanceMeters(coords.lat, coords.lng, Number(lat), Number(lng)) : Number.POSITIVE_INFINITY;
      return {
        distance,
        card: {
          name,
          badge: field(item, ["prkplceSe", "parkingchrgeInfo"]),
          detail: [field(item, ["prkcmprt"]) ? `${field(item, ["prkcmprt"])}면` : "", field(item, ["parkingchrgeInfo"])]
            .filter(Boolean)
            .join(" · "),
          address: field(item, ["rdnmadr", "lnmadr"]),
          phone: field(item, ["phoneNumber"]),
          mapUrl: mapOf(name, lat, lng),
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5)
    .map((entry) => entry.card);
  return answered({
    title: "주차장",
    speech: `${items[0]?.name ?? "주차장"} 정보를 찾았어요.`,
    body: "전국주차장정보표준데이터에서 가져온 결과예요.",
    items,
    mapQuery: token || "공영주차장",
  });
}

async function bus(text: string): Promise<SolveResult | null> {
  const city = cityCode(text, BUS_CITY, "");
  if (!city) {
    return answered({
      title: "버스 도착",
      speech: "도시 이름을 함께 말해 주세요.",
      body: "예: 부산 해운대역 버스 언제 와.",
    });
  }
  const station = keyword(text, /버스|도착|언제|몇분|정류장|알려줘|어디/g);
  if (station.length < 2) {
    return answered({
      title: "버스 도착",
      speech: "어느 정류장인지 이름을 같이 말해 주세요.",
      body: "예를 들어 서울 강남역 버스 언제 와처럼 정류장 이름을 넣어 주세요.",
    });
  }
  const stations = await fetchDataGoKr(PUBLIC_ENDPOINTS.busStation, {
    cityCode: city,
    nodeNm: station,
    pageNo: 1,
    numOfRows: 5,
    _type: "json",
  });
  const stationFallback = fromStatus(stations, "버스 도착", "정류장");
  if (stationFallback) return stationFallback;
  const nodeId = field(stations.items[0], ["nodeid", "nodeId"]);
  if (!nodeId) {
    return answered({ title: "버스 도착", speech: "정류장을 찾지 못했어요.", body: "정류장 이름을 조금 더 정확히 말해 주세요." });
  }
  const arrivals = await fetchDataGoKr(PUBLIC_ENDPOINTS.busArrival, {
    cityCode: city,
    nodeId,
    pageNo: 1,
    numOfRows: 10,
    _type: "json",
  });
  const arrivalFallback = fromStatus(arrivals, "버스 도착", "도착 정보");
  if (arrivalFallback) return arrivalFallback;
  const stopName = field(stations.items[0], ["nodenm", "nodeNm"]) || station;
  const items = arrivals.items.slice(0, 5).map((item) => {
    const seconds = Number(field(item, ["arrtime", "arrTime"]));
    const minutes = Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 60)) : null;
    const left = field(item, ["arrprevstationcnt"]);
    return {
      name: `${field(item, ["routeno", "routeNo"]) || "버스"}번`,
      badge: minutes ? `${minutes}분` : "도착정보",
      detail: [left ? `${left}정류장 전` : "", field(item, ["vehicletp"])].filter(Boolean).join(" · "),
      address: stopName,
    };
  });
  return answered({
    title: `${stopName} 버스`,
    speech: `${stopName}에 오는 버스 ${items.length}대를 찾았어요.`,
    body: "국토교통부 버스도착정보예요. 교통 상황에 따라 달라질 수 있어요.",
    items,
  });
}

async function air(text: string): Promise<SolveResult | null> {
  const sido = AIR_SIDO.find((name) => text.includes(name));
  if (!sido) {
    return answered({
      title: "대기질",
      speech: "현재 위치를 확인하지 못했어요.",
      body: "현재 위치 확인을 위해 브라우저 위치 권한을 허용해 주시거나, 찾으시는 동네 이름(예: OO동 근처 약국)을 말씀해 주세요",
    });
  }
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.air, {
    sidoName: sido,
    pageNo: 1,
    numOfRows: 10,
    returnType: "json",
    ver: "1.0",
  });
  const fallback = fromStatus(fetched, "대기질", "미세먼지");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => ({
    name: field(item, ["stationName"]) || sido,
    badge: field(item, ["pm10Grade1h", "pm10Grade"]),
    detail: [field(item, ["pm10Value"]) ? `미세먼지 ${field(item, ["pm10Value"])}` : "", field(item, ["pm25Value"]) ? `초미세 ${field(item, ["pm25Value"])}` : ""].filter(Boolean).join(" · "),
    address: field(item, ["sidoName"]) || sido,
  }));
  const first = items[0];
  return answered({
    title: `${sido} 대기질`,
    speech: `${first?.name ?? sido} 미세먼지 정보를 가져왔어요.`,
    body: "에어코리아 시도별 실시간 측정값이에요.",
    items,
  });
}

async function weather(text: string, coords: Coords): Promise<SolveResult | null> {
  const clock = seoulClock();
  let hour = clock.hour;
  let dayShift = 0;
  if (clock.minute < 10) hour -= 1;
  if (hour < 2) {
    hour = 23;
    dayShift = -1;
  }
  const slots = [2, 5, 8, 11, 14, 17, 20, 23];
  const slot = [...slots].reverse().find((value) => value <= hour) ?? 23;
  const baseDate = shiftYmd(seoulDay(), dayShift).replace(/-/g, "");
  if (!coords) {
    return answered({
      title: "날씨",
      speech: "현재 위치를 확인하지 못했어요.",
      body: "현재 위치 확인을 위해 브라우저 위치 권한을 허용해 주시거나, 찾으시는 동네 이름(예: OO동 근처 약국)을 말씀해 주세요",
    });
  }
  const grid = toGrid(coords.lat, coords.lng);
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.weather, {
    pageNo: 1,
    numOfRows: 250,
    dataType: "JSON",
    base_date: baseDate,
    base_time: `${String(slot).padStart(2, "0")}00`,
    nx: grid.nx,
    ny: grid.ny,
  });
  const fallback = fromStatus(fetched, "날씨", "날씨");
  if (fallback) return fallback;
  const nowKey = `${clock.date}${String(clock.hour).padStart(2, "0")}`;
  const grouped = new Map<string, Record<string, string>>();
  for (const item of fetched.items) {
    const key = `${field(item, ["fcstDate"])}${field(item, ["fcstTime"])}`;
    const category = field(item, ["category"]);
    const value = field(item, ["fcstValue"]);
    if (!key || !category) continue;
    const bucket = grouped.get(key) ?? {};
    bucket[category] = value;
    grouped.set(key, bucket);
  }
  const upcoming = [...grouped.entries()]
    .filter(([key]) => key >= nowKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 4);
  const sky: Record<string, string> = { "1": "맑음", "3": "구름 많음", "4": "흐림" };
  const pty: Record<string, string> = { "0": "", "1": "비", "2": "비 또는 눈", "3": "눈", "4": "소나기" };
  const items = upcoming.map(([key, bucket]) => {
    const hourLabel = `${key.slice(4, 6)}.${key.slice(6, 8)} ${key.slice(8, 10)}시`;
    const rain = pty[bucket.PTY ?? ""] ?? "";
    return {
      name: hourLabel,
      badge: rain || sky[bucket.SKY ?? ""] || "예보",
      detail: [bucket.TMP ? `${bucket.TMP}°` : "", bucket.POP ? `강수확률 ${bucket.POP}%` : ""].filter(Boolean).join(" · "),
    };
  });
  if (items.length === 0) {
    return answered({ title: "날씨", speech: "예보 시각을 찾지 못했어요.", body: "잠시 후 다시 물어봐 주세요." });
  }
  return answered({
    title: "단기 예보",
    speech: `${items[0]?.badge ?? "날씨"} 예보예요. ${items[0]?.detail ?? ""}`.trim(),
    body: "기상청 단기예보예요.",
    items,
  });
}

async function benefit(text: string): Promise<SolveResult | null> {
  const name = keyword(text, /보조금|지원금|복지혜택|복지|정부지원|정부혜택|알려줘|찾아줘/g);
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, {
    page: 1,
    perPage: 5,
    returnType: "JSON",
    "cond[서비스명::LIKE]": name || "지원",
  });
  const fallback = fromStatus(fetched, "정부 지원", "지원 서비스");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => ({
    name: cleanFactValue(field(item, ["서비스명", "svcNm"])),
    badge: field(item, ["지원유형", "소관기관유형"]),
    detail: field(item, ["서비스목적요약", "서비스목적", "지원내용"]).slice(0, 140),
    address: field(item, ["소관기관명", "접수기관명"]),
    phone: field(item, ["전화문의", "문의처전화번호"]),
    detailUrl: field(item, ["온라인신청사이트URL", "상세조회URL"]) || undefined,
  }));
  return answered({
    title: "정부 지원",
    speech: `${items[0]?.name ?? "지원 서비스"} 정보를 찾았어요.`,
    body: "행정안전부 공공서비스(혜택) 정보예요. 신청 전에 자격과 기한을 꼭 확인해 주세요.",
    items,
  });
}

async function pill(text: string): Promise<SolveResult | null> {
  const name = keyword(text, /알약|낱알|이약|약모양|약이름|각인|뭐야|알려줘|찾아줘/g);
  if (name.length < 1) {
    return answered({
      title: "약 모양",
      speech: "약 이름이나 각인을 같이 말해 주세요.",
      body: "식별 정보만으로 약을 단정하지 말고, 약사나 의사에게 한 번 더 확인해 주세요.",
    });
  }
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.pill, { pageNo: 1, numOfRows: 5, type: "json", item_name: name });
  const fallback = fromStatus(fetched, "약 식별", "약");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => {
    const title = field(item, ["ITEM_NAME", "itemName"]) || name;
    return {
      name: title,
      badge: field(item, ["CHART", "DRUG_SHAPE"]),
      detail: [field(item, ["COLOR_CLASS1"]), field(item, ["PRINT_FRONT"]), field(item, ["PRINT_BACK"])].filter(Boolean).join(" · "),
      address: field(item, ["ENTP_NAME", "entpName"]),
      detailUrl: field(item, ["ITEM_IMAGE", "itemImage"]) || undefined,
    };
  });
  return answered({
    title: "약 식별",
    speech: `${items[0]?.name ?? "약"} 식별 정보를 찾았어요. 복용 전에는 전문가에게 확인해 주세요.`,
    body: "식품의약품안전처 낱알식별 정보예요. 모양만으로 약을 바꾸거나 나눠 먹지 마세요.",
    items,
  });
}

async function drug(text: string): Promise<SolveResult | null> {
  const name = keyword(text, /약|효능|복용법|복용|부작용|주의사항|e약|은요|알려줘/g);
  if (name.length < 1) {
    return answered({
      title: "약 정보",
      speech: "약 이름을 같이 말해 주세요.",
      body: "일반약 개요를 찾으려면 제품 이름이 필요해요.",
    });
  }
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.easyDrug, { pageNo: 1, numOfRows: 5, type: "json", itemName: name });
  const fallback = fromStatus(fetched, "약 정보", "약");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => ({
    name: field(item, ["itemName", "ITEM_NAME"]) || name,
    badge: "일반약",
    detail: field(item, ["efcyQesitm", "useMethodQesitm"]).slice(0, 160),
    address: field(item, ["entpName"]),
    detailUrl: field(item, ["itemImage"]) || undefined,
  }));
  return answered({
    title: "약 정보",
    speech: `${items[0]?.name ?? name} 개요를 찾았어요. 복용 전 주의사항을 확인해 주세요.`,
    body: "식품의약품안전처 e약은요 자료예요. 증상이나 다른 약과의 조합은 약사에게 확인해 주세요.",
    items,
  });
}

async function business(text: string): Promise<SolveResult | null> {
  const number = (text.match(/\d[\d-]{8,12}\d/)?.[0] ?? "").replace(/\D/g, "");
  if (number.length !== 10) {
    return answered({
      title: "사업자 조회",
      speech: "사업자등록번호 10자리가 필요해요.",
      body: "숫자 10자리를 같이 알려 주시면 상태조회를 해 드려요. 통신판매업 번호만으로는 이 조회를 할 수 없어요.",
    });
  }
  const opened = text.match(/20\d{2}\s*[.\-/년]?\s*\d{1,2}\s*[.\-/월]?\s*\d{1,2}/);
  const owner = text.match(/대표(?:자)?\s*([가-힣]{2,20})/)?.[1] ?? "";
  const openedDigits = opened ? opened[0].replace(/\D/g, "") : "";
  const validate = /진위|진짜|맞나|확인/.test(text) && openedDigits.length === 8 && owner;
  const fetched = validate
    ? await fetchDataGoKr(
        PUBLIC_ENDPOINTS.businessValidate,
        { returnType: "JSON" },
        { method: "POST", body: { businesses: [{ b_no: number, start_dt: openedDigits, p_nm: owner }] } },
      )
    : await fetchDataGoKr(PUBLIC_ENDPOINTS.businessStatus, { returnType: "JSON" }, { method: "POST", body: { b_no: [number] } });
  const fallback = fromStatus(fetched, "사업자 조회", "사업자");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => ({
    name: field(item, ["b_no"]) || number,
    badge: field(item, ["b_stt", "valid", "valid_msg"]) || "조회",
    detail: [field(item, ["tax_type"]), field(item, ["end_dt"]) ? `폐업 ${field(item, ["end_dt"])}` : "", field(item, ["valid_msg"])]
      .filter(Boolean)
      .join(" · "),
  }));
  return answered({
    title: validate ? "사업자 진위확인" : "사업자 상태",
    speech: `${items[0]?.badge ?? "조회"} 결과예요.`,
    body: "국세청 사업자등록정보 조회 결과예요. 거래 전에는 증빙을 한 번 더 확인해 주세요.",
    items,
  });
}

const HIRA_SIDO: Record<string, string> = {
  서울: "110000",
  부산: "210000",
  대구: "220000",
  인천: "230000",
  광주: "240000",
  대전: "250000",
  울산: "260000",
  세종: "290000",
  경기: "310000",
  강원: "320000",
  충북: "330000",
  충남: "340000",
  전북: "350000",
  전남: "360000",
  경북: "370000",
  경남: "380000",
  제주: "390000",
};

function yearMonth(offset: number): string {
  const [year, month] = seoulDay().split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${utc.getUTCFullYear()}${String(utc.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function nonpay(text: string): Promise<SolveResult | null> {
  const name = keyword(text, /비급여|병원비|진료비|비교|알려줘|맞춤|정부|지원금|보험료|내/g);
  const sido = cityCode(text, HIRA_SIDO, "");
  const codes = await fetchDataGoKr(
    PUBLIC_ENDPOINTS.nonpayCode,
    { pageNo: 1, numOfRows: 20 },
    { keyName: "ServiceKey" },
  );
  if (codes.status === "NO_KEY") throw new MissingPublicKey();
  const matched = name ? codes.items.filter((item) => JSON.stringify(item).includes(name)) : codes.items;
  const chosen = (matched.length ? matched : codes.items).slice(0, 5);
  const itemCd = field(chosen[0] ?? {}, ["npayCd", "itemCd"]);
  const hospitals = itemCd
    ? await fetchDataGoKr(
        PUBLIC_ENDPOINTS.nonpayHosp,
        { pageNo: 1, numOfRows: 5, itemCd, sidoCd: sido || undefined, searchWrd: name || undefined },
        { keyName: "ServiceKey" },
      )
    : codes;
  const source = hospitals.status === "OK" && hospitals.items.length ? hospitals : codes;
  const fallback = fromStatus(source, "비급여 진료비", "비급여");
  if (fallback) return fallback;
  const items = source.items.slice(0, 5).flatMap((item) => {
    const title = cleanFactValue(field(item, ["yadmNm", "npayKorNm", "npayCdNm"]));
    if (!title) return [];
    const amount = field(item, ["curAmt", "maxPrc", "minPrc"]);
    return [{
      name: title,
      badge: field(item, ["clCdNm", "npayMdivCdNm"]),
      detail: [field(item, ["npayKorNm"]), amount ? won(amount) : "", field(item, ["yadmNpayCdNm"])].filter(Boolean).join(" · "),
      address: [field(item, ["sidoCdNm"]), field(item, ["sgguCdNm"])].filter(Boolean).join(" "),
      detailUrl: field(item, ["urlAddr"]) || undefined,
    }];
  });
  return answered({
    title: "비급여 진료비",
    speech: `${items[0]?.name ?? "비급여"} 자료를 찾았어요. 병원마다 금액이 달라요.`,
    body: "건강보험심사평가원 비급여진료비 자료예요. 병원급 이상만 포함되고, 방문 전 병원에 한 번 더 확인해 주세요.",
    items,
  });
}

async function indemnity(text: string): Promise<SolveResult | null> {
  const age = text.match(/(\d{1,2})\s*세/)?.[1];
  const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.indemnity, {
    pageNo: 1,
    numOfRows: 5,
    resultType: "json",
    age,
  });
  const fallback = fromStatus(fetched, "실손보험", "실손보험");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => ({
    name: cleanFactValue(field(item, ["prdNm", "ptrn"])),
    badge: field(item, ["cmpyNm"]),
    detail: [
      field(item, ["mog"]),
      field(item, ["age"]) ? `${field(item, ["age"])}세` : "",
      field(item, ["mlInsRt"]) ? `남 ${won(field(item, ["mlInsRt"]))}` : "",
      field(item, ["fmlInsRt"]) ? `여 ${won(field(item, ["fmlInsRt"]))}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  return answered({
    title: "실손보험 비교",
    speech: `${items[0]?.name ?? "실손보험"} 기준 보험료를 찾았어요.`,
    body: "금융위원회 실손보험 정보예요. 성별·연령·담보가 같은 기준 보험료라, 실제 가입 보험료와 다를 수 있어요.",
    items,
    intent: "PRICE_CHECK",
  });
}

async function autoInsurance(text: string): Promise<SolveResult | null> {
  const month = yearMonth(-3);
  const endpoint = /피해자/.test(text)
    ? PUBLIC_ENDPOINTS.autoVictim
    : /손해|사고/.test(text)
      ? PUBLIC_ENDPOINTS.autoLoss
      : PUBLIC_ENDPOINTS.autoContract;
  const params =
    endpoint === PUBLIC_ENDPOINTS.autoVictim
      ? { pageNo: 1, numOfRows: 5, resultType: "json", likeAtmbAcdnCnlsYm: month }
      : { pageNo: 1, numOfRows: 5, resultType: "json", likeIsuCmpyOfrYm: month };
  const fetched = await fetchDataGoKr(endpoint, params);
  const fallback = fromStatus(fetched, "자동차보험 통계", "자동차보험");
  if (fallback) return fallback;
  const items = fetched.items.slice(0, 5).map((item) => ({
    name: cleanFactValue(field(item, ["isuItmsNm", "dthInjClsfNm", "mogClsfNm"])),
    badge: field(item, ["sexNm", "kncrNm", "impYn"]),
    detail: [
      field(item, ["aggr"]),
      field(item, ["insuJoinCnt", "elapsInsuFee", "lossAmt", "psnCnt", "injCnt"]),
      field(item, ["atmbPlorNm"]),
    ]
      .filter(Boolean)
      .join(" · "),
    address: month,
  }));
  return answered({
    title: /피해자/.test(text) ? "자동차보험 피해자" : /손해|사고/.test(text) ? "자동차보험 손해" : "자동차보험 계약",
    speech: `${month.slice(0, 4)}년 ${Number(month.slice(4))}월 자동차보험 통계를 찾았어요.`,
    body: "금융위원회 자동차보험 계약·손해·피해자 통계예요. 개인 가입 내역은 포함되지 않아요.",
    items,
  });
}

async function runKind(kind: PublicKind, text: string, coords: Coords): Promise<SolveResult | null> {
  if (kind === "tourism") return tourism(text, coords);
  if (kind === "apt") return apt(text);
  if (kind === "kiosk") return kiosk(text);
  if (kind === "farmPrice") return farmPrice(text);
  if (kind === "necessity") return necessity(text);
  if (kind === "nutrition") return nutrition(text);
  if (kind === "ev") return ev(text, coords);
  if (kind === "parking") return parking(text, coords);
  if (kind === "bus") return bus(text);
  if (kind === "air") return air(text);
  if (kind === "weather") return weather(text, coords);
  if (kind === "benefit") return benefit(text);
  if (kind === "pill") return pill(text);
  if (kind === "drug") return drug(text);
  if (kind === "nonpay") return nonpay(text);
  if (kind === "indemnity") return indemnity(text);
  if (kind === "auto") return autoInsurance(text);
  return business(text);
}

function mergePublic(results: SolveResult[]): SolveResult {
  const items = results.flatMap((result) => result.items ?? []).slice(0, 8);
  return {
    intent: "GENERAL_HELP",
    summarySpeech: results
      .map((result) => result.summarySpeech)
      .filter(Boolean)
      .slice(0, 2)
      .join(" "),
    displayTitle: "생활 정보",
    displayBody: "물어보신 항목을 공공데이터에서 각각 찾아 한곳에 모았어요.",
    riskLevel: "SAFE",
    actions: [],
    items,
    source: "live",
  };
}

export async function lookupPublicData(text: string, coords: Coords): Promise<SolveResult | null> {
  const kinds = publicKinds(text).slice(0, 3);
  if (!kinds.length || !direct(text)) return null;
  try {
    if (kinds.length === 1) return await runKind(kinds[0], text, coords);
    const settled = await Promise.all(
      kinds.map(async (kind) => {
        try {
          return await runKind(kind, text, coords);
        } catch (error) {
          if (error instanceof MissingPublicKey) return null;
          return null;
        }
      }),
    );
    const ready = settled.filter((result): result is SolveResult => result !== null);
    if (!ready.length) return null;
    if (ready.length === 1) return ready[0];
    return mergePublic(ready);
  } catch (error) {
    if (error instanceof MissingPublicKey) return null;
    console.error("public data lookup failed", error instanceof Error ? error.message : error);
    return answered({
      title: "조회가 잠시 멈췄어요",
      speech: "공공데이터를 지금 가져오지 못했어요. 잠시 후 다시 물어봐 주세요.",
      body: "정보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.",
    });
  }
}
