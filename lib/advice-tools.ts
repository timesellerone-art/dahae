import { Type, type FunctionDeclaration } from "@google/genai";
import { dataGoKrServiceKey, encodeServiceKey, fetchDataGoKr, PUBLIC_ENDPOINTS, type PublicFetchResult } from "@/lib/data-go-kr";
import { getNeisMeal, getNeisSchedule, searchCareer, searchLibraries, searchLibraryHoldings, searchNeisSchool, searchScholarship } from "@/lib/public-life";
import { evCode, forwardGeocode, hiraCode, hiraSggu } from "@/lib/geo";
import { findPlaces } from "@/lib/pharmacy";
import { projectFacts } from "@/lib/public-sanitize";
import { seoulDay } from "@/lib/seoul-time";

export type ToolContext = {
  lat?: number;
  lng?: number;
  sido?: string;
  sigungu?: string;
};

const str = { type: Type.STRING };
const num = { type: Type.NUMBER };

function tool(name: string, description: string, properties: Record<string, object>, required: string[] = []): FunctionDeclaration {
  return { name, description, parameters: { type: Type.OBJECT, properties, required } };
}

const placeProps = {
  sido: { ...str, description: "사용자가 말한 시·도. 말하지 않았으면 비운다" },
  sigungu: { ...str, description: "사용자가 말한 시·군·구. 말하지 않았으면 비운다" },
  lat: { ...num, description: "위도. 있으면 지역명보다 우선" },
  lng: { ...num, description: "경도. 있으면 지역명보다 우선" },
};

export const ADVICE_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  tool("search_pharmacy", "지역 또는 좌표 주변의 약국 이름, 주소, 전화, 영업 여부를 조회한다.", placeProps),
  tool("search_emergency_room", "지역 또는 좌표 주변의 응급실과 병상 관련 정보를 조회한다.", placeProps),
  tool("identify_pill", "알약 이름, 각인, 모양으로 의약품을 식별한다.", {
    itemName: { ...str, description: "제품명 또는 각인 글자" },
    shape: { ...str, description: "모양. 모르면 비운다" },
    color: { ...str, description: "색. 모르면 비운다" },
  }, ["itemName"]),
  tool("get_drug_info", "일반의약품의 효능과 복용법을 e약은요에서 조회한다.", {
    itemName: { ...str, description: "약 제품명" },
  }, ["itemName"]),
  tool("get_agro_price", "농수산물 도매·소매 시세와 등락을 조회한다. 한글 품목명을 그대로 넣는다.", {
    item: { ...str, description: "한글 품목명. 예: 사과, 배추" },
    market: { ...str, description: "도매, 소매, 또는 둘다" },
  }, ["item"]),
  tool("get_daily_necessities_price", "생필품 상품과 조사 가격을 조회한다.", {
    item: { ...str, description: "생필품 이름. 비우면 대표 목록" },
  }),
  tool("get_food_nutrition", "음식의 영양성분과 열량을 조회한다.", {
    food: { ...str, description: "음식 이름" },
  }, ["food"]),
  tool("search_parking", "지역 또는 주소 키워드로 공영주차장 이름, 주소, 요금을 조회한다.", placeProps),
  tool("search_ev_charger", "지역 또는 좌표 기준으로 전기차 충전소와 이용 시간을 조회한다.", placeProps),
  tool("get_bus_arrival", "정류장 이름으로 버스 도착 예정 정보를 조회한다.", {
    station: { ...str, description: "정류장 이름" },
    city: { ...str, description: "시·도. 예: 서울, 충남. 기본은 현재 위치" },
  }, ["station"]),
  tool("get_weather_air", "좌표 또는 지역의 단기예보와 미세먼지를 함께 조회한다.", placeProps),
  tool("search_subsidy", "정부24 보조금 서비스를 키워드로 조회한다.", {
    keyword: { ...str, description: "지원 서비스 검색어. 비우면 목록 앞부분" },
    age: { ...str, description: "나이. 예: 35" },
  }),
  tool("search_kiosk", "무인민원발급기 위치와 운영시간을 조회한다.", {
    sigungu: { ...str, description: "사용자가 말한 시·군·구" },
    certificate: { ...str, description: "제증명 정보가 필요하면 예" },
  }),
  tool("get_real_estate_trade", "아파트 매매 실거래가를 구 이름 또는 법정동코드로 조회한다.", {
    district: { ...str, description: "구 이름. 예: 강남구" },
    lawdCd: { ...str, description: "법정동코드 5자리. 있으면 구 이름보다 우선" },
    dealYm: { ...str, description: "거래년월 YYYYMM. 없으면 지난달" },
  }),
  tool("search_tour", "지역 관광지, 축제, 행사를 조회한다.", {
    keyword: { ...str, description: "장소나 축제 이름. 주변 검색이면 비운다" },
    festival: { ...str, description: "축제만 보려면 예" },
    lat: num,
    lng: num,
  }),
  tool("verify_business", "사업자등록번호 10자리의 휴업·폐업 상태를 조회한다.", {
    businessNumber: { ...str, description: "숫자 10자리" },
  }, ["businessNumber"]),
  tool("get_non_payment_medical", "비급여 진료항목의 병원별 최소·최대 금액을 비교한다. 항목과 지역이 있으면 바로 조회한다.", {
    item: { ...str, description: "진료 항목. 예: 도수치료, 뇌 MRI, 초음파, 임플란트" },
    sido: { ...str, description: "시·도" },
    sigungu: { ...str, description: "사용자가 말한 시·군·구" },
  }, ["item"]),
  tool("get_silson_insurance", "실손보험의 연령·성별 기준 보험료를 회사별로 여러 건 비교한다.", {
    age: { ...str, description: "만나이 숫자. 20대면 25, 30대면 35처럼 대표 나이" },
    sex: { ...str, description: "남 또는 여" },
    pattern: { ...str, description: "상품 유형. 없으면 4세대와 5세대를 함께 본다" },
  }),
  tool("get_auto_insurance", "자동차보험 공개 통계에서 차종·담보별 가입 건수와 건당 경과보험료를 여러 건 비교한다. 개인 증권 조회가 아니다.", {
    kind: { ...str, description: "계약, 손해, 피해자 중 하나" },
    car: { ...str, description: "승용, 화물, 승합 중 하나" },
  }),
  tool("neis_school", "나이스에서 학교 이름, 주소, 전화를 검색한다. 키가 없어도 호출한다.", {
    name: { ...str, description: "학교 이름" },
  }, ["name"]),
  tool("neis_meal", "나이스에서 학교 급식 메뉴를 조회한다. 날짜가 없으면 오늘이다. 키가 없어도 호출한다.", {
    name: { ...str, description: "학교 이름" },
    date: { ...str, description: "급식 날짜 YYYYMMDD. 없으면 오늘" },
  }, ["name"]),
  tool("neis_schedule", "나이스에서 학교 학사일정과 시험 일정을 조회한다. 키가 없어도 호출한다.", {
    name: { ...str, description: "학교 이름" },
  }, ["name"]),
  tool("career_search", "커리어넷에서 직업과 대학 학과를 검색한다. 키가 없어도 호출한다.", {
    query: { ...str, description: "직업 또는 학과 검색어" },
    kind: { ...str, description: "job, major, either 중 하나" },
  }, ["query"]),
  tool("search_scholarship", "정부24 공공서비스에서 장학금과 바우처를 조회한다. 지자체 질문일 때만 localGovernment를 예로 둔다. 키가 없어도 호출한다.", {
    keyword: { ...str, description: "장학금, 바우처 등 검색어" },
    localGovernment: { ...str, description: "지자체·우리 시군구 지원이면 예, 전국 장학금이면 아니오" },
    sido: { ...str, description: "지자체 질문일 때만 시·도" },
    sigungu: { ...str, description: "지자체 질문일 때만 시·군·구" },
  }),
  tool("library_search", "도서관 정보나루에서 주변 도서관을 조회한다. 키가 없어도 호출한다.", {
    region: { ...str, description: "시·도. 예: 서울, 충남" },
    sigungu: { ...str, description: "사용자가 말한 시·군·구" },
  }, ["region"]),
  tool("library_holdings", "도서관 정보나루에서 도서 검색과 소장 여부를 조회한다. 키가 없어도 호출한다.", {
    title: { ...str, description: "책 제목" },
    region: { ...str, description: "소장 도서관을 좁힐 시·도. 없으면 비운다" },
  }, ["title"]),
];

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
  충청북: "33",
  충청남: "34",
  전북: "35",
  전남: "36",
  전라북: "35",
  전라남: "36",
  경북: "37",
  경남: "38",
  경상북: "37",
  경상남: "38",
  제주: "39",
};

