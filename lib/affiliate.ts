import type { ActionMode, SolveCategory } from "@/lib/types";

const HEALTH_SELLABLE = /점안액|인공\s*눈물|영양제|비타민|홍삼|유산균|루테인|오메가\s*-?\s*3|밴드|마스크|파스|구강\s*청결제|프로폴리스/;
const PHARMACY_OTC = /전문\s*의약품|처방약|약봉투|조제약|항생제|감기약|해열제|진통제|소화제|연고/;
const SMISHING = /스미싱|피싱|사기\s*문자|택배\s*사칭|부고\s*문자|청첩장\s*링크|검찰|경찰|법원\s*출석|카드\s*승인\s*문자|링크\s*(?:눌러|누르)/;
const GIFT = /도서|(^|[^가-힣])책([^가-힣]|$)|소설|사료|간식|꽃다발|화환|꽃배달|어버이날\s*선물|생일\s*선물/;
const MEDICAL = /병원비|실비|실손|보험금\s*청구|보험\s*비교|보험\s*약관|진단서|수술\s*확인서|입원|영수증|진료비|약제비/;
const MEDICAL_PHOTO = /병원|수술/;
const AUTO = /자동차\s*보험|다이렉트\s*보험|자동차세|과태료|범칙금|타이어|엔진\s*오일/;
const TELECOM = /인터넷\s*가입|인터넷\s*변경|인터넷\s*약정|통신비\s*할인|정수기\s*렌탈|공기청정기\s*렌탈|비데\s*렌탈|안마의자\s*렌탈|가전\s*렌탈|통신\s*요금\s*고지서/;
const FINANCE = /신용카드\s*추천|카드\s*추천|체크카드|연회비\s*비교|예적금|적금|금리|대출/;
const HOME = /이사\s*견적|입주\s*청소|보일러\s*수리|에어컨\s*청소|인테리어|상조|장례/;
const TRAVEL = /펜션|호텔|효도\s*관광|패키지\s*여행|항공권|숙소|제주도\s*여행/;
const SHOPPING = /최저가|가격|얼마|사\s*줘|구매|생필품|식품|마트/;

export const PHARMACY_MAP_URL = "https://m.map.naver.com/search2/search.naver?query=열린약국";

const DOC_NOUN = /약관|서류|고지서|영수증|약봉투|처방전|계약서|안내문/;
const DOC_VERB = /확인|설명|봐\s*줘|읽어|풀이|해석/;
const BLURRY = /흐려|흐릿|잘 안 보여|글자가 안|판독할 수 없/;

export const NEED_PHOTO_COPY = "아직 서류를 보지 못했어요. 아래 버튼을 눌러 서류를 비춰 찍어주시면 알기 쉽게 정리해 드릴게요!";
export const BLURRY_COPY = "글씨가 흐려서 잘 안 보여요. 밝은 곳에서 글자가 크게 나오게 다시 찍어주세요!";
const UNREADABLE_PHOTO = /흐려|흐릿|잘 안 보여|글자가 안|판독할 수 없|다시 찍어|선명하게 찍어|확인되지 않음|읽지 못/;

export function needsSharperPhoto(reply: string): boolean {
  return UNREADABLE_PHOTO.test(reply);
}

const EXPLAIN_TAIL = /약사|의사|안내|참고용|이에요|제품이에요/;

