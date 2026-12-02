import type { SolveAction, SolveResult } from "@/lib/types";

export type PlaceKind = "pharmacy" | "hospital" | "emergency";

export type Place = {
  name: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  open: boolean;
  hoursLabel: string;
};

export type PlaceSearchResult = {
  status: "OK" | "NO_KEY" | "ERROR" | "EMPTY";
  places: Place[];
};

const ENDPOINTS: Record<PlaceKind, string> = {
  pharmacy: "https://apis.data.go.kr/B552657/ErmctInsttInfoInqireService/getParmacyLcinfoInqire",
  hospital: "https://apis.data.go.kr/B552657/HsptlAsortInfoInqireService/getHsptlMdcncLcinfoInqire",
  emergency: "https://apis.data.go.kr/B552657/ErmctInfoInqireService/getEgytLcinfoInqire",
};

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function classifyPlaceQuery(text: string): PlaceKind | null {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  if (/응급실|응급\s*의료/.test(normalized)) return "emergency";
  const placeCue = /찾아|찾을|찾자|근처|주변|어디|가까운|지금|야간|심야|휴일|공휴|영업|문\s*연|문\s*열/;
  if (/약국/.test(normalized) && placeCue.test(normalized)) return "pharmacy";
  if (/(병원|의원|진료)/.test(normalized) && placeCue.test(normalized)) return "hospital";
  return null;
}

export function isPurePlaceQuery(text: string, kind: PlaceKind | null): boolean {
  if (!kind) return false;
  return text.replace(/\s/g, "").length <= 40;
}

function seoulClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(read("hour"));
  const minute = Number(read("minute"));
  return {
    index: WEEKDAY_INDEX[read("weekday")] ?? 1,
    minutes: (Number.isFinite(hour) ? hour % 24 : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
  };
}