const LAWD: Record<string, string> = {
  종로구: "11110",
  강남구: "11680",
  서초구: "11650",
  송파구: "11710",
  마포구: "11440",
  영등포구: "11560",
  해운대구: "26350",
  부산진구: "26230",
  수성구: "27260",
  분당구: "41135",
  세종시: "36110",
};

const AGRO_CODE: Record<string, string> = {
  사과: "411",
  배: "412",
  복숭아: "413",
  포도: "414",
  감귤: "415",
  단감: "416",
  바나나: "418",
  참다래: "419",
  파인애플: "420",
  오렌지: "421",
  방울토마토: "225",
  토마토: "225",
  딸기: "226",
  배추: "211",
  무: "212",
  양파: "245",
  마늘: "258",
  감자: "152",
  고구마: "151",
  대파: "246",
  상추: "214",
  시금치: "213",
  오이: "223",
  호박: "224",
  쌀: "111",
  계란: "515",
  달걀: "515",
};

function textArg(args: Record<string, unknown> | undefined, key: string): string {
  const value = args?.[key];
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.trim() : "";
}

function numArg(args: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = args?.[key];
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
}

function rows(fetched: PublicFetchResult, columns: { key: string; from: string[] }[], limit = 6) {
  if (fetched.status === "NO_KEY") return { ok: false, error: "공공데이터 키가 없습니다.", rows: [] };
  if (fetched.status === "ERROR") return { ok: false, error: fetched.message || "조회에 실패했습니다.", rows: [] };
  return { ok: true, rows: projectFacts(fetched.items, columns, limit) };
}