export function productSearchQuery(result: { itemName?: string; displayTitle?: string; title?: string }): string {
  const titleSource = result.displayTitle || result.title || "";
  const titleLine = titleSource.split("\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
  const productQuery = (result.itemName || titleSource).replace(/\s+/g, " ").trim();
  if (!productQuery || EXPLAIN_TAIL.test(productQuery)) return titleLine;
  return productQuery;
}

export function isShoppingCategory(category: SolveCategory | undefined): boolean {
  return category === "shopping_general" || category === "shopping_health" || category === "shopping_gift";
}

export function isCpaCategory(category: SolveCategory | undefined): boolean {
  return (
    category === "medical_insurance" ||
    category === "auto_tax" ||
    category === "telecom_utility" ||
    category === "finance_card" ||
    category === "home_service" ||
    category === "travel_stay"
  );
}

function compact(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function concreteProduct(value: string): boolean {
  const name = compact(value);
  if (name.length < 4 || !/[가-힣]/.test(name)) return false;
  if (/알려|추천해|어때|뭐야|방법|확인해|흐려|안 보여|판독/.test(name)) return false;
  if (/^(사진|사진을 받았어요|문서|안내|상품|제품|고지서|영수증)$/.test(name)) return false;
  if (/\d+\s?(?:mg|kg|ml|g|l|팩|개입|포|관|입|개)(?![\dA-Za-z])/i.test(name)) return true;
  const words = name.split(" ").filter((word) => word.length >= 2);
  return words.length >= 2 && name.length >= 6;
}

export function normalizeCategory(
  userQuery: string,
  hasImage = false,
  seen?: { title?: string; itemName?: string },
): SolveCategory {
  const written = compact(userQuery);
  const title = compact(seen?.title ?? "");
  const itemName = compact(seen?.itemName ?? "");
  const broad = hasImage || written.length === 0;
  const query = broad ? compact([written, title, itemName].filter(Boolean).join("\n")) : written;
  if (PHARMACY_OTC.test(query) && !HEALTH_SELLABLE.test(query)) return "pharmacy_otc";
  if (SMISHING.test(query)) return "smishing_guard";
  if (HEALTH_SELLABLE.test(query)) return "shopping_health";
  if (GIFT.test(query) || (broad && /선물/.test(query))) return "shopping_gift";
  if (MEDICAL.test(query) || (broad && MEDICAL_PHOTO.test(query))) return "medical_insurance";
  if (AUTO.test(query) || (broad && /다이렉트/.test(query))) return "auto_tax";
  if (TELECOM.test(query)) return "telecom_utility";
  if (FINANCE.test(query)) return "finance_card";
  if (HOME.test(query)) return "home_service";
  if (TRAVEL.test(query)) return "travel_stay";
  if (broad && /보험|약관|증권/.test(query)) return "medical_insurance";
  if (SHOPPING.test(query) || (hasImage && /상품|가전|식품|생필품/.test(query))) return "shopping_general";
  if (hasImage && concreteProduct(itemName)) return "shopping_general";
  return "general";
}

export function resolveActionMode(input: {
  userQuery: string;
  title: string;
  body: string;
  hasImage: boolean;
  category: SolveCategory;
  modelMode?: string;
}): ActionMode {
  const query = input.userQuery;
  if (!input.hasImage && DOC_NOUN.test(query) && DOC_VERB.test(query)) return "need_photo";
  if (input.hasImage && (input.modelMode === "blurry_photo" || BLURRY.test(`${input.title}\n${input.body}`))) return "blurry_photo";
  if (/써\s*줘|적어\s*줘|작성/.test(query) && /문자|카톡|멘트|문장|메일|답장|거절/.test(query)) return "draft_copy";
  if (/거절/.test(query) && /문자|카톡|멘트/.test(query)) return "draft_copy";
  if (isShoppingCategory(input.category)) return "product_analyzed";
  if (input.hasImage) return "doc_analyzed";
  return "simple_qa";
}

function httpsUrl(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed === "#" || trimmed === "undefined") return null;
  return /^https:\/\//i.test(trimmed) ? trimmed : null;
}

const FALLBACK_MOVING_URL = "https://dbdbdeep.com/ma/link.php?lncd=S00280362TC06129895V";
const FALLBACK_HOME_SERVICE_URL = "https://lase.kr/click.php?m=soomgo&a=A100711543&l=0000";
const FALLBACK_TRAVEL_URL = "https://lase.kr/click.php?m=hcombine2&a=A100711543&l=0000";
const FALLBACK_BUSINESS_URL = "https://newtip.net/click.php?m=signgate&a=A100711543&l=0000";
const FALLBACK_CREDIT_URL = "https://newtip.net/click.php?m=allcredit&a=A100711543&l=0000";

const MOVING_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_MOVING_URL) ?? FALLBACK_MOVING_URL;
const HOME_SERVICE_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_HOME_SERVICE_URL) ?? FALLBACK_HOME_SERVICE_URL;
const TRAVEL_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_TRAVEL_URL) ?? FALLBACK_TRAVEL_URL;
const BUSINESS_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_BUSINESS_URL) ?? FALLBACK_BUSINESS_URL;
const CREDIT_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_CREDIT_URL) ?? FALLBACK_CREDIT_URL;
const FALLBACK_INSURANCE_URL = "https://globalapi.adalba.co.kr/EQ8375GHTNKV";
const FALLBACK_CAR_INSURANCE_URL = "https://globalapi.adalba.co.kr/L8LUJV8026EY";
const FALLBACK_CAR_LEASE_URL = "https://dbdbdeep.com/ma/link.php?lncd=S00280503VC06129906R";
const FALLBACK_RENTAL_URL = "https://dbdbdeep.com/ma/link.php?lncd=S00281433EC06139818A";
const FALLBACK_DEBT_RELIEF_URL = "https://dbdbdeep.com/ma/link.php?lncd=S00282259RC06139862F";
const FALLBACK_OFFICE_RENTAL_URL = "https://dbdbdeep.com/ma/link.php?lncd=S00282073WC06139872C";
const FALLBACK_INTERNET_URL = "https://globalapi.adalba.co.kr/J6G74WC4VG5K";
const FALLBACK_FINANCE_URL = "https://globalapi.adalba.co.kr/7HDDQS7M147N";
const INSURANCE_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_INSURANCE_URL) ?? FALLBACK_INSURANCE_URL;
const CAR_INSURANCE_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_CAR_INSURANCE_URL) ?? FALLBACK_CAR_INSURANCE_URL;
const CAR_LEASE_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_CAR_LEASE_URL) ?? FALLBACK_CAR_LEASE_URL;
const RENTAL_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_RENTAL_URL) ?? FALLBACK_RENTAL_URL;
const DEBT_RELIEF_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_DEBT_RELIEF_URL) ?? FALLBACK_DEBT_RELIEF_URL;
const OFFICE_RENTAL_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_OFFICE_RENTAL_URL) ?? FALLBACK_OFFICE_RENTAL_URL;
const INTERNET_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_INTERNET_URL) ?? FALLBACK_INTERNET_URL;
const FINANCE_URL = httpsUrl(process.env.NEXT_PUBLIC_AFFILIATE_FINANCE_URL) ?? FALLBACK_FINANCE_URL;

