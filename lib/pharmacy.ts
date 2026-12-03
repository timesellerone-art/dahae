import { fetchDataGoKr, PUBLIC_ENDPOINTS } from "@/lib/data-go-kr";
import type { PublicItem, SolveAction, SolveResult } from "@/lib/types";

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
  pharmacy: PUBLIC_ENDPOINTS.pharmacy,
  hospital: "https://apis.data.go.kr/B552657/HsptlAsortInfoInqireService/getHsptlMdcncLcinfoInqire",
  emergency: PUBLIC_ENDPOINTS.emergency,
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

export function classifyPlaceQueries(text: string): PlaceKind[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const kinds: PlaceKind[] = [];
  if (/응급실|응급\s*의료/.test(normalized)) kinds.push("emergency");
  const placeCue = /찾아|찾을|찾자|근처|주변|어디|가까운|지금|야간|심야|휴일|공휴|영업|문\s*연|문\s*열/;
  if (/약국/.test(normalized) && placeCue.test(normalized)) kinds.push("pharmacy");
  if (/(병원|의원|진료)/.test(normalized) && !/병원비|진료비|비급여/.test(normalized) && placeCue.test(normalized)) {
    kinds.push("hospital");
  }
  return kinds;
}

export function classifyPlaceQuery(text: string): PlaceKind | null {
  return classifyPlaceQueries(text)[0] ?? null;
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

function toPlace(
  item: Record<string, unknown>,
  originLat: number,
  originLng: number,
  now: Date,
  holiday: boolean,
): Place | null {
  const name = String(item.dutyName ?? "").trim();
  const lat = Number(item.wgs84Lat ?? item.latitude);
  const lng = Number(item.wgs84Lon ?? item.longitude);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const clock = seoulClock(now);
  const index = holiday ? 8 : clock.index;
  const start = toMinutes(item[`dutyTime${index}s`] ?? item.startTime);
  const end = toMinutes(item[`dutyTime${index}c`] ?? item.endTime);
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

export async function findPlaces(
  kind: PlaceKind,
  lat: number,
  lng: number,
  options?: { holiday?: boolean },
): Promise<PlaceSearchResult> {
  const holiday = Boolean(options?.holiday);
  try {
    const fetched = await fetchDataGoKr(ENDPOINTS[kind], {
      WGS84_LAT: lat,
      WGS84_LON: lng,
      pageNo: 1,
      numOfRows: 20,
      _type: "json",
    });
    if (fetched.status === "NO_KEY") return { status: "NO_KEY", places: [] };
    if (fetched.status === "ERROR") return { status: "ERROR", places: [] };
    const items = fetched.items;
    const now = new Date();
    const places = items
      .map((item) => toPlace(item, lat, lng, now, holiday))
      .filter((place): place is Place => place !== null)
      .sort((a, b) => {
        if (a.open !== b.open) return a.open ? -1 : 1;
        return a.distanceMeters - b.distanceMeters;
      })
      .slice(0, 5);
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

function naverDirections(place: Place): string {
  return `https://map.naver.com/p/directions/-/${place.lng},${place.lat},${encodeURIComponent(place.name)},PLACE_POI/-/walk`;
}

function placeBadge(place: Place, holiday: boolean): string {
  if (!place.open) return "영업종료";
  if (holiday) return "휴일운영";
  return "영업중";
}

function toPublicItems(places: Place[], holiday: boolean): PublicItem[] {
  return places.map((place) => ({
    name: place.name,
    badge: placeBadge(place, holiday),
    detail: `${place.hoursLabel} · ${distanceLabel(place.distanceMeters)}`,
    address: place.address,
    phone: place.phone,
    mapUrl: naverDirections(place),
  }));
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

export function buildPlaceResult(kind: PlaceKind, search: PlaceSearchResult, holiday = false): SolveResult {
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
  const speech = openCount
    ? `지금 이용할 수 있는 곳이 ${openCount}곳 있어요. 가장 가까운 곳은 ${nearest.name}이에요.`
    : `가까운 곳을 찾았지만 지금은 운영 시간이 아니에요. 가장 가까운 곳은 ${nearest.name}이에요.`;

  return {
    intent,
    summarySpeech: speech,
    displayTitle: kindTitle(kind, openCount),
    displayBody: "가까운 순서로 최대 5곳이에요. 가시기 전에 전화로 한 번 더 확인해 주세요.",
    riskLevel: "SAFE",
    actions: placeActions(search.places),
    items: toPublicItems(search.places, holiday),
    source: "live",
  };
}

export function mergePlaceResults(kinds: PlaceKind[], searches: PlaceSearchResult[], holiday = false): SolveResult {
  const built = kinds.map((kind, index) => buildPlaceResult(kind, searches[index] ?? { status: "EMPTY", places: [] }, holiday));
  const items = built.flatMap((result) => result.items ?? []).slice(0, 8);
  if (!items.length) return built[0];
  return {
    intent: "PHARMACY_SEARCH",
    summarySpeech: built
      .map((result) => result.summarySpeech)
      .filter(Boolean)
      .slice(0, 2)
      .join(" "),
    displayTitle: "가까운 의료기관",
    displayBody: "가까운 순서로 최대 8곳이에요. 가시기 전에 전화로 한 번 더 확인해 주세요.",
    riskLevel: "SAFE",
    actions: [],
    items,
    source: "live",
  };
}

export function applyLivePlaces(result: SolveResult, kind: PlaceKind, search: PlaceSearchResult, holiday = false): SolveResult {
  if (search.status !== "OK") return buildPlaceResult(kind, search, holiday);
  const kept = result.actions.filter((action) => action.type !== "PHONE_CALL" && action.type !== "MAP_DIRECTION");
  return {
    ...result,
    intent: kind === "pharmacy" ? "PHARMACY_SEARCH" : result.intent,
    actions: [...placeActions(search.places), ...kept].slice(0, 6),
    items: toPublicItems(search.places, holiday),
    source: "gemini",
  };
}