function inArea(items: Record<string, unknown>[], sigungu: string) {
  const stem = sigungu.replace(/(시|군|구)$/g, "");
  if (stem.length < 2) return items;
  return items.filter((item) => {
    const blob = JSON.stringify(item);
    return blob.includes(sigungu) || blob.includes(stem);
  });
}

async function locate(args: Record<string, unknown> | undefined, ctx: ToolContext) {
  const lat = numArg(args, "lat") ?? ctx.lat;
  const lng = numArg(args, "lng") ?? ctx.lng;
  const sido = textArg(args, "sido") || ctx.sido || "";
  const sigungu = textArg(args, "sigungu") || ctx.sigungu || "";
  if (lat != null && lng != null) return { lat, lng, sido, sigungu };
  const named = `${sido} ${sigungu}`.trim();
  if (!named) return { lat: undefined, lng: undefined, sido, sigungu };
  const geo = await forwardGeocode(named);
  return { lat: geo?.lat, lng: geo?.lng, sido: geo?.sido || sido, sigungu: geo?.sigungu || sigungu };
}

function shiftDay(days: number): string {
  const [year, month, day] = seoulDay().split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

function yearMonth(offset: number): string {
  const [year, month] = seoulDay().split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${utc.getUTCFullYear()}${String(utc.getUTCMonth() + 1).padStart(2, "0")}`;
}

function cityCode(name: string): string {
  const key = Object.keys(BUS_CITY).sort((a, b) => b.length - a.length).find((item) => name.includes(item));
  return key ? BUS_CITY[key] : "";
}

function toGrid(lat: number, lng: number): { nx: number; ny: number } {
  const degrad = Math.PI / 180;
  const re = 6371.00877 / 5;
  const slat1 = 30 * degrad;
  const slat2 = 60 * degrad;
  const sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5));
  const sf = (Math.pow(Math.tan(Math.PI * 0.25 + slat1 * 0.5), sn) * Math.cos(slat1)) / sn;
  const ro = (re * sf) / Math.pow(Math.tan(Math.PI * 0.25 + 38 * degrad * 0.5), sn);
  const ra = (re * sf) / Math.pow(Math.tan(Math.PI * 0.25 + lat * degrad * 0.5), sn);
  let theta = lng * degrad - 126 * degrad;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + 43 + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + 136 + 0.5) };
}

function forecastBase(): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(pick("hour"));
  const minute = Number(pick("minute"));
  const slots = [2, 5, 8, 11, 14, 17, 20, 23];
  const ready = slots.filter((slot) => hour > slot || (hour === slot && minute >= 10));
  const slot = ready.at(-1) ?? 23;
  const date = slot === 23 && hour < 2 ? shiftDay(-1).replace(/-/g, "") : `${pick("year")}${pick("month")}${pick("day")}`;
  return { date, time: `${String(slot).padStart(2, "0")}00` };
}

async function places(kind: "pharmacy" | "emergency", args: Record<string, unknown> | undefined, ctx: ToolContext) {
  const here = await locate(args, ctx);
  if (here.lat == null || here.lng == null) return { ok: false, error: "좌표 또는 시·군·구가 필요합니다.", rows: [] };
  const found = await findPlaces(kind, here.lat, here.lng);
  const nearby = found.places.slice(0, 5);
  const inTown = here.sigungu
    ? nearby.filter((place) => `${place.address}${place.name}`.includes(here.sigungu.replace(/(시|군|구)$/g, "")))
    : nearby;
  const listed = (inTown.length ? inTown : nearby)
    .map((place) => ({
      name: place.name,
      address: place.address,
      phone: place.phone,
      hours: place.hoursLabel,
      open: place.open ? "영업중" : "영업종료",
      distance: `${Math.round(place.distanceMeters)}m`,
    }));
  return { ok: found.status === "OK", area: `${here.sido} ${here.sigungu}`.trim(), rows: listed };
}

function kamisCategory(code: string, name: string): string {
  const number = Number(code);
  if (number >= 100 && number < 200) return "100";
  if (number >= 200 && number < 300) return "200";
  if (number >= 300 && number < 400) return "300";
  if (number >= 400 && number < 500) return "400";
  if (number >= 500 && number < 700) return "500";
  if (/사과|배|포도|감귤|복숭아|바나나|오렌지|딸기|단감|파인애플|참다래/.test(name)) return "400";
  if (/배추|무|양파|대파|마늘|상추|시금치|오이|호박|토마토/.test(name)) return "200";
  if (/쌀|감자|고구마|콩/.test(name)) return "100";
  if (/계란|달걀|쇠고기|돼지고기|닭고기/.test(name)) return "500";
  return "200";
}

function priceChange(today: string | undefined, before: string | undefined): string {
  const current = Number(String(today ?? "").replace(/,/g, ""));
  const previous = Number(String(before ?? "").replace(/,/g, ""));
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0 || current <= 0) return "";
  const rate = ((current - previous) / previous) * 100;
  return `${rate > 0 ? "+" : ""}${rate.toFixed(1)}%`;
}

async function kamisPrices(se: string, category: string, item: string): Promise<Record<string, string>[]> {
  const key = encodeServiceKey(dataGoKrServiceKey());
  if (!key) return [];
  const compact = item.replace(/\s/g, "");
  for (const day of [shiftDay(0), shiftDay(-1), shiftDay(-2)]) {
    const url = `https://www.kamis.or.kr/service/price/xml.do?action=dailyPriceByCategoryList&p_cert_key=${key}&p_cert_id=dahae&p_returntype=json&p_product_cls_code=${se}&p_item_category_code=${category}&p_country_code=1101&p_regday=${day}&p_convert_kg_yn=N`;
    try {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const payload = (await response.json()) as { data?: { item?: Record<string, string>[] } };
      const matched = (payload.data?.item ?? []).filter((row) => row.item_name?.replace(/\s/g, "").includes(compact) && row.dpr1 && row.dpr1 !== "-");
      if (matched.length > 0) return matched.slice(0, 5);
    } catch {
      return [];
    }
  }
  return [];
}