export type DocTopic = "insurance" | "auto" | "receipt" | "bill" | "quote" | "contract" | "telecom" | "";

export type AffiliateLink = { label: string; href: string; disclosure: string; official?: boolean };

export const AFFILIATE_DISCLOSURE =
  "본 안내는 정보 제공 목적이며, 제휴사를 통해 일정 수수료를 제공받을 수 있습니다.";
export const AI_REPORT_NOTE = "본 분석 결과는 AI 참고용 요약이며 법적·금융적 효력을 갖지 않습니다.";

export function documentTopic(text: string): DocTopic {
  const q = compact(text);
  if (/통신비|통신\s*요금|통신\s*고지|인터넷\s*(가입|약정|요금|변경)|가전\s*렌탈|정수기\s*렌탈|공기청정기\s*렌탈|비데\s*렌탈|안마의자\s*렌탈|렌탈\s*계약/.test(q)) return "telecom";
  if (/자동차\s*보험|차량\s*보험|다이렉트\s*보험|자동차세|과태료|범칙금|교통사고|자동차|내\s*차|승용차|자가용/.test(q)) return "auto";
  if (/보험\s*증권|보험증권|보험\s*약관|처방전|진단서|실손|건강검진|진료비|병원\s*영수증|약제비|보험금/.test(q)) return "insurance";
  if (/결제\s*내역|카드\s*명세|카드\s*추천|신용카드|체크카드|연회비|생활비|공과금|전기\s*요금|가스\s*요금|수도\s*요금|관리비|영수증/.test(q)) return "receipt";
  if (/고지서|세금\s*고지/.test(q)) return "bill";
  if (/계약서|임대차|전세(?!계)|월세|근로\s*계약|용역\s*계약|부동산|인테리어|가전\s*설치|이사|원상복구|위약금|견적서/.test(q)) return "contract";
  return "";
}

