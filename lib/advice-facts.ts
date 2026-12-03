import { fetchDataGoKr, PUBLIC_ENDPOINTS, type PublicFetchResult } from "@/lib/data-go-kr";
import { evCode, hiraCode, matchesArea, type AdviceArea } from "@/lib/geo";
import { classifyPlaceQueries, findPlaces, type PlaceKind } from "@/lib/pharmacy";
import { publicKinds, type PublicKind } from "@/lib/public-data";
import { cleanFactValue, projectFacts } from "@/lib/public-sanitize";
import { seoulDay } from "@/lib/seoul-time";

export type AdviceBrief = {
  tool: string;
  rows: Record<string, string>[];
  gap?: string;
  note?: string;
};

type AdviceHistory = { role: "user" | "assistant"; text: string }[];

type Coords = AdviceArea | null;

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

const PRODUCE = /사과|아오리|부사|홍로|감홍|양광|배추|양파|마늘|감자|고구마|토마토|오이|호박|대파|상추|시금치|딸기|포도|감귤|귤|수박|참외|복숭아|자두|쌀|계란|달걀|닭고기|돼지고기|소고기|고등어|갈치|오징어|명태/;
const PRODUCE_STEMS = ["사과", "배추", "양파", "마늘", "감자", "고구마", "토마토", "오이", "호박", "대파", "상추", "시금치", "딸기", "포도", "감귤", "귤", "수박", "참외", "복숭아", "자두", "쌀", "계란", "달걀", "닭고기", "돼지고기", "소고기", "고등어", "갈치", "오징어", "명태"];
const VARIETY_PARENT: Record<string, string> = {
  아오리: "사과",
  아오리사과: "사과",
  부사: "사과",
  홍로: "사과",
  감홍: "사과",
  양광: "사과",
  신고: "배",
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

export function prepareAdviceQuery(text: string, history: AdviceHistory = []): { query: string; silence: boolean } {
  const lastAnswer = [...history].reverse().find((turn) => turn.role === "assistant")?.text ?? "";
  const alreadyAsked = /[?？]|까요|주실래요|말씀해|알려주세|궁금하신가요/.test(lastAnswer);
  const giveUp = /그냥|아무거나|아무\s*거나|전체|상관없|대충|몰라/.test(text);
  const hasTopic = /주차장|충전|약국|응급실|병원|비급여|시세|농산|생필품/.test(text);
  const areaFix = !hasTopic && /인데|으로|에서|여기|지역/.test(text);
  const silence = alreadyAsked || giveUp || areaFix;
  if (!silence) return { query: text, silence: false };
  const prior = history
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.text)
    .join(" ");
  return { query: `${prior} ${text}`.replace(/\s+/g, " ").trim() || text, silence: true };
}

function advicePlaceKinds(text: string): PlaceKind[] {
  const kinds = classifyPlaceQueries(text);
  if (/약국/.test(text) && !kinds.includes("pharmacy")) kinds.push("pharmacy");
  if (/응급실|응급\s*의료/.test(text) && !kinds.includes("emergency")) kinds.push("emergency");
  if (/(병원|의원)/.test(text) && !/병원비|진료비|비급여/.test(text) && !kinds.includes("hospital")) kinds.push("hospital");
  return kinds;
}

function adviceKinds(text: string): PublicKind[] {
  const kinds = publicKinds(text);
  if (PRODUCE.test(text.replace(/\s/g, "")) && !kinds.includes("farmPrice")) kinds.unshift("farmPrice");
  return kinds.slice(0, 3);
}