async function agro(item: string, market: string) {
  const compact = item.replace(/\s/g, "");
  const code = AGRO_CODE[compact] || Object.entries(AGRO_CODE).find(([name]) => compact.includes(name))?.[1] || "";
  const sides = market.includes("소매") && !market.includes("도매") ? ["01"] : market.includes("도매") && !market.includes("소매") ? ["02"] : ["02", "01"];
  const columns = [
    { key: "name", from: ["item_nm", "itemNm", "품목명", "prdlstNm"] },
    { key: "variety", from: ["vrty_nm", "kindName"] },
    { key: "price", from: ["exam_avg_prc", "avg_prc", "prc"] },
    { key: "unit", from: ["unit", "unit_nm"] },
    { key: "change", from: ["fluc_rt", "flucRt", "prc_fluc_rt", "diff_prc", "등락률"] },
    { key: "market", from: ["sgg_nm", "market_nm"] },
  ];
  const packs = await Promise.all(sides.map(async (se) => {
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.recentPrice, {
      pageNo: 1,
      numOfRows: 20,
      returnType: "JSON",
      "cond[se_cd::EQ]": se,
      ...(code ? { "cond[item_cd::EQ]": code } : { "cond[item_nm::LIKE]": item }),
    });
    const matched = fetched.items.filter((row) => !compact || JSON.stringify(row).includes(compact) || (code ? JSON.stringify(row).includes(code) : false));
    const packed = rows({ ...fetched, items: matched.length ? matched : fetched.items }, columns, 5);
    return { side: se === "01" ? "소매" : "도매", se, itemCode: code || undefined, ...packed, error: packed.rows.length ? undefined : fetched.message || "도소매가격 API가 자료를 반환하지 않았습니다." };
  }));
  const category = kamisCategory(code, compact);
  const markets = await Promise.all(packs.map(async (pack) => {
    if (pack.rows.length > 0) return pack;
    const found = await kamisPrices(pack.se, category, compact);
    const quoted = found.map((row) => ({
      name: row.item_name,
      variety: row.kind_name,
      price: row.dpr1,
      unit: row.unit,
      change: priceChange(row.dpr1, row.dpr2),
      grade: row.rank,
    })).filter((row) => row.name && row.price);
    if (!quoted.length) return pack;
    return { ...pack, ok: true, rows: quoted, error: undefined };
  }));
  return { ok: markets.some((pack) => pack.rows.length > 0), item, itemCode: code || undefined, markets };
}

let parkingCatalog: { at: number; items: Record<string, unknown>[] } | null = null;

function parkingMeters(fromLat: number, fromLng: number, item: Record<string, unknown>): number {
  const toLat = Number(item.latitude);
  const toLng = Number(item.longitude);
  if (!Number.isFinite(toLat) || !Number.isFinite(toLng)) return Number.POSITIVE_INFINITY;
  const earth = 6371000;
  const dLat = ((toLat - fromLat) * Math.PI) / 180;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const left = Math.sin(dLat / 2) ** 2;
  const right = Math.cos((fromLat * Math.PI) / 180) * Math.cos((toLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(left + right)));
}

async function loadParking(): Promise<Record<string, unknown>[]> {
  if (parkingCatalog && Date.now() - parkingCatalog.at < 10 * 60 * 1000 && parkingCatalog.items.length > 0) {
    return parkingCatalog.items;
  }
  const pages: PublicFetchResult[] = [];
  for (let start = 1; start <= 20; start += 5) {
    const batch = await Promise.all(
      [0, 1, 2, 3, 4].map((offset) =>
        fetchDataGoKr(PUBLIC_ENDPOINTS.parking, { pageNo: start + offset, numOfRows: 1000, type: "json" }, { timeoutMs: 12000 }),
      ),
    );
    pages.push(...batch);
    if (batch.every((page) => page.items.length === 0)) break;
  }
  const items = pages.flatMap((page) => page.items);
  if (items.length > 0) parkingCatalog = { at: Date.now(), items };
  return items;
}