type OfferCode = "MOVING" | "HOME_SERVICE" | "TRAVEL" | "BUSINESS" | "DEBT_RELIEF" | "CREDIT" | "CAR_INSURANCE" | "INSURANCE" | "INTERNET" | "FINANCE" | "CAR_LEASE" | "RENTAL" | "OFFICE_RENTAL";

const OFFER_META: Record<OfferCode, { url: string | null; label: string }> = {
  MOVING: { url: MOVING_URL, label: "👉 포장이사 무료 견적 비교하기" },
  HOME_SERVICE: { url: HOME_SERVICE_URL, label: "👉 전문가 무료 견적 받아보기" },
  TRAVEL: { url: TRAVEL_URL, label: "👉 항공·숙박 최저가 한눈에 비교" },
  BUSINESS: { url: BUSINESS_URL, label: "👉 사업자 공동인증서 빠른 발급" },
  DEBT_RELIEF: { url: DEBT_RELIEF_URL, label: "👉 개인회생·파산·채무조정 무료 법률 상담 신청" },
  CREDIT: { url: CREDIT_URL, label: "👉 내 신용점수 확인 및 맞춤 신용카드 한도·혜택 비교" },
  CAR_INSURANCE: { url: CAR_INSURANCE_URL, label: "👉 내 자동차보험료·다이렉트 견적 비교" },
  INSURANCE: { url: INSURANCE_URL, label: "👉 내 보험료·보장 내역 무료 비교하기" },
  INTERNET: { url: INTERNET_URL, label: "👉 인터넷·TV 가입 사은품·요금 무료 비교" },
  FINANCE: { url: FINANCE_URL, label: "👉 기업·사업자 맞춤 재무설계 무료 상담" },
  CAR_LEASE: { url: CAR_LEASE_URL, label: "👉 장기렌트·리스 20개 업체 최저가 비교 (계약기간 48개월·선납금 30% 조건 기준)" },
  RENTAL: { url: RENTAL_URL, label: "👉 정수기·가전 렌탈 혜택 및 견적 확인" },
  OFFICE_RENTAL: { url: OFFICE_RENTAL_URL, label: "👉 사무용 복합기·프린터 렌탈 무료 견적 비교 (제주·도서 제외)" },
};

const FIXED_SUBID: Partial<Record<OfferCode, string>> = {
  CAR_LEASE: "obra_car_lease",
  RENTAL: "obra_rental",
  DEBT_RELIEF: "obra_debt_relief",
  OFFICE_RENTAL: "obra_office_rental",
};

function trackingKey(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("adalba.co.kr")) return null;
    if (host.includes("lase.kr") || host.includes("newtip.net")) return "u_id";
    if (host.includes("dbdbdeep.com")) return "subid";
  } catch {
    // 주소가 아니면 파라미터를 붙이지 않는다.
  }
  return null;
}

function tracked(url: string, code: OfferCode, docType: string): string {
  const key = trackingKey(url);
  if (!key) return url;
  const hashAt = url.indexOf("#");
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const queryAt = base.indexOf("?");
  const path = queryAt >= 0 ? base.slice(0, queryAt) : base;
  const params = new URLSearchParams(queryAt >= 0 ? base.slice(queryAt + 1) : "");
  if (!params.has(key)) params.set(key, FIXED_SUBID[code] ?? `obra_${code.toLowerCase()}_${docType}`);
  const query = params.toString();
  return query ? `${path}?${query}${hash}` : `${path}${hash}`;
}

