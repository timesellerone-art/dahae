export const PUBLIC_ENDPOINTS = {
  tourismKeyword: "https://apis.data.go.kr/B551011/KorService2/searchKeyword2",
  tourismFestival: "https://apis.data.go.kr/B551011/KorService2/searchFestival2",
  tourismLocation: "https://apis.data.go.kr/B551011/KorService2/locationBasedList2",
  aptTrade: "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev",
  kioskInstall: "https://apis.data.go.kr/1741000/kiosk_info/installation_info",
  kioskCert: "https://apis.data.go.kr/1741000/kiosk_info/certificate_info",
  recentPrice: "https://apis.data.go.kr/B552845/recent/price",
  regionPrice: "https://apis.data.go.kr/B552845/perRegion/price",
  necessityPrice: "https://apis.data.go.kr/B551919/ProductPriceInfoService/getProductPriceInfoSvc.do",
  necessityProduct: "https://apis.data.go.kr/B551919/ProductPriceInfoService/getProductInfoSvc.do",
  nutrition: "https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03",
  evCharger: "https://apis.data.go.kr/B552584/EvCharger/getChargerInfo",
  parking: "https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api",
  busStation: "https://apis.data.go.kr/1613000/ArvlInfoInqireService/getSttnNoList",
  busArrival: "https://apis.data.go.kr/1613000/ArvlInfoInqireService/getSttnAcctoArvlPrearngeInfoList",
  air: "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty",
  weather: "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst",
  benefit: "https://api.odcloud.kr/api/gov24/v3/serviceList",
  pill: "https://apis.data.go.kr/1471000/MdcinGrnIdntfcInfoService01/getMdcinGrnIdntfcInfoList01",
  easyDrug: "https://apis.data.go.kr/1471000/DrbEasyDrugInfoService/getDrbEasyDrugList",
  emergency: "https://apis.data.go.kr/B552657/ErmctInfoInqireService/getEgytLcinfoInqire",
  pharmacy: "https://apis.data.go.kr/B552657/ErmctInsttInfoInqireService/getParmacyLcinfoInqire",
  businessStatus: "https://api.odcloud.kr/api/nts-businessman/v1/status",
  businessValidate: "https://api.odcloud.kr/api/nts-businessman/v1/validate",
  nonpayCode: "https://apis.data.go.kr/B551182/nonPaymentDamtInfoService/getNonPaymentItemCodeList",
  nonpayCode2: "https://apis.data.go.kr/B551182/nonPaymentDamtInfoService/getNonPaymentItemCodeList2",
  nonpayHosp: "https://apis.data.go.kr/B551182/nonPaymentDamtInfoService/getNonPaymentItemHospList",
  nonpayHosp2: "https://apis.data.go.kr/B551182/nonPaymentDamtInfoService/getNonPaymentItemHospList2",
  nonpayHospDtl: "https://apis.data.go.kr/B551182/nonPaymentDamtInfoService/getNonPaymentItemHospDtlList",
  indemnity: "https://apis.data.go.kr/1160100/service/GetMedicalReimbursementInsuranceInfoService/getInsuranceInfo",
  autoContract: "https://apis.data.go.kr/1160100/service/GetFPAtmbInsujoinInfoService/getContractInfo",
  autoLoss: "https://apis.data.go.kr/1160100/service/GetFPAtmbInsujoinInfoService/getLosCircumstance",
  autoVictim: "https://apis.data.go.kr/1160100/service/GetFPAtmbInsujoinInfoService/getVictimInfo",
} as const;

const OK_CODES = new Set(["0", "00", "000", "0000", "OK", "INFO-00", "NORMAL SERVICE", "NORMAL_SERVICE"]);
const EMPTY_CODES = new Set(["03", "3", "INFO-01", "NODATA_ERROR", "NO_DATA"]);

export type PublicFetchStatus = "OK" | "EMPTY" | "ERROR" | "NO_KEY";

export type PublicFetchResult = {
  status: PublicFetchStatus;
  items: Record<string, unknown>[];
  message: string;
};

export function dataGoKrServiceKey(): string {
  return (process.env.DATA_GO_KR_API_KEY || process.env.DATA_GO_KR_SERVICE_KEY || "").trim();
}

export function decodeServiceKey(raw: string): string {
  let value = raw.trim();
  for (let i = 0; i < 2; i += 1) {
    if (!/%[0-9A-Fa-f]{2}/.test(value)) return value;
    try {
      const decoded = decodeURIComponent(value);
      if (!decoded || decoded === value) return value;
      value = decoded;
    } catch {
      return value;
    }
  }
  return value;
}

export function encodeServiceKey(raw: string): string {
  return encodeURIComponent(decodeServiceKey(raw));
}

function appendServiceKey(endpoint: string, params: Record<string, string>, keyName: string): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (!value) continue;
    search.append(name, value);
  }
  const query = search.toString();
  const keyQuery = `${encodeURIComponent(keyName)}=${encodeServiceKey(dataGoKrServiceKey())}`;
  return query ? `${endpoint}?${keyQuery}&${query}` : `${endpoint}?${keyQuery}`;
}