async function parkingLots(args: Record<string, unknown> | undefined, ctx: ToolContext) {
  const here = await locate(args, ctx);
  const token = here.sigungu || here.sido;
  const items = await loadParking();
  const matched = token
    ? items.filter((item) => `${item.rdnmadr ?? ""} ${item.lnmadr ?? ""}`.includes(token))
    : items;
  const ranked = matched
    .map((item) => {
      const meters = here.lat != null && here.lng != null ? parkingMeters(here.lat, here.lng, item) : Number.POSITIVE_INFINITY;
      const open = String(item.weekdayOperOpenHhmm ?? "");
      const close = String(item.weekdayOperColseHhmm ?? "");
      return {
        ...item,
        meters,
        distanceLabel: Number.isFinite(meters) ? `${Math.round(meters)}m` : "",
        weekdayHours: open && close ? `${open}-${close}` : open || close,
      };
    })
    .sort((left, right) => left.meters - right.meters)
    .slice(0, 5);
  const packed = rows(
    { status: ranked.length ? "OK" : items.length ? "EMPTY" : "ERROR", items: ranked, message: items.length ? "" : "주차장 목록을 가져오지 못했습니다." },
    [
      { key: "name", from: ["prkplceNm"] },
      { key: "address", from: ["rdnmadr", "lnmadr"] },
      { key: "fee", from: ["parkingchrgeInfo", "basicCharge"] },
      { key: "hours", from: ["weekdayHours"] },
      { key: "distance", from: ["distanceLabel"] },
      { key: "phone", from: ["phoneNumber"] },
    ],
  );
  return {
    area: `${here.sido} ${here.sigungu}`.trim(),
    ...packed,
    error: packed.rows.length ? undefined : items.length ? `${token || "해당 지역"} 주차장이 목록에 없습니다.` : packed.error,
  };
}

function quotedAge(raw: string): string {
  if (/10\s*대/.test(raw)) return "15";
  if (/20\s*대/.test(raw)) return "25";
  if (/30\s*대/.test(raw)) return "35";
  if (/40\s*대/.test(raw)) return "45";
  if (/50\s*대/.test(raw)) return "55";
  if (/60\s*대/.test(raw)) return "65";
  const digits = raw.replace(/\D/g, "");
  if (digits) return String(Math.min(90, Number(digits)));
  return "";
}

async function nonpayMedical(args: Record<string, unknown> | undefined, ctx: ToolContext) {
  const item = textArg(args, "item");
  const compact = item.replace(/\s/g, "");
  const hits: Record<string, unknown>[] = [];
  for (let page = 1; page <= 6 && hits.length < 6; page += 1) {
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.nonpayCode2, { pageNo: page, numOfRows: 100 }, { keyName: "ServiceKey" });
    if (fetched.status !== "OK" || fetched.items.length === 0) break;
    for (const row of fetched.items) {
      const blob = `${row.npayKorNm ?? ""}${row.npayDtlDivCdNm ?? ""}${row.npayMdivCdNm ?? ""}`.replace(/\s/g, "");
      if (compact && blob.includes(compact)) hits.push(row);
    }
  }
  const codes = [...new Set(hits.map((row) => String(row.npayCd ?? "")).filter(Boolean))].slice(0, 4);
  if (!codes.length) return { ok: false, error: "비급여 항목 코드를 찾지 못했습니다.", rows: [] };
  const sido = textArg(args, "sido") || ctx.sido || "";
  const sigungu = textArg(args, "sigungu") || ctx.sigungu || "";
  const sidoCd = hiraCode(sido);
  const sgguCd = hiraSggu(sigungu);
  let hospitals: PublicFetchResult = { status: "EMPTY", items: [], message: "" };
  for (const npayCd of codes) {
    const scoped = await fetchDataGoKr(
      PUBLIC_ENDPOINTS.nonpayHosp2,
      { pageNo: 1, numOfRows: 20, npayCd, sidoCd: sidoCd || undefined, sgguCd: sgguCd || undefined },
      { keyName: "ServiceKey" },
    );
    hospitals = scoped.items.length || !sgguCd
      ? scoped
      : await fetchDataGoKr(PUBLIC_ENDPOINTS.nonpayHosp2, { pageNo: 1, numOfRows: 20, npayCd, sidoCd: sidoCd || undefined }, { keyName: "ServiceKey" });
    if (hospitals.items.length) break;
  }
  const local = sigungu ? inArea(hospitals.items, sigungu) : hospitals.items;
  const chosen = sigungu ? local : hospitals.items;
  if (!chosen.length) {
    return {
      ok: false,
      item,
      area: `${sido} ${sigungu}`.trim(),
      sgguCd: sgguCd || undefined,
      error: "해당 지역 병원별 비급여 금액이 응답에 없습니다.",
      rows: [],
    };
  }
  return {
    area: `${sido} ${sigungu}`.trim(),
    sgguCd: sgguCd || undefined,
    ...rows({ ...hospitals, items: chosen }, [
      { key: "name", from: ["yadmNm", "yadm_nm"] },
      { key: "item", from: ["npayKorNm", "npay_kor_nm"] },
      { key: "min", from: ["minPrc", "min_prc", "curAmt"] },
      { key: "max", from: ["maxPrc", "max_prc"] },
      { key: "area", from: ["sgguCdNm", "sggu_cd_nm", "sidoCdNm"] },
    ]),
  };
}