function docSlug(text: string): string {
  if (/전세(?!계)|임대차|매매/.test(text)) return "lease";
  if (/건강검진|진료/.test(text)) return "health";
  if (/자동차/.test(text)) return "car";
  if (/대출|이자/.test(text)) return "loan";
  if (/세금|원천/.test(text)) return "tax";
  if (/통신|인터넷/.test(text)) return "telecom";
  if (/영수증|결제/.test(text)) return "receipt";
  if (/항공|호텔|숙박|여행/.test(text)) return "travel";
  if (/계약/.test(text)) return "contract";
  return "doc";
}

function offerHref(code: OfferCode, slug: string): string | null {
  const raw = OFFER_META[code].url;
  return raw ? tracked(raw, code, slug) : null;
}

const MOVING_WORDS = ["이사", "포장이사", "이삿짐", "이사짐", "이삿짐센터", "이사짐센터", "이사센터", "반포장이사", "반포장", "일반이사", "보관이사", "원룸이사", "투룸이사", "아파트이사", "사무실이사", "가정이사", "용달", "화물이사", "사다리차", "이사견적", "이사비", "이사비용", "손없는날", "전입", "전입신고", "확정일자", "임대차", "전세", "월세", "매매계약", "부동산", "중개수수료", "복비", "보증금", "잔금", "등기부등본", "건축물대장"];
const HOME_WORDS = ["인테리어", "리모델링", "올수리", "부분수리", "시공", "도배", "장판", "마루", "강마루", "타일", "욕실", "화장실리모델링", "싱크대", "주방시공", "샷시", "창호", "중문", "페인트", "단열", "결로", "곰팡이", "철거", "공사견적", "시공견적", "청소", "입주청소", "이사청소", "거주청소", "상가청소", "에어컨청소", "세탁기청소", "매트리스청소", "줄눈", "탄성코트", "새집증후군", "수리", "설비", "누수", "배관", "하수구", "변기", "수도꼭지", "보일러", "전기공사", "조명", "도어락", "방충망", "해충", "방역", "정리수납"];
const TRAVEL_WORDS = ["항공", "항공권", "비행기", "비행기표", "티켓", "항공예약", "탑승권", "이티켓", "여권", "수하물", "면세점", "저가항공", "특가항공", "직항", "경유", "렌터카", "렌트카", "숙박", "숙소", "호텔", "리조트", "펜션", "풀빌라", "모텔", "게스트하우스", "에어비앤비", "호캉스", "체크인", "체크아웃", "조식", "여행", "해외여행", "국내여행", "예약확인서", "바우처", "여행자보험"];
const BUSINESS_WORDS = ["사업자", "개인사업자", "법인사업자", "법인", "사업자등록", "사업자등록증", "개업", "창업", "폐업", "휴업", "대표자", "상호", "업태", "종목", "통신판매업", "사업장", "4대보험", "원천세", "급여명세서", "근로계약서", "용역계약서", "세금계산서", "전자세금계산서", "계산서", "현금영수증", "지출증빙", "부가세", "부가가치세", "종합소득세", "종소세", "법인세", "세무", "세무사", "기장", "홈택스", "공동인증서", "범용인증서", "사업자인증서", "공인인증서", "전자서명", "나라장터", "입찰"];
const CREDIT_WORDS = ["신용카드", "체크카드", "법인카드", "카드추천", "카드혜택", "카드발급", "카드대금", "한도상향", "연회비", "전월실적", "할부", "무이자할부", "할부수수료", "리볼빙", "일부결제금액이월약정", "카드론", "현금서비스", "카드명세서", "이용대금명세서", "결제대금", "포인트적립", "캐시백", "교통카드", "대출", "신용대출", "담보대출", "주택담보대출", "주담대", "전세대출", "전세자금대출", "버팀목", "햇살론", "사잇돌", "비상금대출", "마이너스통장", "마통", "학자금대출", "대환대출", "갈아타기", "금리", "이자", "원리금", "상환", "연체", "신용점수", "신용등급", "신용조회", "올크레딧", "나이스신용", "금융고지서"];
const CAR_INSURANCE_WORDS = ["자동차보험", "차보험", "자동차보험료", "자동차보험갱신", "자동차보험만기", "다이렉트자동차보험", "다이렉트차보험", "자차보험", "책임보험", "대인배상", "대물배상", "자동차등록증", "차량보험", "할인할증", "마일리지특약", "블랙박스특약", "만기안내문"];
const INSURANCE_WORDS = ["보험", "실손", "실비", "실손보험", "실비보험", "보험금", "보험청구", "보험증권", "보험료", "보험리모델링", "보장분석", "특약", "진료비", "진료비영수증", "외래진료", "비급여", "운전자보험", "암보험", "태아보험", "어린이보험", "건강보험", "치아보험", "화재보험", "간병보험"];
const INSURANCE_EXCLUDE_WORDS = ["종신보험", "정기보험", "연금보험", "연금저축", "저축보험", "변액보험"];
const INTERNET_WORDS = ["인터넷", "인터넷가입", "인터넷설치", "인터넷변경", "인터넷약정", "약정만료", "초고속인터넷", "기가인터넷", "와이파이", "공유기", "IPTV", "인터넷티비", "인터넷TV", "통신사", "통신비", "통신요금", "통신요금명세서", "결합할인", "가족결합", "위약금", "KT인터넷", "SK브로드밴드", "SKB", "LG유플러스", "LGU+", "인터넷사은품"];
const FINANCE_WORDS = ["기업재무설계", "법인재무설계", "사업자재무설계", "법인컨설팅", "기업컨설팅", "가지급금", "이익잉여금", "가업승계", "법인전환", "정책자금", "기업자금", "운전자금", "시설자금", "중소기업자금", "법인세", "법인세절세", "사업자절세", "퇴직연금", "임원퇴직금", "경영인정기보험", "법인보험", "재무제표", "손익계산서", "재무상태표", "대차대조표", "재무분석"];
const CAR_LEASE_WORDS = ["자동차리스", "차량리스", "장기렌트", "장기렌트카", "신차장기렌트", "신차리스", "신차렌트", "법인리스", "개인사업자리스", "운용리스", "금융리스", "리스견적", "장기렌트견적", "리스승계", "렌트승계", "렌트몰"];
const RENTAL_WORDS = ["정수기", "정수기렌탈", "가전렌탈", "가전제품렌탈", "렌탈료", "렌탈약정", "약정만료", "공기청정기", "비데", "안마의자", "매트리스렌탈", "음식물처리기", "의류관리기", "스타일러", "에어드레서", "식기세척기", "얼음정수기", "직수정수기", "코웨이", "SK매직", "쿠쿠", "청호나이스", "웰스", "루헨스", "현대큐밍", "빌리조"];
const RENTAL_GENERIC_WORDS = ["렌탈료", "렌탈약정", "약정만료"];
const DEBT_RELIEF_WORDS = ["개인회생", "개인파산", "파산신청", "회생신청", "채무조정", "채무탕감", "빚탕감", "신용회복", "신용회복위원회", "워크아웃", "연체", "연체독촉", "독촉장", "지급명령", "압류", "가압류", "추심", "채권추심", "원리금감면", "법무법인성진"];
const PUBLIC_LOAN_WORDS = ["전세자금대출", "정부지원대출", "소상공인대출", "청년대출", "서민금융", "정책자금", "햇살론", "버팀목", "디딤돌", "미소금융"];
const PUBLIC_LOAN_LINK: AffiliateLink = {
  label: "🏛️ 서민금융진흥원·정부지원 금융 공식 안내 확인",
  href: "https://www.kinfa.or.kr",
  disclosure: "",
  official: true,
};
const OFFICE_RENTAL_WORDS = ["복합기", "복합기렌탈", "복합기임대", "사무실복합기", "컬러복합기", "레이저복합기", "프린터", "프린터렌탈", "프린터임대", "사무기기", "사무기기렌탈", "토너", "출력기", "JASOLUTION"];
const CAR_LEASE_BLOCK_WORDS = ["전기차", "아이오닉", "EV6", "EV9", "테슬라", "모델Y", "모델3"];
const OFFER_ORDER: OfferCode[] = ["TRAVEL", "MOVING", "HOME_SERVICE", "BUSINESS", "DEBT_RELIEF", "CREDIT", "CAR_INSURANCE", "INSURANCE", "INTERNET", "FINANCE", "CAR_LEASE", "RENTAL", "OFFICE_RENTAL"];

