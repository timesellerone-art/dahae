import { fetchDataGoKr, PUBLIC_ENDPOINTS, type PublicFetchResult } from "@/lib/data-go-kr";
import { classifyPlaceQueries, findPlaces, type PlaceKind } from "@/lib/pharmacy";
import { publicKinds, type PublicKind } from "@/lib/public-data";
import { cleanFactValue, projectFacts } from "@/lib/public-sanitize";
import { seoulDay } from "@/lib/seoul-time";

export type AdviceBrief = {
  tool: string;
  rows: Record<string, string>[];
  gap?: string;
};

type Coords = { lat: number; lng: number } | null;

const PLACE_LABEL: Record<PlaceKind, string> = {
  pharmacy: "약국",
  hospital: "병원",
  emergency: "응급실",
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

const KAMIS: Record<string, string> = {
  서울: "1101",
  부산: "2100",
  대구: "2200",
  인천: "2300",
  광주: "2401",
  대전: "2501",
  울산: "2601",
  세종: "2701",
  제주: "3911",
};

const HIRA: Record<string, string> = {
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

function codeOf(text: string, table: Record<string, string>, fallback = ""): string {
  const keys = Object.keys(table).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (text.includes(key)) return table[key];
  }
  return fallback;
}

function words(text: string, pattern: RegExp): string {
  return text.replace(pattern, " ").replace(/[?.!·]/g, " ").replace(/\s+/g, " ").trim();
}

function shiftYmd(days: number): string {
  const [year, month, day] = seoulDay().split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  const nextMonth = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const nextDay = String(utc.getUTCDate()).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${nextMonth}-${nextDay}`;
}

function yearMonth(offset: number): string {
  const [year, month] = seoulDay().split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${utc.getUTCFullYear()}${String(utc.getUTCMonth() + 1).padStart(2, "0")}`;
}

function regionToken(text: string): string {
  return text.match(/[가-힣]{1,12}(?:특별자치시|특별시|광역시|시|군|구|동|읍|면)/g)?.at(-1) ?? "";
}

async function load(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  options?: { method?: "GET" | "POST"; body?: unknown; keyName?: string },
): Promise<PublicFetchResult> {
  return fetchDataGoKr(endpoint, params, options);
}

function rowsOrGap(fetched: PublicFetchResult, columns: { key: string; from: string[] }[], emptyGap: string): AdviceBrief["rows"] | { gap: string } {
  if (fetched.status === "NO_KEY" || fetched.status === "ERROR") return { gap: "지금 그 자료를 열지 못해서, 조건을 조금만 바꿔 다시 물어볼 수 있어요." };
  const rows = projectFacts(fetched.items, columns);
  if (!rows.length) return { gap: emptyGap };
  return rows;
}

function asBrief(tool: string, packed: AdviceBrief["rows"] | { gap: string }): AdviceBrief {
  if (Array.isArray(packed)) return { tool, rows: packed };
  return { tool, rows: [], gap: packed.gap };
}

async function places(text: string, coords: Coords): Promise<AdviceBrief[]> {
  const kinds = classifyPlaceQueries(text);
  if (!kinds.length) return [];
  if (!coords) {
    return [{ tool: "가까운 의료기관", rows: [], gap: "어느 위치 기준인지 몰라서, 위치 허용이나 동네 이름을 알려주시면 찾아볼게요." }];
  }
  const holiday = /휴일|공휴/.test(text);
  const searches = await Promise.all(kinds.map((kind) => findPlaces(kind, coords.lat, coords.lng, { holiday })));
  return kinds.map((kind, index) => {
    const search = searches[index];
    if (!search || search.status !== "OK") {
      return { tool: PLACE_LABEL[kind], rows: [], gap: `이 조건에서는 ${PLACE_LABEL[kind]} 자료를 찾지 못했어요. 동네를 바꿔 말씀해 주실래요?` };
    }
    const rows = search.places
      .map((place) => {
        const row: Record<string, string> = {};
        const name = cleanFactValue(place.name);
        if (!name) return null;
        row.name = name;
        const address = cleanFactValue(place.address);
        const phone = cleanFactValue(place.phone);
        const hours = cleanFactValue(place.hoursLabel);
        if (address) row.address = address;
        if (phone) row.phone = phone;
        if (hours) row.hours = hours;
        row.open = place.open ? "영업중" : "영업종료";
        if (Number.isFinite(place.distanceMeters)) row.distance = `${Math.round(place.distanceMeters)}m`;
        return row;
      })
      .filter((row): row is Record<string, string> => row !== null)
      .slice(0, 5);
    return rows.length
      ? { tool: PLACE_LABEL[kind], rows }
      : { tool: PLACE_LABEL[kind], rows: [], gap: `${PLACE_LABEL[kind]} 이름과 주소가 비어 있어서 빼 두었어요.` };
  });
}

async function tourism(text: string, coords: Coords): Promise<AdviceBrief> {
  const name = words(text, /축제|관광지|관광|여행지|가볼만한|가볼만|근처|주변|알려줘|찾아줘|어디/g);
  const mobile = { MobileOS: "ETC", MobileApp: "dahae", _type: "json", pageNo: 1, numOfRows: 5 };
  const fetched = /축제/.test(text)
    ? await load(PUBLIC_ENDPOINTS.tourismFestival, { ...mobile, eventStartDate: seoulDay().replace(/-/g, ""), arrange: "D" })
    : coords && name.length < 2
      ? await load(PUBLIC_ENDPOINTS.tourismLocation, { ...mobile, mapX: coords.lng, mapY: coords.lat, radius: 3000 })
      : await load(PUBLIC_ENDPOINTS.tourismKeyword, { ...mobile, keyword: name || "관광", arrange: "Q" });
  return asBrief(
    "관광",
    rowsOrGap(fetched, [{ key: "name", from: ["title"] }, { key: "address", from: ["addr1"] }, { key: "phone", from: ["tel"] }], "그 단어로는 관광 정보가 안 나와요. 지역이나 장소 이름을 더해 주실래요?"),
  );
}

async function apt(text: string): Promise<AdviceBrief> {
  const compact = text.replace(/\s/g, "");
  const code = Object.keys(LAWD)
    .sort((a, b) => b.length - a.length)
    .map((key) => (compact.includes(key) ? LAWD[key] : ""))
    .find(Boolean);
  if (!code) return { tool: "아파트 실거래", rows: [], gap: "구 이름을 같이 알려주셔야 실거래가를 볼 수 있어요. 예를 들면 강남구예요." };
  const month = shiftYmd(-32).replace(/-/g, "").slice(0, 6);
  const fetched = await load(PUBLIC_ENDPOINTS.aptTrade, { LAWD_CD: code, DEAL_YMD: month, pageNo: 1, numOfRows: 8 });
  return asBrief(
    "아파트 실거래",
    rowsOrGap(
      fetched,
      [
        { key: "name", from: ["aptNm"] },
        { key: "priceManwon", from: ["dealAmount"] },
        { key: "area", from: ["excluUseAr"] },
        { key: "when", from: ["dealYear"] },
        { key: "month", from: ["dealMonth"] },
        { key: "day", from: ["dealDay"] },
        { key: "floor", from: ["floor"] },
        { key: "dong", from: ["umdNm"] },
      ],
      "그 달에는 거래 자료가 안 보여요. 다른 구를 말씀해 주실래요?",
    ),
  );
}

async function kiosk(text: string): Promise<AdviceBrief> {
  const token = regionToken(text);
  const endpoint = /제증명|등본|초본|증명서/.test(text) ? PUBLIC_ENDPOINTS.kioskCert : PUBLIC_ENDPOINTS.kioskInstall;
  const fetched = await load(endpoint, {
    pageNo: 1,
    numOfRows: 8,
    returnType: "json",
    "cond[SGG_NM::LIKE]": token || undefined,
  });
  return asBrief(
    "무인민원발급기",
    rowsOrGap(
      fetched,
      [
        { key: "name", from: ["INSTL_PLC_NM", "INST_NM", "KIOSK_NM"] },
        { key: "address", from: ["RDNMADR", "ROAD_NM_ADDR", "rdnmadr", "addr"] },
        { key: "phone", from: ["TELNO", "phoneNumber"] },
      ],
      "그 지역 발급기가 안 보여요. 시나 구 이름을 다시 알려주실래요?",
    ),
  );
}

async function prices(text: string): Promise<AdviceBrief[]> {
  const retail = /소매|생필품|장바구니/.test(text);
  const se = retail ? "01" : "02";
  const name = words(text, /도매가|도매|소매가|소매|농산물|농수산|생필품|참가격|가격|시세|알려줘|얼마|비교|장바구니|오늘/g);
  const recent = await load(PUBLIC_ENDPOINTS.recentPrice, { pageNo: 1, numOfRows: 15, returnType: "JSON", "cond[se_cd::EQ]": se });
  const region = await load(PUBLIC_ENDPOINTS.regionPrice, {
    pageNo: 1,
    numOfRows: 10,
    returnType: "JSON",
    "cond[se_cd::EQ]": se,
    "cond[sgg_cd::EQ]": codeOf(text, KAMIS, "1101"),
    "cond[exmn_ymd::GTE]": shiftYmd(-7),
    "cond[exmn_ymd::LTE]": shiftYmd(-1),
  });
  const columns = [
    { key: "name", from: ["item_nm", "itemNm", "goodName", "품목명"] },
    { key: "price", from: ["exam_avg_prc", "avg_prc", "prc", "조사일평균가격"] },
    { key: "unit", from: ["unit", "unit_nm"] },
    { key: "market", from: ["sgg_nm", "market_nm"] },
  ];
  const pool = [...(recent.status === "OK" ? recent.items : []), ...(region.status === "OK" ? region.items : [])];
  const matched = name ? pool.filter((item) => JSON.stringify(item).includes(name)) : pool;
  const rows = projectFacts(matched.length ? matched : pool, columns);
  const briefs: AdviceBrief[] = [
    rows.length
      ? { tool: "농수산 도소매가", rows }
      : { tool: "농수산 도소매가", rows: [], gap: "품목 이름이 더 있어야 시세를 좁힐 수 있어요. 배추나 사과처럼 알려주실래요?" },
  ];
  if (/생필품|참가격/.test(text)) {
    const products = await load(PUBLIC_ENDPOINTS.necessityProduct, { pageNo: 1, numOfRows: 20 });
    const goods = projectFacts(products.status === "OK" ? products.items : [], [
      { key: "name", from: ["goodName"] },
      { key: "id", from: ["goodId"] },
      { key: "seller", from: ["entpName"] },
    ]);
    const firstId = goods[0]?.id;
    const priced = firstId
      ? await load(PUBLIC_ENDPOINTS.necessityPrice, { goodId: firstId, goodInspectDay: lastFriday(), pageNo: 1, numOfRows: 3 })
      : null;
    const priceRows = projectFacts(priced?.status === "OK" ? priced.items : [], [
      { key: "name", from: ["goodName"] },
      { key: "price", from: ["goodPrice"] },
      { key: "seller", from: ["entpName"] },
    ]);
    briefs.push(
      priceRows.length
        ? { tool: "생필품 가격", rows: priceRows }
        : { tool: "생필품 가격", rows: goods.slice(0, 3), gap: goods.length ? "조사 가격이 비어 있어요. 상품 이름을 더 구체적으로 말해 주실래요?" : "생필품 상품명이 필요해요." },
    );
  }
  return briefs;
}

function lastFriday(): string {
  const today = seoulDay();
  const weekday = new Date(`${today}T12:00:00+09:00`).getDay();
  return shiftYmd(-((weekday + 2) % 7)).replace(/-/g, "");
}

async function nutrition(text: string): Promise<AdviceBrief> {
  const name = words(text, /영양성분|영양정보|칼로리|열량|알려줘|얼마/g);
  if (name.length < 1) return { tool: "영양성분", rows: [], gap: "어떤 음식인지 이름을 알려주셔야 영양성분을 볼 수 있어요." };
  const fetched = await load(PUBLIC_ENDPOINTS.nutrition, { pageNo: 1, numOfRows: 5, type: "json", FOOD_NM_KR: name });
  return asBrief(
    "영양성분",
    rowsOrGap(fetched, [{ key: "name", from: ["FOOD_NM_KR", "DESC_KOR"] }, { key: "maker", from: ["MAKER_NM"] }, { key: "group", from: ["FOOD_CAT1_NM"] }], "그 음식 이름은 영양성분 자료에 안 보여요. 다른 이름으로 말씀해 주실래요?"),
  );
}

async function ev(text: string, coords: Coords): Promise<AdviceBrief> {
  const fetched = await load(PUBLIC_ENDPOINTS.evCharger, {
    pageNo: 1,
    numOfRows: 20,
    dataType: "JSON",
    zcode: codeOf(text, BUS_CITY, coords ? "" : "11") || undefined,
  });
  return asBrief(
    "전기차 충전소",
    rowsOrGap(fetched, [{ key: "name", from: ["statNm", "csNm"] }, { key: "address", from: ["addr"] }, { key: "hours", from: ["useTime"] }, { key: "phone", from: ["busiCall"] }], "이 조건의 충전소가 안 보여요. 시 이름을 알려주실래요?"),
  );
}

async function parking(text: string): Promise<AdviceBrief> {
  const token = regionToken(text);
  const fetched = await load(PUBLIC_ENDPOINTS.parking, { pageNo: 1, numOfRows: 20, type: "json", "cond[rdnmadr::LIKE]": token || undefined });
  return asBrief(
    "주차장",
    rowsOrGap(fetched, [{ key: "name", from: ["prkplceNm"] }, { key: "address", from: ["rdnmadr", "lnmadr"] }, { key: "fee", from: ["parkingchrgeInfo"] }, { key: "phone", from: ["phoneNumber"] }], "주차장 이름을 좁히려면 동네 이름이 필요해요."),
  );
}

async function bus(text: string): Promise<AdviceBrief> {
  const station = words(text, /버스|도착|언제|몇분|정류장|알려줘|어디/g);
  if (station.length < 2) return { tool: "버스 도착", rows: [], gap: "어느 정류장인지 이름을 알려주셔야 도착 정보를 볼 수 있어요." };
  const city = codeOf(text, BUS_CITY, "11");
  const stations = await load(PUBLIC_ENDPOINTS.busStation, { cityCode: city, nodeNm: station, pageNo: 1, numOfRows: 3, _type: "json" });
  const nodeId = cleanFactValue(stations.items[0]?.nodeid ?? stations.items[0]?.nodeId);
  if (!nodeId) return { tool: "버스 도착", rows: [], gap: "그 이름의 정류장이 안 보여요. 정류장 이름을 다시 말씀해 주실래요?" };
  const arrivals = await load(PUBLIC_ENDPOINTS.busArrival, { cityCode: city, nodeId, pageNo: 1, numOfRows: 5, _type: "json" });
  const stop = cleanFactValue(stations.items[0]?.nodenm ?? stations.items[0]?.nodeNm) || station;
  const packed = rowsOrGap(arrivals, [{ key: "route", from: ["routeno", "routeNo"] }, { key: "seconds", from: ["arrtime"] }, { key: "stops", from: ["arrprevstationcnt"] }], "지금 도착 예정 버스가 안 보여요.");
  if (Array.isArray(packed)) {
    return { tool: "버스 도착", rows: packed.map((row) => ({ ...row, name: row.route, stop })) };
  }
  return { tool: "버스 도착", rows: [], gap: packed.gap };
}

async function air(text: string): Promise<AdviceBrief> {
  const sido = AIR_SIDO.find((name) => text.includes(name)) ?? "";
  if (!sido) return { tool: "대기질", rows: [], gap: "어느 시·도 공기인지 알려주실래요? 서울, 부산처럼요." };
  const fetched = await load(PUBLIC_ENDPOINTS.air, { sidoName: sido, pageNo: 1, numOfRows: 5, returnType: "json", ver: "1.0" });
  return asBrief(
    "대기질",
    rowsOrGap(fetched, [{ key: "name", from: ["stationName"] }, { key: "pm10", from: ["pm10Value"] }, { key: "pm25", from: ["pm25Value"] }, { key: "sido", from: ["sidoName"] }], `${sido} 측정값이 지금 비어 있어요.`),
  );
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

async function weather(text: string, coords: Coords): Promise<AdviceBrief> {
  const grid = coords ? toGrid(coords.lat, coords.lng) : null;
  if (!grid && !/서울|날씨|기상|예보/.test(text)) {
    return { tool: "날씨", rows: [], gap: "어느 지역 날씨인지, 또는 위치를 알려주실래요?" };
  }
  const baseDate = seoulDay().replace(/-/g, "");
  const fetched = await load(PUBLIC_ENDPOINTS.weather, {
    pageNo: 1,
    numOfRows: 200,
    dataType: "JSON",
    base_date: baseDate,
    base_time: "0500",
    nx: grid?.nx ?? 60,
    ny: grid?.ny ?? 127,
  });
  const rows = projectFacts(fetched.status === "OK" ? fetched.items : [], [
    { key: "name", from: ["category"] },
    { key: "value", from: ["fcstValue"] },
    { key: "date", from: ["fcstDate"] },
    { key: "time", from: ["fcstTime"] },
  ], 12).filter((row) => ["TMP", "SKY", "POP", "PTY"].includes(row.name));
  if (!rows.length) return { tool: "날씨", rows: [], gap: fetched.status === "OK" ? "예보 값이 비어 있어요. 지역을 다시 말씀해 주실래요?" : "날씨 자료를 지금 열지 못했어요." };
  return { tool: "날씨", rows, gap: grid ? undefined : "위치 허용이 없어 서울 격자 기준이에요. 다른 지역이면 이름을 알려주세요." };
}

async function benefit(text: string): Promise<AdviceBrief> {
  const name = words(text, /보조금|지원금|복지혜택|복지|정부지원|정부혜택|알려줘|찾아줘|비교|맞춤|내/g);
  const fetched = await load(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 5, returnType: "JSON", "cond[서비스명::LIKE]": name || undefined });
  return asBrief(
    "정부 지원",
    rowsOrGap(fetched, [{ key: "name", from: ["서비스명", "svcNm"] }, { key: "summary", from: ["서비스목적요약", "지원내용"] }, { key: "who", from: ["지원대상"] }, { key: "org", from: ["소관기관명"] }, { key: "phone", from: ["전화문의"] }], "어떤 지원인지 한 단어만 더 알려주실래요?"),
  );
}

async function pill(text: string): Promise<AdviceBrief> {
  const name = words(text, /알약|낱알|이약|약모양|약이름|각인|뭐야|알려줘|찾아줘/g);
  if (name.length < 1) return { tool: "약 식별", rows: [], gap: "약 이름이나 알약에 적힌 글자를 알려주셔야 식별할 수 있어요." };
  const fetched = await load(PUBLIC_ENDPOINTS.pill, { pageNo: 1, numOfRows: 5, type: "json", item_name: name });
  return asBrief(
    "약 식별",
    rowsOrGap(fetched, [{ key: "name", from: ["ITEM_NAME", "itemName"] }, { key: "maker", from: ["ENTP_NAME", "entpName"] }, { key: "shape", from: ["CHART", "DRUG_SHAPE"] }, { key: "color", from: ["COLOR_CLASS1"] }, { key: "print", from: ["PRINT_FRONT"] }], "그 이름과 맞는 약이 안 보여요. 포장 이름을 다시 알려주실래요?"),
  );
}

async function drug(text: string): Promise<AdviceBrief> {
  const name = words(text, /약|효능|복용법|복용|부작용|주의사항|e약|알려줘/g);
  if (name.length < 1) return { tool: "약 정보", rows: [], gap: "어떤 약인지 제품 이름을 알려주실래요?" };
  const fetched = await load(PUBLIC_ENDPOINTS.easyDrug, { pageNo: 1, numOfRows: 3, type: "json", itemName: name });
  return asBrief(
    "약 정보",
    rowsOrGap(fetched, [{ key: "name", from: ["itemName", "ITEM_NAME"] }, { key: "maker", from: ["entpName"] }, { key: "effect", from: ["efcyQesitm"] }, { key: "how", from: ["useMethodQesitm"] }], "그 약은 일반약 개요에 안 보여요. 제품명을 다시 말씀해 주실래요?"),
  );
}

async function business(text: string): Promise<AdviceBrief> {
  const number = (text.match(/\d[\d-]{8,12}\d/)?.[0] ?? "").replace(/\D/g, "");
  if (number.length !== 10) return { tool: "사업자", rows: [], gap: "사업자등록번호 10자리가 있으면 상태와 진위를 확인해 드릴게요." };
  const fetched = await load(PUBLIC_ENDPOINTS.businessStatus, { returnType: "JSON" }, { method: "POST", body: { b_no: [number] } });
  return asBrief(
    "사업자",
    rowsOrGap(fetched, [{ key: "name", from: ["b_no"] }, { key: "status", from: ["b_stt"] }, { key: "tax", from: ["tax_type"] }], "그 번호로는 상태가 안 나와요. 숫자를 다시 확인해 주실래요?"),
  );
}

async function nonpay(text: string): Promise<AdviceBrief> {
  const name = words(text, /비급여|병원비|진료비|비교|알려줘|맞춤|정부|지원금|보험료|내/g);
  if (name.length < 2) return { tool: "비급여 진료비", rows: [], gap: "어떤 진료 항목인지 알려주시면 병원별 금액을 찾아볼게요. 예를 들면 MRI예요." };
  const codes = await load(PUBLIC_ENDPOINTS.nonpayCode, { pageNo: 1, numOfRows: 15 }, { keyName: "ServiceKey" });
  const matched = codes.items.filter((item) => JSON.stringify(item).includes(name));
  const itemCd = cleanFactValue((matched[0] ?? codes.items[0])?.npayCd ?? (matched[0] ?? codes.items[0])?.itemCd);
  if (!itemCd) return { tool: "비급여 진료비", rows: [], gap: "그 진료명과 맞는 비급여 코드가 안 보여요. 항목 이름을 다시 말씀해 주실래요?" };
  const hospitals = await load(
    PUBLIC_ENDPOINTS.nonpayHosp,
    { pageNo: 1, numOfRows: 5, itemCd, sidoCd: codeOf(text, HIRA, "110000"), searchWrd: name },
    { keyName: "ServiceKey" },
  );
  return asBrief(
    "비급여 진료비",
    rowsOrGap(hospitals, [{ key: "name", from: ["yadmNm", "npayKorNm"] }, { key: "item", from: ["npayKorNm"] }, { key: "price", from: ["curAmt", "maxPrc"] }, { key: "area", from: ["sgguCdNm", "sidoCdNm"] }], "병원별 금액이 안 보여요. 병원 이름이나 지역을 더해 주실래요?"),
  );
}

async function indemnity(text: string): Promise<AdviceBrief> {
  const age = text.match(/(\d{1,2})\s*세/)?.[1];
  const fetched = await load(PUBLIC_ENDPOINTS.indemnity, { pageNo: 1, numOfRows: 5, resultType: "json", age });
  const packed = rowsOrGap(fetched, [{ key: "name", from: ["prdNm", "ptrn"] }, { key: "company", from: ["cmpyNm"] }, { key: "cover", from: ["mog"] }, { key: "age", from: ["age"] }, { key: "male", from: ["mlInsRt"] }, { key: "female", from: ["fmlInsRt"] }], "실손 기준 보험료가 지금 비어 있어요.");
  if (!Array.isArray(packed)) return { tool: "실손보험", rows: [], gap: packed.gap };
  return { tool: "실손보험", rows: packed, gap: age ? undefined : "나이를 알려주시면 그 연령 기준으로 다시 좁혀 볼게요." };
}

async function autoInsurance(text: string): Promise<AdviceBrief> {
  const month = yearMonth(-3);
  const victim = /피해자/.test(text);
  const loss = /손해|사고/.test(text);
  const endpoint = victim ? PUBLIC_ENDPOINTS.autoVictim : loss ? PUBLIC_ENDPOINTS.autoLoss : PUBLIC_ENDPOINTS.autoContract;
  const fetched = await load(endpoint, victim
    ? { pageNo: 1, numOfRows: 5, resultType: "json", likeAtmbAcdnCnlsYm: month }
    : { pageNo: 1, numOfRows: 5, resultType: "json", likeIsuCmpyOfrYm: month });
  return asBrief(
    victim ? "자동차보험 피해자" : loss ? "자동차보험 손해" : "자동차보험 계약",
    rowsOrGap(fetched, [{ key: "name", from: ["isuItmsNm", "dthInjClsfNm", "mogClsfNm"] }, { key: "sex", from: ["sexNm"] }, { key: "age", from: ["aggr"] }, { key: "count", from: ["insuJoinCnt", "psnCnt"] }, { key: "car", from: ["kncrNm"] }], "그 달의 자동차보험 통계가 비어 있어요."),
  );
}

const READERS: Record<PublicKind, (text: string, coords: Coords) => Promise<AdviceBrief | AdviceBrief[]>> = {
  tourism,
  apt,
  kiosk,
  farmPrice: (text) => prices(text),
  necessity: (text) => prices(text),
  nutrition,
  ev,
  parking: (text) => parking(text),
  bus,
  air,
  weather,
  benefit,
  pill,
  drug,
  business,
  nonpay,
  indemnity,
  auto: autoInsurance,
};

export async function gatherAdviceBriefs(text: string, coords: Coords): Promise<AdviceBrief[]> {
  const selected = publicKinds(text).slice(0, 3);
  const wantsPrice = selected.some((kind) => kind === "farmPrice" || kind === "necessity");
  const rest = selected.filter((kind) => kind !== "farmPrice" && kind !== "necessity");
  const jobs: Promise<AdviceBrief | AdviceBrief[]>[] = [places(text, coords)];
  if (wantsPrice) jobs.push(prices(text));
  for (const kind of rest) jobs.push(READERS[kind](text, coords));
  const settled = await Promise.all(jobs.map(async (job) => {
    try {
      const packed = await job;
      return Array.isArray(packed) ? packed : [packed];
    } catch {
      return [{ tool: "자료", rows: [], gap: "그 자료는 지금 잠깐 멈춰 있어요. 다른 말로 다시 물어봐 주실래요?" }];
    }
  }));
  const briefs = settled.flat();
  const seen = new Set<string>();
  return briefs.filter((brief) => {
    const key = `${brief.tool}:${brief.gap ?? ""}:${brief.rows.map((row) => row.name || row.route).join("|")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return brief.rows.length > 0 || Boolean(brief.gap);
  });
}