async function silsonInsurance(args: Record<string, unknown> | undefined) {
  const spoken = `${textArg(args, "age")} ${textArg(args, "sex")}`;
  const age = quotedAge(spoken);
  const female = /여/.test(spoken);
  const patterns = textArg(args, "pattern") ? [textArg(args, "pattern")] : ["4세대 실손의료보험", "5세대 실손의료보험"];
  const fetched = await Promise.all(patterns.map((ptrn) => fetchDataGoKr(PUBLIC_ENDPOINTS.indemnity, {
    pageNo: 1,
    numOfRows: 40,
    resultType: "json",
    age: age || undefined,
    ptrn,
  })));
  const seen = new Set<string>();
  const items = fetched.flatMap((page) => page.items).filter((row) => {
    const male = Number(row.mlInsRt);
    const woman = Number(row.fmlInsRt);
    if (!(male > 0) && !(woman > 0)) return false;
    const key = `${row.cmpyNm}|${row.mog}|${row.prdNm}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6).map((row) => ({
    ...row,
    premium: female ? row.fmlInsRt : row.mlInsRt,
  }));
  const status = items.length ? "OK" : fetched[0]?.status ?? "EMPTY";
  return rows(
    { status, items, message: items.length ? "" : "해당 연령의 보험료 행이 없습니다." },
    [
      { key: "name", from: ["prdNm"] },
      { key: "company", from: ["cmpyNm"] },
      { key: "coverage", from: ["mog"] },
      { key: "age", from: ["age"] },
      { key: "male", from: ["mlInsRt"] },
      { key: "female", from: ["fmlInsRt"] },
      { key: "premium", from: ["premium"] },
    ],
  );
}

async function autoInsurance(args: Record<string, unknown> | undefined) {
  const kind = textArg(args, "kind");
  const car = textArg(args, "car");
  const victim = kind.includes("피해");
  const loss = kind.includes("손해");
  const endpoint = victim ? PUBLIC_ENDPOINTS.autoVictim : loss ? PUBLIC_ENDPOINTS.autoLoss : PUBLIC_ENDPOINTS.autoContract;
  const month = yearMonth(-3);
  const pages = await Promise.all([1, 2].map((pageNo) => fetchDataGoKr(endpoint, victim
    ? { pageNo, numOfRows: 40, resultType: "json", likeAtmbAcdnCnlsYm: month }
    : { pageNo, numOfRows: 40, resultType: "json", likeIsuCmpyOfrYm: month })));
  const pool = pages.flatMap((page) => page.items);
  const matched = car ? pool.filter((row) => String(row.kncrNm ?? "").includes(car)) : pool;
  const source = matched.length ? matched : pool;
  const items = source.slice(0, 8).map((row) => {
    const count = Number(row.joinCnt ?? row.insuJoinCnt ?? row.psnCnt);
    const total = Number(row.elpsInpm);
    return {
      ...row,
      name: [row.isuItmsNm, row.kncrNm, row.mogClsfNm, row.dthInjClsfNm].filter(Boolean).join(" "),
      average: count > 0 && total > 0 ? String(Math.round(total / count)) : "",
    };
  });
  return rows(
    { status: items.length ? "OK" : pages[0]?.status ?? "EMPTY", items, message: pages[0]?.message ?? "" },
    [
      { key: "name", from: ["name"] },
      { key: "car", from: ["kncrNm"] },
      { key: "coverage", from: ["mogClsfNm"] },
      { key: "contracts", from: ["joinCnt", "insuJoinCnt", "psnCnt"] },
      { key: "average", from: ["average"] },
    ],
  );
}

export async function runAdviceTool(name: string, args: Record<string, unknown> | undefined, ctx: ToolContext): Promise<Record<string, unknown>> {
  if (name === "search_pharmacy") return places("pharmacy", args, ctx);
  if (name === "search_emergency_room") return places("emergency", args, ctx);
  if (name === "identify_pill") {
    const itemName = textArg(args, "itemName");
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.pill, { pageNo: 1, numOfRows: 5, type: "json", item_name: itemName, shape: textArg(args, "shape") || undefined, color: textArg(args, "color") || undefined });
    return rows(fetched, [
      { key: "name", from: ["ITEM_NAME", "itemName"] },
      { key: "maker", from: ["ENTP_NAME", "entpName"] },
      { key: "shape", from: ["CHART", "DRUG_SHAPE"] },
      { key: "color", from: ["COLOR_CLASS1"] },
      { key: "print", from: ["PRINT_FRONT"] },
    ]);
  }
  if (name === "get_drug_info") {
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.easyDrug, { pageNo: 1, numOfRows: 3, type: "json", itemName: textArg(args, "itemName") });
    return rows(fetched, [
      { key: "name", from: ["itemName", "ITEM_NAME"] },
      { key: "maker", from: ["entpName"] },
      { key: "effect", from: ["efcyQesitm"] },
      { key: "how", from: ["useMethodQesitm"] },
    ]);
  }
  if (name === "get_agro_price") return agro(textArg(args, "item"), textArg(args, "market"));
  if (name === "get_daily_necessities_price") {
    const item = textArg(args, "item");
    const products = await fetchDataGoKr(PUBLIC_ENDPOINTS.necessityProduct, { pageNo: 1, numOfRows: 30 });
    const goods = projectFacts(products.items, [{ key: "name", from: ["goodName"] }, { key: "id", from: ["goodId"] }, { key: "seller", from: ["entpName"] }], 20);
    const picked = (item ? goods.filter((good) => good.name.includes(item)) : goods).slice(0, 3);
    const weekday = new Date(`${seoulDay()}T12:00:00+09:00`).getDay();
    const day = shiftDay(-((weekday + 2) % 7)).replace(/-/g, "");
    const priced = picked[0]?.id ? await fetchDataGoKr(PUBLIC_ENDPOINTS.necessityPrice, { goodId: picked[0].id, goodInspectDay: day, pageNo: 1, numOfRows: 3 }) : null;
    const priceRows = priced ? projectFacts(priced.items, [{ key: "name", from: ["goodName"] }, { key: "price", from: ["goodPrice"] }, { key: "seller", from: ["entpName"] }], 3) : [];
    return { ok: products.status === "OK", rows: priceRows.length ? priceRows : picked };
  }
  if (name === "get_food_nutrition") {
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.nutrition, { pageNo: 1, numOfRows: 5, type: "json", FOOD_NM_KR: textArg(args, "food") });
    return rows(fetched, [{ key: "name", from: ["FOOD_NM_KR", "DESC_KOR"] }, { key: "maker", from: ["MAKER_NM"] }, { key: "group", from: ["FOOD_CAT1_NM"] }]);
  }
  if (name === "search_parking") return parkingLots(args, ctx);
  if (name === "search_ev_charger") {
    const here = await locate(args, ctx);
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.evCharger, { pageNo: 1, numOfRows: 80, dataType: "JSON", zcode: evCode(here.sido) || undefined });
    const items = here.sigungu ? inArea(fetched.items, here.sigungu) : fetched.items;
    return { area: `${here.sido} ${here.sigungu}`.trim(), ...rows({ ...fetched, items }, [{ key: "name", from: ["statNm", "csNm"] }, { key: "address", from: ["addr"] }, { key: "hours", from: ["useTime"] }, { key: "phone", from: ["busiCall"] }]) };
  }
  if (name === "get_bus_arrival") {
    const station = textArg(args, "station");
    const city = cityCode(`${textArg(args, "city")} ${ctx.sido ?? ""}`);
    if (!city) return { ok: false, error: "도시명이 필요합니다.", rows: [] };
    const stations = await fetchDataGoKr(PUBLIC_ENDPOINTS.busStation, { cityCode: city, nodeNm: station, pageNo: 1, numOfRows: 3, _type: "json" });
    const nodeId = stations.items[0]?.nodeid ?? stations.items[0]?.nodeId;
    if (!nodeId) return { ok: false, error: "정류장을 찾지 못했습니다.", rows: [] };
    const arrivals = await fetchDataGoKr(PUBLIC_ENDPOINTS.busArrival, { cityCode: city, nodeId: String(nodeId), pageNo: 1, numOfRows: 5, _type: "json" });
    const packed = rows(arrivals, [{ key: "name", from: ["routeno", "routeNo"] }, { key: "seconds", from: ["arrtime"] }, { key: "stops", from: ["arrprevstationcnt"] }]);
    return { ...packed, stop: stations.items[0]?.nodenm ?? station };
  }
  if (name === "get_weather_air") {
    const here = await locate(args, ctx);
    if (here.lat == null || here.lng == null) return { ok: false, error: "좌표가 필요합니다.", rows: [] };
    const grid = toGrid(here.lat, here.lng);
    const base = forecastBase();
    const forecast = await fetchDataGoKr(PUBLIC_ENDPOINTS.weather, { pageNo: 1, numOfRows: 200, dataType: "JSON", base_date: base.date, base_time: base.time, nx: grid.nx, ny: grid.ny });
    const weatherRows = projectFacts(forecast.items, [{ key: "name", from: ["category"] }, { key: "value", from: ["fcstValue"] }, { key: "date", from: ["fcstDate"] }, { key: "time", from: ["fcstTime"] }], 40)
      .filter((row) => ["TMP", "SKY", "POP", "PTY"].includes(row.name))
      .slice(0, 8);
    const sidoName = here.sido.replace(/특별시|광역시|특별자치시|특별자치도|도/g, "").replace("충청남", "충남").replace("충청북", "충북").replace("전라남", "전남").replace("전라북", "전북").replace("경상남", "경남").replace("경상북", "경북");
    const air = sidoName
      ? await fetchDataGoKr(PUBLIC_ENDPOINTS.air, { sidoName, pageNo: 1, numOfRows: 8, returnType: "json", ver: "1.0" })
      : null;
    const airItems = air ? (here.sigungu ? inArea(air.items, here.sigungu) : air.items) : [];
    return { area: `${here.sido} ${here.sigungu}`.trim(), forecast: weatherRows, air: projectFacts(airItems, [{ key: "name", from: ["stationName"] }, { key: "pm10", from: ["pm10Value"] }, { key: "pm25", from: ["pm25Value"] }], 3) };
  }
  if (name === "search_subsidy") {
    const keyword = textArg(args, "keyword");
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 5, returnType: "JSON", "cond[서비스명::LIKE]": keyword || undefined });
    return rows(fetched, [{ key: "name", from: ["서비스명", "svcNm"] }, { key: "summary", from: ["서비스목적요약", "지원내용"] }, { key: "who", from: ["지원대상"] }, { key: "org", from: ["소관기관명"] }]);
  }
  if (name === "search_kiosk") {
    const sigungu = textArg(args, "sigungu") || ctx.sigungu || "";
    const endpoint = textArg(args, "certificate") ? PUBLIC_ENDPOINTS.kioskCert : PUBLIC_ENDPOINTS.kioskInstall;
    const fetched = await fetchDataGoKr(endpoint, { pageNo: 1, numOfRows: 8, returnType: "json", "cond[SGG_NM::LIKE]": sigungu || undefined });
    const items = sigungu ? inArea(fetched.items, sigungu) : fetched.items;
    return rows({ ...fetched, items }, [{ key: "name", from: ["INSTL_PLC_NM", "INST_NM", "KIOSK_NM"] }, { key: "address", from: ["RDNMADR", "ROAD_NM_ADDR", "rdnmadr"] }, { key: "phone", from: ["TELNO"] }]);
  }
  if (name === "get_real_estate_trade") {
    const district = textArg(args, "district");
    const lawd = textArg(args, "lawdCd") || LAWD[district] || "";
    if (!/^\d{5}$/.test(lawd)) return { ok: false, error: "법정동코드 5자리 또는 지원되는 구 이름이 필요합니다.", rows: [] };
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.aptTrade, { LAWD_CD: lawd, DEAL_YMD: textArg(args, "dealYm") || yearMonth(-1), pageNo: 1, numOfRows: 8 });
    return rows(fetched, [{ key: "name", from: ["aptNm"] }, { key: "priceManwon", from: ["dealAmount"] }, { key: "area", from: ["excluUseAr"] }, { key: "dong", from: ["umdNm"] }]);
  }
  if (name === "search_tour") {
    const mobile = { MobileOS: "ETC", MobileApp: "dahae", _type: "json", pageNo: 1, numOfRows: 5 };
    const keyword = textArg(args, "keyword");
    const lat = numArg(args, "lat") ?? ctx.lat;
    const lng = numArg(args, "lng") ?? ctx.lng;
    const fetched = textArg(args, "festival")
      ? await fetchDataGoKr(PUBLIC_ENDPOINTS.tourismFestival, { ...mobile, eventStartDate: seoulDay().replace(/-/g, ""), arrange: "D" })
      : lat != null && lng != null && !keyword
        ? await fetchDataGoKr(PUBLIC_ENDPOINTS.tourismLocation, { ...mobile, mapX: lng, mapY: lat, radius: 5000 })
        : await fetchDataGoKr(PUBLIC_ENDPOINTS.tourismKeyword, { ...mobile, keyword: keyword || "관광", arrange: "Q" });
    return rows(fetched, [{ key: "name", from: ["title"] }, { key: "address", from: ["addr1"] }, { key: "phone", from: ["tel"] }]);
  }
  if (name === "verify_business") {
    const number = textArg(args, "businessNumber").replace(/\D/g, "");
    if (number.length !== 10) return { ok: false, error: "사업자등록번호 10자리가 아닙니다.", rows: [] };
    const fetched = await fetchDataGoKr(PUBLIC_ENDPOINTS.businessStatus, { returnType: "JSON" }, { method: "POST", body: { b_no: [number] } });
    return rows(fetched, [{ key: "name", from: ["b_no"] }, { key: "status", from: ["b_stt"] }, { key: "tax", from: ["tax_type"] }]);
  }
  if (name === "get_non_payment_medical") return nonpayMedical(args, ctx);
  if (name === "get_silson_insurance") return silsonInsurance(args);
  if (name === "get_auto_insurance") return autoInsurance(args);
  if (name === "neis_school") return searchNeisSchool(textArg(args, "name"));
  if (name === "neis_meal") return getNeisMeal(textArg(args, "name"), textArg(args, "date"));
  if (name === "neis_schedule") return getNeisSchedule(textArg(args, "name"));
  if (name === "career_search") return searchCareer(textArg(args, "query"), textArg(args, "kind"));
  if (name === "search_scholarship") {
    const local = /예|true|1/.test(textArg(args, "localGovernment"));
    return searchScholarship({
      keyword: textArg(args, "keyword"),
      sido: local ? textArg(args, "sido") || ctx.sido || "" : "",
      sigungu: local ? textArg(args, "sigungu") || ctx.sigungu || "" : "",
    });
  }
  if (name === "library_search") {
    return searchLibraries({
      region: textArg(args, "region") || ctx.sido || "",
      sigungu: textArg(args, "sigungu") || ctx.sigungu || "",
    });
  }
  if (name === "library_holdings") return searchLibraryHoldings({ title: textArg(args, "title"), region: textArg(args, "region") || ctx.sido || "" });
  return { ok: false, error: "알 수 없는 도구입니다." };
}