function squash(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

function hasWord(source: string, word: string): boolean {
  const q = squash(source);
  const token = squash(word);
  if (token === "전세") return /전세(?!계|자금)|전세계약/.test(q);
  if (token === "청소") return q.replace(/청소년/g, "").includes(token);
  if (token === "이사") return /이사(?!진)/.test(q);
  return q.includes(token);
}

const WELFARE_ADMIN = /정부지원금|정부지원|바우처|문화누리|장학금|복지급여|청소년|10대|주민센터|복지로|복지카드|국민행복카드|기초연금|기초생활|노인연금|월세지원|특별지원/;
const KINFA_SOLO_WORDS = ["햇살론", "버팀목", "디딤돌", "정책자금", "미소금융", "정부지원대출", "청년전세대출"];
const KINFA_DEBT_WORDS = ["연체", "독촉", "개인회생", "파산"];
const GOVERNMENT_CARD = /문화누리카드|문화누리|복지카드|국민행복카드/g;

function withoutPublicLoan(source: string): string {
  return PUBLIC_LOAN_WORDS.reduce((text, word) => text.split(word).join(" "), source);
}

function blocksAffiliate(text: string): boolean {
  const q = squash(text).replace(/정부지원대출/g, "");
  if (!q || !WELFARE_ADMIN.test(q)) return false;
  const travelVoucher = /바우처/.test(q) && /호텔|항공|숙박|여행|펜션|리조트/.test(q) && !/문화누리|복지|장학|청소년|주민센터|복지로|정부지원|10대|국민행복/.test(q);
  return !travelVoucher;
}

function kinfaSolo(query: string): AffiliateLink[] | null {
  if (!query || !hasAny(query, KINFA_SOLO_WORDS)) return null;
  if (!hasAny(query, KINFA_DEBT_WORDS)) return [PUBLIC_LOAN_LINK];
  const href = offerHref("DEBT_RELIEF", docSlug(query));
  if (!href) return [PUBLIC_LOAN_LINK];
  return [
    { label: OFFER_META.DEBT_RELIEF.label, href, disclosure: AFFILIATE_DISCLOSURE },
    PUBLIC_LOAN_LINK,
  ];
}

function creditSource(source: string): string {
  return source.replace(GOVERNMENT_CARD, " ");
}

function hasAny(source: string, words: readonly string[]): boolean {
  return words.some((word) => hasWord(source, word));
}

function mentionsInsurance(source: string): boolean {
  let q = squash(source);
  for (const word of INSURANCE_EXCLUDE_WORDS) q = q.split(word).join(" ");
  return INSURANCE_WORDS.some((word) => q.includes(squash(word)));
}

function matchCodes(source: string): OfferCode[] {
  if (!squash(source)) return [];
  const found: OfferCode[] = [];
  const carLease = hasAny(source, CAR_LEASE_WORDS);
  const officeRental = hasAny(source, OFFICE_RENTAL_WORDS);
  const debtRelief = hasAny(source, DEBT_RELIEF_WORDS);
  const loanFree = withoutPublicLoan(source);
  const rentalSpecific = RENTAL_WORDS.filter((word) => !RENTAL_GENERIC_WORDS.includes(word));
  const rental = hasAny(source, rentalSpecific) || (hasAny(source, RENTAL_GENERIC_WORDS) && !carLease && !officeRental);
  if (hasAny(source, MOVING_WORDS)) found.push("MOVING");
  if (hasAny(source, HOME_WORDS)) found.push("HOME_SERVICE");
  if (hasAny(source, TRAVEL_WORDS) && !(carLease && !hasAny(source, TRAVEL_WORDS.filter((word) => word !== "렌터카" && word !== "렌트카")))) found.push("TRAVEL");
  if (hasAny(source, BUSINESS_WORDS)) found.push("BUSINESS");
  if (debtRelief) found.push("DEBT_RELIEF");
  if (hasAny(creditSource(loanFree), CREDIT_WORDS) && !debtRelief) found.push("CREDIT");
  const carInsurance = hasAny(source, CAR_INSURANCE_WORDS);
  if (carInsurance) found.push("CAR_INSURANCE");
  if (!carInsurance && mentionsInsurance(source)) found.push("INSURANCE");
  if (hasAny(source, INTERNET_WORDS)) found.push("INTERNET");
  if (hasAny(loanFree, FINANCE_WORDS)) found.push("FINANCE");
  if (carLease) found.push("CAR_LEASE");
  if (rental) found.push("RENTAL");
  if (officeRental) found.push("OFFICE_RENTAL");
  return found;
}

export function documentAffiliateOffers(text: string, hint?: string | null, userQuery?: string | null): AffiliateLink[] {
  const query = compact(userQuery || "");
  const body = compact(`${hint || ""}\n${text}`);
  const plainQuery = squash(query);
  const insuranceBlocked = Boolean(query) && hasAny(query, INSURANCE_EXCLUDE_WORDS) && !mentionsInsurance(query);
  const solo = kinfaSolo(query);
  if (solo) return solo;
  if (blocksAffiliate(query)) return [];
  const queryLoan = hasAny(query, PUBLIC_LOAN_WORDS);
  let fromQuery = true;
  let chosen = matchCodes(query);
  if (plainQuery.includes("호텔") || plainQuery.includes("항공")) {
    chosen = chosen.filter((code) => code !== "HOME_SERVICE");
    if (!chosen.includes("TRAVEL")) chosen.unshift("TRAVEL");
  }
  if (chosen.length === 0 && !queryLoan) {
    if (blocksAffiliate(body)) return [];
    fromQuery = false;
    chosen = matchCodes(body);
  }
  if (insuranceBlocked) chosen = chosen.filter((code) => code !== "INSURANCE");
  if (hasWord(query, "보조금")) chosen = chosen.filter((code) => code !== "CREDIT");
  if (hasAny(`${query}\n${body}`, CAR_LEASE_BLOCK_WORDS)) chosen = chosen.filter((code) => code !== "CAR_LEASE");
  if (/제주/.test(squash(`${query}\n${body}`))) chosen = chosen.filter((code) => code !== "OFFICE_RENTAL");
  const focus = fromQuery ? query : body;
  const publicLoan = hasAny(focus, PUBLIC_LOAN_WORDS);
  const slug = docSlug(query || body);
  const ranked = OFFER_ORDER.filter((code) => chosen.includes(code));
  const links: AffiliateLink[] = [];
  for (const code of ranked) {
    if (links.length >= 2) break;
    const meta = OFFER_META[code];
    const href = offerHref(code, slug);
    if (!href) continue;
    links.push({
      label: meta.label,
      href,
      disclosure: AFFILIATE_DISCLOSURE,
    });
  }
  if (publicLoan) {
    const debt = chosen.includes("DEBT_RELIEF") ? links.find((item) => item.label.includes("개인회생")) : undefined;
    if (debt) {
      links.length = 0;
      links.push(debt, PUBLIC_LOAN_LINK);
    } else {
      links.unshift(PUBLIC_LOAN_LINK);
      if (links.length > 2) links.length = 2;
    }
  }
  return links;
}

export function documentAffiliateOffer(text: string, hint?: string | null): AffiliateLink | null {
  return documentAffiliateOffers(text, hint)[0] ?? null;
}