function textOf(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value).trim();
  return "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function rowsFrom(node: unknown): Record<string, unknown>[] {
  if (node == null || node === "") return [];
  if (Array.isArray(node)) return node.filter(isRecord);
  if (!isRecord(node)) return [];
  if ("item" in node) return rowsFrom(node.item);
  const keys = Object.keys(node);
  if (keys.length === 0) return [];
  const meta = new Set([
    "header",
    "body",
    "items",
    "item",
    "data",
    "numOfRows",
    "pageNo",
    "totalCount",
    "page",
    "perPage",
    "currentCount",
    "matchCount",
    "resultCode",
    "resultMsg",
  ]);
  if (keys.every((key) => meta.has(key))) return rowsFrom(node.items ?? node.item ?? node.data);
  return [node];
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function xmlRecords(xml: string): { code: string; message: string; items: Record<string, unknown>[] } {
  const code = decodeXml(xml.match(/<resultCode>([\s\S]*?)<\/resultCode>/i)?.[1] ?? xml.match(/<returnReasonCode>([\s\S]*?)<\/returnReasonCode>/i)?.[1] ?? "");
  const message = decodeXml(
    xml.match(/<resultMsg>([\s\S]*?)<\/resultMsg>/i)?.[1] ??
      xml.match(/<returnAuthMsg>([\s\S]*?)<\/returnAuthMsg>/i)?.[1] ??
      xml.match(/<errMsg>([\s\S]*?)<\/errMsg>/i)?.[1] ??
      "",
  );
  const blocks =
    xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ??
    xml.match(/<[A-Za-z0-9_.]*VO>[\s\S]*?<\/[A-Za-z0-9_.]*VO>/g) ??
    [];
  const items = blocks.map((block) => {
    const inner = block.replace(/^<[^>]+>/, "").replace(/<\/[^>]+>\s*$/, "");
    const entry: Record<string, string> = {};
    for (const match of inner.matchAll(/<([A-Za-z0-9_.]+)>([\s\S]*?)<\/\1>/g)) {
      if (match[2].includes("<")) continue;
      entry[match[1]] = decodeXml(match[2]);
    }
    return entry;
  });
  return { code, message, items };
}

function jsonRecords(json: unknown): { code: string; message: string; items: Record<string, unknown>[] } {
  const root = isRecord(json) ? json : {};
  const response = isRecord(root.response)
    ? root.response
    : isRecord(root.OpenAPI_ServiceResponse)
      ? root.OpenAPI_ServiceResponse
      : root;
  const header = isRecord(response.header)
    ? response.header
    : isRecord(response.cmmMsgHeader)
      ? response.cmmMsgHeader
      : isRecord(root.cmmMsgHeader)
        ? root.cmmMsgHeader
        : {};
  const body = isRecord(response.body) ? response.body : response;
  const code = textOf(header.resultCode ?? header.returnReasonCode ?? header.code ?? root.code ?? root.status_code);
  const message = textOf(header.resultMsg ?? header.returnAuthMsg ?? header.errMsg ?? root.msg ?? root.message);
  const items = rowsFrom(body.items ?? body.item ?? root.items ?? root.data ?? body.data);
  return { code, message, items };
}

function classify(code: string, items: Record<string, unknown>[]): PublicFetchStatus {
  const normalized = code.trim().toUpperCase();
  if (!normalized && items.length > 0) return "OK";
  if (!normalized && items.length === 0) return "EMPTY";
  if (OK_CODES.has(normalized)) return items.length ? "OK" : "EMPTY";
  if (EMPTY_CODES.has(normalized)) return "EMPTY";
  if (/^[1-9]\d*$/.test(normalized) || normalized.startsWith("-")) return "ERROR";
  return items.length ? "OK" : "ERROR";
}

export async function fetchDataGoKr(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  options?: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number; keyName?: string },
): Promise<PublicFetchResult> {
  if (!dataGoKrServiceKey()) return { status: "NO_KEY", items: [], message: "" };
  const query: Record<string, string> = {};
  for (const [name, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    query[name] = String(value);
  }
  const url = appendServiceKey(endpoint, query, options?.keyName ?? "serviceKey");
  try {
    const response = await fetch(url, {
      method: options?.method ?? "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(options?.timeoutMs ?? 8000),
      headers: {
        Accept: "application/json, application/xml, text/xml, */*",
        ...(options?.body ? { "Content-Type": "application/json" } : {}),
      },
      body: options?.body ? JSON.stringify(options.body) : undefined,
    });
    const raw = await response.text();
    const trimmed = raw.trim();
    const parsed = trimmed.startsWith("<")
      ? xmlRecords(trimmed)
      : jsonRecords(JSON.parse(trimmed) as unknown);
    if (!response.ok && parsed.items.length === 0) {
      return { status: "ERROR", items: [], message: parsed.message || `status ${response.status}` };
    }
    const status = classify(parsed.code, parsed.items);
    if (status === "ERROR") return { status, items: [], message: parsed.message || parsed.code };
    return { status, items: parsed.items, message: parsed.message };
  } catch (error) {
    return { status: "ERROR", items: [], message: error instanceof Error ? error.message : "lookup failed" };
  }
}