function itemPhrase(text: string): string {
  return text
    .replace(/\d+\s*(?:kg|KG|키로그램|킬로그램|키로|킬로|그램|g|개|박스|포기|근|팩)/g, " ")
    .replace(/도매가|도매|소매가|소매|농수산물|농산물|농수산|생필품|참가격|가격|시세|알려\s*줘|찾아\s*줘|얼마|비교|장바구니|오늘|그냥|아무거나|전체|품종|용량|산지|예산|기준|상품|평균|등락/g, " ")
    .replace(/[?.!·,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stemsOf(phrase: string): string[] {
  const compact = phrase.replace(/\s/g, "");
  if (!compact) return [];
  const found = [phrase.trim()];
  for (const stem of PRODUCE_STEMS) {
    if (compact.includes(stem) && compact !== stem) found.push(stem);
  }
  for (const [variety, parent] of Object.entries(VARIETY_PARENT)) {
    if (compact.includes(variety)) found.push(parent);
  }
  return [...new Set(found.filter(Boolean))];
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
  const kinds = advicePlaceKinds(text);
  if (!kinds.length) return [];
  if (!coords) {
    return kinds.map((kind) => ({ tool: PLACE_LABEL[kind], rows: [], note: `${PLACE_LABEL[kind]}은 현재 위치 좌표가 있어야 가까운 순서로 열 수 있어요.` }));
  }
  const holiday = /휴일|공휴/.test(text);
  const searches = await Promise.all(kinds.map((kind) => findPlaces(kind, coords.lat, coords.lng, { holiday })));
  return kinds.map((kind, index) => {
    const search = searches[index];
    if (!search || search.status !== "OK") {
      return { tool: PLACE_LABEL[kind], rows: [], note: `${PLACE_LABEL[kind]} 자료를 지금 열지 못했어요.` };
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
      .filter((row) => matchesArea(`${row.address ?? ""} ${row.name}`, coords.sigungu))
      .slice(0, 5);
    const where = coords.label || coords.sigungu;
    return rows.length
      ? { tool: PLACE_LABEL[kind], rows }
      : { tool: PLACE_LABEL[kind], rows: [], note: where ? `${where}에서 ${PLACE_LABEL[kind]}이 조회되지 않았어요.` : `${PLACE_LABEL[kind]} 목록이 비어 있어요.` };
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
    rowsOrGap(fetched, [{ key: "name", from: ["title"] }, { key: "address", from: ["addr1"] }, { key: "phone", from: ["tel"] }], "그 단어로는 관광 정보가 안 나와요."),
  );
}

async function apt(text: string): Promise<AdviceBrief> {
  const compact = text.replace(/\s/g, "");
  const code = Object.keys(LAWD)
    .sort((a, b) => b.length - a.length)
    .map((key) => (compact.includes(key) ? LAWD[key] : ""))
    .find(Boolean);
  const lawd = code || "11680";
  const month = shiftYmd(-32).replace(/-/g, "").slice(0, 6);
  const fetched = await load(PUBLIC_ENDPOINTS.aptTrade, { LAWD_CD: lawd, DEAL_YMD: month, pageNo: 1, numOfRows: 8 });
  const brief = asBrief(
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
      "그 달에는 거래 자료가 안 보여요.",
    ),
  );
  return code ? brief : { ...brief, note: "구를 지정하지 않아 강남구 최근 실거래를 먼저 보여드려요." };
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
      "그 지역 발급기가 안 보여요.",
    ),
  );
}

function tagSide(items: Record<string, unknown>[], side: string): Record<string, unknown>[] {
  return items.map((item) => ({ ...item, _side: side }));
}

function preferQuoted(rows: Record<string, string>[]): Record<string, string>[] {
  const ten = rows.filter((row) => /10/.test(row.unit ?? "") && /kg|키로/i.test(row.unit ?? ""));
  return (ten.length ? ten : rows).slice(0, 6);
}

async function prices(text: string): Promise<AdviceBrief[]> {
  const phrase = itemPhrase(text);
  const stems = stemsOf(phrase);
  const sgg = codeOf(text, KAMIS, "1101");
  const range = { "cond[exmn_ymd::GTE]": shiftYmd(-7), "cond[exmn_ymd::LTE]": shiftYmd(-1) };
  const [wholesale, retail, regionWholesale, regionRetail] = await Promise.all([
    load(PUBLIC_ENDPOINTS.recentPrice, { pageNo: 1, numOfRows: 30, returnType: "JSON", "cond[se_cd::EQ]": "02" }),
    load(PUBLIC_ENDPOINTS.recentPrice, { pageNo: 1, numOfRows: 30, returnType: "JSON", "cond[se_cd::EQ]": "01" }),
    load(PUBLIC_ENDPOINTS.regionPrice, { pageNo: 1, numOfRows: 15, returnType: "JSON", "cond[se_cd::EQ]": "02", "cond[sgg_cd::EQ]": sgg, ...range }),
    load(PUBLIC_ENDPOINTS.regionPrice, { pageNo: 1, numOfRows: 15, returnType: "JSON", "cond[se_cd::EQ]": "01", "cond[sgg_cd::EQ]": sgg, ...range }),
  ]);
  const columns = [
    { key: "name", from: ["item_nm", "itemNm", "goodName", "품목명", "prdlstNm"] },
    { key: "variety", from: ["vrty_nm", "kindName", "grd_nm"] },
    { key: "price", from: ["exam_avg_prc", "avg_prc", "prc", "조사일평균가격"] },
    { key: "unit", from: ["unit", "unit_nm"] },
    { key: "change", from: ["fluc_rt", "flucRt", "prc_fluc_rt", "diff_prc", "day_diff", "등락률", "등락폭"] },
    { key: "side", from: ["_side"] },
    { key: "market", from: ["sgg_nm", "market_nm"] },
  ];
  const pool = [
    ...tagSide(wholesale.status === "OK" ? wholesale.items : [], "도매"),
    ...tagSide(retail.status === "OK" ? retail.items : [], "소매"),
    ...tagSide(regionWholesale.status === "OK" ? regionWholesale.items : [], "도매"),
    ...tagSide(regionRetail.status === "OK" ? regionRetail.items : [], "소매"),
  ];
  let chosen = "";
  let broadenedFrom = "";
  let rows: Record<string, string>[] = [];
  for (const stem of stems) {
    const matched = pool.filter((item) => JSON.stringify(item).includes(stem));
    const next = preferQuoted(projectFacts(matched, columns, 12));
    if (!next.length) continue;
    chosen = stem;
    if (stem !== stems[0]) broadenedFrom = stems[0];
    rows = next;
    break;
  }
  if (!rows.length) {
    rows = preferQuoted(projectFacts(pool, columns, 12));
    if (stems[0]) broadenedFrom = stems[0];
  }
  const note = broadenedFrom
    ? `${broadenedFrom} 단독 시세는 현재 집계 전이라 일반 ${chosen || "품목"} 기준 시세를 먼저 안내해 드립니다.`
    : undefined;
  const briefs: AdviceBrief[] = [{ tool: "농수산 도소매가", rows, note }];
  if (/생필품|참가격/.test(text)) {
    const products = await load(PUBLIC_ENDPOINTS.necessityProduct, { pageNo: 1, numOfRows: 20 });
    const goods = projectFacts(products.status === "OK" ? products.items : [], [
      { key: "name", from: ["goodName"] },
      { key: "id", from: ["goodId"] },
      { key: "seller", from: ["entpName"] },
    ]);
    const wanted = stems[0] ? goods.filter((item) => item.name.includes(stems[0])) : [];
    const picked = (wanted.length ? wanted : goods).slice(0, 3);
    const firstId = picked[0]?.id;
    const priced = firstId
      ? await load(PUBLIC_ENDPOINTS.necessityPrice, { goodId: firstId, goodInspectDay: lastFriday(), pageNo: 1, numOfRows: 3 })
      : null;
    const priceRows = projectFacts(priced?.status === "OK" ? priced.items : [], [
      { key: "name", from: ["goodName"] },
      { key: "price", from: ["goodPrice"] },
      { key: "seller", from: ["entpName"] },
    ]);
    const narrowed = Boolean(stems[0] && wanted.length === 0 && goods.length);
    briefs.push({
      tool: "생필품 가격",
      rows: priceRows.length ? priceRows : picked,
      note: narrowed ? `${stems[0]} 단독 가격은 현재 집계 전이라 생필품 목록을 먼저 안내해 드립니다.` : undefined,
    });
  }
  return briefs.filter((brief) => brief.rows.length > 0 || Boolean(brief.note));
}

function lastFriday(): string {
  const today = seoulDay();
  const weekday = new Date(`${today}T12:00:00+09:00`).getDay();
  return shiftYmd(-((weekday + 2) % 7)).replace(/-/g, "");
}

async function nutrition(text: string): Promise<AdviceBrief> {
  const phrase = itemPhrase(words(text, /영양성분|영양정보|칼로리|열량|알려줘|얼마/g));
  const stems = stemsOf(phrase);
  const tries = stems.length ? stems : [""];
  let fetched = await load(PUBLIC_ENDPOINTS.nutrition, { pageNo: 1, numOfRows: 5, type: "json", FOOD_NM_KR: tries[0] || undefined });
  let note: string | undefined;
  if (fetched.status === "OK" && fetched.items.length === 0) {
    for (const stem of tries.slice(1)) {
      const again = await load(PUBLIC_ENDPOINTS.nutrition, { pageNo: 1, numOfRows: 5, type: "json", FOOD_NM_KR: stem });
      if (again.status === "OK" && again.items.length) {
        fetched = again;
        note = `${tries[0]} 단독 자료는 현재 집계 전이라 일반 ${stem} 기준으로 먼저 안내해 드립니다.`;
        break;
      }
    }
  }
  const brief = asBrief(
    "영양성분",
    rowsOrGap(fetched, [{ key: "name", from: ["FOOD_NM_KR", "DESC_KOR"] }, { key: "maker", from: ["MAKER_NM"] }, { key: "group", from: ["FOOD_CAT1_NM"] }], "그 음식 이름은 영양성분 자료에 아직 없습니다."),
  );
  return note ? { ...brief, note, gap: brief.rows.length ? undefined : brief.gap } : brief;
}

async function ev(text: string, coords: Coords): Promise<AdviceBrief> {
  const zcode = evCode(coords?.sido ?? "") || codeOf(text, BUS_CITY, "");
  const fetched = await load(PUBLIC_ENDPOINTS.evCharger, {
    pageNo: 1,
    numOfRows: 80,
    dataType: "JSON",
    zcode: zcode || undefined,
  });
  const items = coords?.sigungu ? fetched.items.filter((item) => matchesArea(JSON.stringify(item), coords.sigungu)) : fetched.items;
  const brief = asBrief(
    "전기차 충전소",
    rowsOrGap({ ...fetched, items }, [{ key: "name", from: ["statNm", "csNm"] }, { key: "address", from: ["addr"] }, { key: "hours", from: ["useTime"] }, { key: "phone", from: ["busiCall"] }], "이 지역 충전소가 조회되지 않았어요."),
  );
  return coords?.label && !brief.rows.length ? { ...brief, note: `${coords.label} 충전소가 조회되지 않았어요.` } : brief;
}

async function parking(text: string, coords: Coords): Promise<AdviceBrief> {
  const token = coords?.sigungu || regionToken(text);
  const fetched = await load(PUBLIC_ENDPOINTS.parking, { pageNo: 1, numOfRows: 40, type: "json", "cond[rdnmadr::LIKE]": token || undefined });
  const items = token ? fetched.items.filter((item) => matchesArea(JSON.stringify(item), token)) : fetched.items;
  const where = coords?.label || token;
  const brief = asBrief(
    "주차장",
    rowsOrGap({ ...fetched, items }, [{ key: "name", from: ["prkplceNm"] }, { key: "address", from: ["rdnmadr", "lnmadr"] }, { key: "fee", from: ["parkingchrgeInfo"] }, { key: "phone", from: ["phoneNumber"] }], where ? `${where} 주차장이 조회되지 않았어요.` : "주차장 목록이 비어 있어요."),
  );
  return where && !brief.rows.length ? { ...brief, note: `${where} 주차장이 조회되지 않았어요.` } : brief;
}

async function bus(text: string): Promise<AdviceBrief> {
  const spoken = words(text, /버스|도착|언제|몇분|정류장|알려줘|어디/g);
  const station = spoken.length >= 2 ? spoken : "서울역";
  const assumedStop = spoken.length < 2;
  const city = codeOf(text, BUS_CITY, "11");
  const stations = await load(PUBLIC_ENDPOINTS.busStation, { cityCode: city, nodeNm: station, pageNo: 1, numOfRows: 3, _type: "json" });
  const nodeId = cleanFactValue(stations.items[0]?.nodeid ?? stations.items[0]?.nodeId);
  if (!nodeId && station !== "서울역") {
    const again = await load(PUBLIC_ENDPOINTS.busStation, { cityCode: city, nodeNm: "서울역", pageNo: 1, numOfRows: 3, _type: "json" });
    const fallbackId = cleanFactValue(again.items[0]?.nodeid ?? again.items[0]?.nodeId);
    if (fallbackId) {
      const arrivals = await load(PUBLIC_ENDPOINTS.busArrival, { cityCode: city, nodeId: fallbackId, pageNo: 1, numOfRows: 5, _type: "json" });
      const packed = rowsOrGap(arrivals, [{ key: "route", from: ["routeno", "routeNo"] }, { key: "seconds", from: ["arrtime"] }, { key: "stops", from: ["arrprevstationcnt"] }], "지금 도착 예정 버스가 안 보여요.");
      const stop = cleanFactValue(again.items[0]?.nodenm ?? again.items[0]?.nodeNm) || "서울역";
      return {
        tool: "버스 도착",
        rows: Array.isArray(packed) ? packed.map((row) => ({ ...row, name: row.route, stop })) : [],
        note: `${station} 정류장은 집계 전이라 서울역 도착 정보를 먼저 안내해 드립니다.`,
      };
    }
  }
  if (!nodeId) return { tool: "버스 도착", rows: [], note: "정류장 도착 정보가 비어 있어요." };
  const arrivals = await load(PUBLIC_ENDPOINTS.busArrival, { cityCode: city, nodeId, pageNo: 1, numOfRows: 5, _type: "json" });
  const stop = cleanFactValue(stations.items[0]?.nodenm ?? stations.items[0]?.nodeNm) || station;
  const packed = rowsOrGap(arrivals, [{ key: "route", from: ["routeno", "routeNo"] }, { key: "seconds", from: ["arrtime"] }, { key: "stops", from: ["arrprevstationcnt"] }], "지금 도착 예정 버스가 안 보여요.");
  if (Array.isArray(packed)) {
    return {
      tool: "버스 도착",
      rows: packed.map((row) => ({ ...row, name: row.route, stop })),
      note: assumedStop ? "정류장을 지정하지 않아 서울역 도착 정보를 먼저 보여드려요." : undefined,
    };
  }
  return { tool: "버스 도착", rows: [], note: packed.gap };
}

async function air(text: string): Promise<AdviceBrief> {
  const sido = AIR_SIDO.find((name) => text.includes(name)) ?? "서울";
  const assumedSido = !AIR_SIDO.some((name) => text.includes(name));
  const fetched = await load(PUBLIC_ENDPOINTS.air, { sidoName: sido, pageNo: 1, numOfRows: 5, returnType: "json", ver: "1.0" });
  const brief = asBrief(
    "대기질",
    rowsOrGap(fetched, [{ key: "name", from: ["stationName"] }, { key: "pm10", from: ["pm10Value"] }, { key: "pm25", from: ["pm25Value"] }, { key: "sido", from: ["sidoName"] }], `${sido} 측정값이 지금 비어 있어요.`),
  );
  return assumedSido ? { ...brief, note: "시·도를 지정하지 않아 서울 측정값을 먼저 보여드려요." } : brief;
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
  if (!rows.length) return { tool: "날씨", rows: [], note: fetched.status === "OK" ? "예보 값이 비어 있어요." : "날씨 자료를 지금 열지 못했어요." };
  return { tool: "날씨", rows, note: grid ? undefined : "위치 허용이 없어 서울 격자 기준으로 먼저 보여드려요." };
}

async function benefit(text: string): Promise<AdviceBrief> {
  const name = words(text, /보조금|지원금|복지혜택|복지|정부지원|정부혜택|알려줘|찾아줘|비교|맞춤|내/g);
  const fetched = await load(PUBLIC_ENDPOINTS.benefit, { page: 1, perPage: 5, returnType: "JSON", "cond[서비스명::LIKE]": name || undefined });
  return asBrief(
    "정부 지원",
    rowsOrGap(fetched, [{ key: "name", from: ["서비스명", "svcNm"] }, { key: "summary", from: ["서비스목적요약", "지원내용"] }, { key: "who", from: ["지원대상"] }, { key: "org", from: ["소관기관명"] }, { key: "phone", from: ["전화문의"] }], "지원 서비스 목록이 비어 있어요."),
  );
}

async function pill(text: string): Promise<AdviceBrief> {
  const name = words(text, /알약|낱알|이약|약모양|약이름|각인|뭐야|알려줘|찾아줘/g);
  const fetched = await load(PUBLIC_ENDPOINTS.pill, { pageNo: 1, numOfRows: 5, type: "json", item_name: name || undefined });
  return asBrief(
    "약 식별",
    rowsOrGap(fetched, [{ key: "name", from: ["ITEM_NAME", "itemName"] }, { key: "maker", from: ["ENTP_NAME", "entpName"] }, { key: "shape", from: ["CHART", "DRUG_SHAPE"] }, { key: "color", from: ["COLOR_CLASS1"] }, { key: "print", from: ["PRINT_FRONT"] }], "그 이름과 맞는 약이 아직 없습니다."),
  );
}

async function drug(text: string): Promise<AdviceBrief> {
  const name = words(text, /약|효능|복용법|복용|부작용|주의사항|e약|알려줘/g);
  const fetched = await load(PUBLIC_ENDPOINTS.easyDrug, { pageNo: 1, numOfRows: 3, type: "json", itemName: name || undefined });
  return asBrief(
    "약 정보",
    rowsOrGap(fetched, [{ key: "name", from: ["itemName", "ITEM_NAME"] }, { key: "maker", from: ["entpName"] }, { key: "effect", from: ["efcyQesitm"] }, { key: "how", from: ["useMethodQesitm"] }], "그 약은 일반약 개요에 아직 없습니다."),
  );
}

async function business(text: string): Promise<AdviceBrief> {
  const number = (text.match(/\d[\d-]{8,12}\d/)?.[0] ?? "").replace(/\D/g, "");
  if (number.length !== 10) return { tool: "사업자", rows: [], note: "사업자등록번호 10자리가 없어 상태 조회는 열지 않았어요." };
  const fetched = await load(PUBLIC_ENDPOINTS.businessStatus, { returnType: "JSON" }, { method: "POST", body: { b_no: [number] } });
  return asBrief(
    "사업자",
    rowsOrGap(fetched, [{ key: "name", from: ["b_no"] }, { key: "status", from: ["b_stt"] }, { key: "tax", from: ["tax_type"] }], "그 번호로는 상태가 안 나와요."),
  );
}

async function nonpay(text: string, coords: Coords): Promise<AdviceBrief> {
  const name = words(text, /비급여|병원비|진료비|비교|알려줘|맞춤|정부|지원금|보험료|내/g);
  const codes = await load(PUBLIC_ENDPOINTS.nonpayCode, { pageNo: 1, numOfRows: 15 }, { keyName: "ServiceKey" });
  const matched = name.length >= 2 ? codes.items.filter((item) => JSON.stringify(item).includes(name)) : [];
  const chosen = matched.length ? matched : codes.items;
  const itemCd = cleanFactValue(chosen[0]?.npayCd ?? chosen[0]?.itemCd);
  if (!itemCd) {
    return asBrief(
      "비급여 진료비",
      rowsOrGap(codes, [{ key: "name", from: ["npayKorNm", "npayCdNm"] }, { key: "code", from: ["npayCd", "itemCd"] }], "비급여 코드 목록이 비어 있어요."),
    );
  }
  const hospitals = await load(
    PUBLIC_ENDPOINTS.nonpayHosp,
    { pageNo: 1, numOfRows: 15, itemCd, sidoCd: hiraCode(coords?.sido ?? "") || codeOf(text, HIRA, coords?.sido ? "" : "110000") || undefined, searchWrd: name || coords?.sigungu || undefined },
    { keyName: "ServiceKey" },
  );
  const items = coords?.sigungu ? hospitals.items.filter((item) => matchesArea(JSON.stringify(item), coords.sigungu)) : hospitals.items;
  const brief = asBrief(
    "비급여 진료비",
    rowsOrGap({ ...hospitals, items }, [{ key: "name", from: ["yadmNm", "npayKorNm"] }, { key: "item", from: ["npayKorNm"] }, { key: "price", from: ["curAmt", "maxPrc"] }, { key: "area", from: ["sgguCdNm", "sidoCdNm"] }], "병원별 금액이 안 보여요."),
  );
  return coords?.label && !brief.rows.length ? { ...brief, note: `${coords.label} 비급여 금액이 조회되지 않았어요.` } : brief;
}

async function indemnity(text: string): Promise<AdviceBrief> {
  const age = text.match(/(\d{1,2})\s*세/)?.[1];
  const fetched = await load(PUBLIC_ENDPOINTS.indemnity, { pageNo: 1, numOfRows: 5, resultType: "json", age });
  const packed = rowsOrGap(fetched, [{ key: "name", from: ["prdNm", "ptrn"] }, { key: "company", from: ["cmpyNm"] }, { key: "cover", from: ["mog"] }, { key: "age", from: ["age"] }, { key: "male", from: ["mlInsRt"] }, { key: "female", from: ["fmlInsRt"] }], "실손 기준 보험료가 지금 비어 있어요.");
  if (!Array.isArray(packed)) return { tool: "실손보험", rows: [], note: packed.gap };
  return { tool: "실손보험", rows: packed, note: age ? undefined : "나이를 지정하지 않아 조회된 연령 구간을 먼저 보여드려요." };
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
  parking,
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

function calm(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const next = text
    .replace(/알려주실래요\??/g, "않은 상태입니다.")
    .replace(/말씀해 주실래요\??/g, "않은 상태입니다.")
    .replace(/주실래요\??/g, "않은 상태입니다.")
    .replace(/[?？]/g, ".")
    .replace(/\s+/g, " ")
    .trim();
  return next || undefined;
}

const PROGRESS_ONLY = /찾아\s*드릴게|알아보(?:고|는)\s*있|확인(?:해|했)|바로\s*찾|조회해\s*볼|알려\s*드릴게|위치를\s*확인/;

export function ensureFinalAnswer(body: string, briefs: AdviceBrief[], label: string): string {
  const trimmed = body.replace(/\s+/g, " ").trim();
  const names = briefs.flatMap((brief) => brief.rows.map((row) => row.name)).filter((name) => name.length >= 2);
  const hasPlace = names.some((name) => trimmed.includes(name.slice(0, Math.min(6, name.length))));
  if (!PROGRESS_ONLY.test(trimmed) || hasPlace) return body;
  const chunks = briefs
    .filter((brief) => brief.rows.length > 0)
    .map((brief) => {
      const lines = brief.rows.slice(0, 4).map((row) => {
        const extra = [row.address, row.fee || row.price, row.phone, row.open].filter(Boolean).join(" · ");
        return extra ? `${row.name} — ${extra}` : row.name;
      });
      return `${brief.tool}: ${lines.join("\n")}`;
    });
  if (!chunks.length) {
    return label ? `${label}에서는 지금 조건에 맞는 장소를 찾지 못했어요.` : "지금 조건에 맞는 장소를 찾지 못했어요.";
  }
  const head = label ? `${label} 기준으로 찾아봤어요.` : "찾아봤어요.";
  return `${head}\n${chunks.join("\n")}`;
}

export async function gatherAdviceBriefs(text: string, coords: Coords, silence = false): Promise<AdviceBrief[]> {
  const selected = adviceKinds(text);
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
      return [{ tool: "자료", rows: [], note: "그 자료는 지금 잠깐 멈춰 있어요." }];
    }
  }));
  const seen = new Set<string>();
  return settled.flat().flatMap((brief) => {
    const next = { ...brief, gap: silence ? undefined : calm(brief.gap), note: calm(brief.note) };
    if (!next.rows.length && !next.note && !next.gap) return [];
    const key = `${next.tool}:${next.note ?? ""}:${next.gap ?? ""}:${next.rows.map((row) => row.name || row.route).join("|")}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [next];
  });
}