function toMinutes(value: unknown): number | null {
  if (value == null) return null;
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return null;
  const padded = digits.padStart(4, "0").slice(-4);
  const hour = Number(padded.slice(0, 2));
  const minute = Number(padded.slice(2));
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function formatMinutes(total: number): string {
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function distanceMeters(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const earth = 6371000;
  const dLat = ((toLat - fromLat) * Math.PI) / 180;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const left = Math.sin(dLat / 2) ** 2;
  const right =
    Math.cos((fromLat * Math.PI) / 180) *
    Math.cos((toLat * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(left + right)));
}

function distanceLabel(meters: number): string {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

function withServiceKey(base: string, params: Record<string, string>, serviceKey: string): string {
  const query = new URLSearchParams(params);
  const key = serviceKey.trim();
  const keyQuery = /%[0-9A-Fa-f]{2}/.test(key)
    ? `serviceKey=${key}`
    : `serviceKey=${encodeURIComponent(key)}`;
  return `${base}?${keyQuery}&${query.toString()}`;
}

function parseXmlItems(xml: string): Record<string, unknown>[] {
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  return blocks.map((block) => {
    const entry: Record<string, string> = {};
    for (const match of block.matchAll(/<([a-zA-Z0-9]+)>([^<]*)<\/\1>/g)) {
      entry[match[1]] = match[2];
    }
    return entry;
  });
}

async function fetchItems(url: string): Promise<Record<string, unknown>[]> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: { Accept: "application/json" },
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`status ${response.status}`);
  if (raw.trim().startsWith("<")) {
    if (/resultCode>\s*(?!00)/.test(raw)) throw new Error("api result");
    return parseXmlItems(raw);
  }
  const json = JSON.parse(raw) as {
    response?: {
      header?: { resultCode?: string; resultMsg?: string };
      body?: { items?: { item?: Record<string, unknown> | Record<string, unknown>[] } };
    };
  };
  const code = json.response?.header?.resultCode;
  if (code && code !== "00") throw new Error(json.response?.header?.resultMsg || code);
  const item = json.response?.body?.items?.item;
  if (!item) return [];
  return Array.isArray(item) ? item : [item];
}

function toPlace(item: Record<string, unknown>, originLat: number, originLng: number, now: Date): Place | null {
  const name = String(item.dutyName ?? "").trim();
  const lat = Number(item.wgs84Lat);
  const lng = Number(item.wgs84Lon);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const clock = seoulClock(now);
  const start = toMinutes(item[`dutyTime${clock.index}s`]);
  const end = toMinutes(item[`dutyTime${clock.index}c`]);
  let open = false;
  if (start != null && end != null && end !== start) {
    open = end > start ? clock.minutes >= start && clock.minutes < end : clock.minutes >= start || clock.minutes < end;
  }
  const hoursLabel =
    start == null || end == null ? "오늘 시간 정보 없음" : `오늘 ${formatMinutes(start)}–${formatMinutes(end)}`;
  return {
    name,
    address: String(item.dutyAddr ?? "").trim(),
    phone: String(item.dutyTel1 ?? "").trim(),
    lat,
    lng,
    distanceMeters: distanceMeters(originLat, originLng, lat, lng),
    open,
    hoursLabel,
  };
}

export async function findPlaces(kind: PlaceKind, lat: number, lng: number): Promise<PlaceSearchResult> {
  const serviceKey = process.env.DATA_GO_KR_SERVICE_KEY;
  if (!serviceKey) return { status: "NO_KEY", places: [] };
  try {
    const url = withServiceKey(
      ENDPOINTS[kind],
      {
        WGS84_LAT: String(lat),
        WGS84_LON: String(lng),
        pageNo: "1",
        numOfRows: kind === "pharmacy" ? "20" : "10",
        _type: "json",
      },
      serviceKey,
    );
    const items = await fetchItems(url);
    const now = new Date();
    const places = items
      .map((item) => toPlace(item, lat, lng, now))
      .filter((place): place is Place => place !== null)
      .sort((a, b) => {
        if (a.open !== b.open) return a.open ? -1 : 1;
        return a.distanceMeters - b.distanceMeters;
      })
      .slice(0, 3);
    return places.length ? { status: "OK", places } : { status: "EMPTY", places: [] };
  } catch (error) {
    console.error("place lookup failed", error instanceof Error ? error.message : error);
    return { status: "ERROR", places: [] };
  }
}

function kindTitle(kind: PlaceKind, openCount: number): string {
  if (kind === "emergency") return "가까운 응급실";
  if (kind === "hospital") return openCount ? "지금 진료 중인 병원" : "가까운 병원";
  return openCount ? "지금 문 연 약국" : "가까운 약국";
}

function placeActions(places: Place[]): SolveAction[] {
  const actions: SolveAction[] = [];
  for (const place of places) {
    if (place.phone) {
      actions.push({
        type: "PHONE_CALL",
        label: `${place.name}에 전화`,
        payload: place.phone,
      });
    }
    actions.push({
      type: "MAP_DIRECTION",
      label: `${place.name} 길찾기`,
      payload: JSON.stringify({
        name: place.name,
        lat: place.lat,
        lng: place.lng,
        address: place.address,
      }),
    });
  }
  return actions.slice(0, 6);
}

export function locationNeededResult(kind: PlaceKind): SolveResult {
  const noun = kind === "pharmacy" ? "약국" : kind === "emergency" ? "응급실" : "병원";
  return {
    intent: kind === "pharmacy" ? "PHARMACY_SEARCH" : "GENERAL_HELP",
    summarySpeech: `가까운 ${noun}을 찾으려면 위치 허용이 필요해요. 허용이 어려우면 지도에서 찾아볼 수 있어요.`,
    displayTitle: "위치가 필요해요",
    displayBody: `위치를 허용해 주시면 지금 이용할 수 있는 ${noun}을 가까운 순서로 알려 드려요.`,
    riskLevel: "SAFE",
    actions: [{ type: "MAP_DIRECTION", label: `지도에서 ${noun} 찾기`, payload: noun }],
    source: "live",
  };
}

export function buildPlaceResult(kind: PlaceKind, search: PlaceSearchResult): SolveResult {
  const noun = kind === "pharmacy" ? "약국" : kind === "emergency" ? "응급실" : "병원";
  const intent = kind === "pharmacy" ? "PHARMACY_SEARCH" : "GENERAL_HELP";
  if (search.status === "NO_KEY") {
    return {
      intent,
      summarySpeech: `실시간 ${noun} 정보가 아직 연결되지 않았어요. 지도에서 바로 찾아볼 수 있어요.`,
      displayTitle: `${noun} 찾기`,
      displayBody: `가까운 ${noun} 이름과 전화번호를 실시간으로 보려면 공공데이터 연결이 필요해요. 지금은 지도에서 검색할 수 있어요.`,
      riskLevel: "SAFE",
      actions: [{ type: "MAP_DIRECTION", label: `지도에서 ${noun} 찾기`, payload: noun }],
      source: "live",
    };
  }
  if (search.status === "ERROR") {
    return {
      intent,
      summarySpeech: `${noun} 정보를 지금 가져오지 못했어요. 지도에서 찾아보시거나 잠시 후 다시 눌러 주세요.`,
      displayTitle: "조회가 잠시 멈췄어요",
      displayBody: "정보를 불러오지 못했어요. 잠시 후 다시 누르거나, 지도에서 바로 검색해 주세요.",
      riskLevel: "SAFE",
      actions: [{ type: "MAP_DIRECTION", label: `지도에서 ${noun} 찾기`, payload: noun }],
      source: "live",
    };
  }
  if (search.status === "EMPTY" || search.places.length === 0) {
    return {
      intent,
      summarySpeech: `이 근처에서는 ${noun}을 찾지 못했어요. 지도에서 범위를 넓혀 보세요.`,
      displayTitle: "가까운 곳이 안 보여요",
      displayBody: `지금 위치 주변에서 ${noun} 정보를 찾지 못했어요.`,
      riskLevel: "SAFE",
      actions: [{ type: "MAP_DIRECTION", label: `지도에서 ${noun} 찾기`, payload: noun }],
      source: "live",
    };
  }

  const openCount = search.places.filter((place) => place.open).length;
  const nearest = search.places[0];
  const lines = search.places.map((place, index) => {
    const state = place.open ? "지금 이용 가능" : "지금은 시간이 아님";
    return [
      `${index + 1}. ${place.name}`,
      place.address,
      [place.phone || "전화 없음", state, place.hoursLabel, distanceLabel(place.distanceMeters)].join(" · "),
    ].join("\n");
  });
  const speech = openCount
    ? `지금 이용할 수 있는 곳이 ${openCount}곳 있어요. 가장 가까운 곳은 ${nearest.name}이에요.`
    : `가까운 곳을 찾았지만 지금은 운영 시간이 아니에요. 가장 가까운 곳은 ${nearest.name}이에요.`;

  return {
    intent,
    summarySpeech: speech,
    displayTitle: kindTitle(kind, openCount),
    displayBody: `${lines.join("\n\n")}\n\n공휴일에는 시간이 다를 수 있어요. 가시기 전에 전화로 한 번 더 확인해 주세요.`,
    riskLevel: "SAFE",
    actions: placeActions(search.places),
    source: "live",
  };
}

export function applyLivePlaces(result: SolveResult, kind: PlaceKind, search: PlaceSearchResult): SolveResult {
  if (search.status !== "OK") return buildPlaceResult(kind, search);
  const kept = result.actions.filter((action) => action.type !== "PHONE_CALL" && action.type !== "MAP_DIRECTION");
  return {
    ...result,
    intent: kind === "pharmacy" ? "PHARMACY_SEARCH" : result.intent,
    actions: [...placeActions(search.places), ...kept].slice(0, 6),
    source: "gemini",
  };
}
