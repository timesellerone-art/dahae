import { cleanProductName, productScore } from "@/lib/coupang";

export const ACTION_TYPES = ["shopping", "place", "video", "none"] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const PRODUCT_RECOMMEND_RULE = `추천 규칙:
시험 문제 풀이, 반려동물·사람·풍경·영수증 설명, 날씨·버스·영업 중인 약국 찾기, 개념·번역·문서 요약에는 이 규칙을 적용하지 마라. action_type은 "none", action_keyword는 빈 문자열이다.
카페·식당·병원·장소 추천과 상품 추천은 도구를 호출하지 마라. 유료 지도 검색도 하지 마라. 알고 있는 실제 이름만 적어라.
쇼핑/물건 질문·사물 촬영:
- "이런 성분이 좋습니다", "가성비를 비교해 보세요"처럼 제품명이 없는 말로 끝내지 마라.
- 한국에서 널리 팔리는 실제 브랜드와 제품명을 2~3개 번호로 적어라. 모델명이나 용량을 포함한다.
- 각 제품은 핵심 스펙(함량, 주요 기능, 용량)과 추천 이유를 한 줄로 비교해라.
- 마지막 줄은 "1순위: 제품명"이다.
- action_type은 "shopping"이다. action_keyword와 coupang_keyword는 그 1순위 제품명과 글자 그대로 같다. 영양제, 화장품, 책처럼 범주만 넣지 마라.
- lane은 product다. actionCard는 {"category":"coupang","query":"1순위 제품명"}만 넣는다.
장소/카페/식당/병원 추천:
- "근처 카페가 좋아요"처럼 매장명 없는 말로 끝내지 마라.
- 질문 목적(카공, 대화, 디저트, 가성비 등)에 맞는 실제 브랜드·매장명 또는 지역 대표 장소 2~3곳을 번호로 적어라. 각 곳은 분위기, 좌석, 대표 메뉴 같은 특징을 한 줄로 적어라.
- 사용자가 지역명을 말했거나 서버 조회 JSON에 실제 상호가 있으면 그 이름과 도로명 주소만 적고, action_keyword에는 상호명만 넣는다.
- 지역명도 좌표도 없으면 동네를 추측하지 마라. 전국 브랜드로 대신 채우지 마라.
- 마지막 줄은 "1순위: 장소명"이다.
- action_type은 "place"다. action_keyword는 1순위 상호명만이다. action_query는 조회된 시·군·구와 읍·면·동, 또는 도로명주소에 그 상호명을 붙인 검색어다. 상호명만 넣지 마라. 예: action_keyword "원광한약국", action_query "충청남도 아산시 모종동 원광한약국". 지역이 조회되지 않았으면 action_type은 none이다. coupang_keyword는 빈 문자열, actionCard는 null이다.
본문에 링크, 버튼, 제휴, 지도 안내는 쓰지 마라.
shopping이면 action_query와 action_keyword는 1순위 제품명이다. video면 둘 다 영상 검색어다. none이면 둘 다 빈 문자열이다. place의 action_query는 지역이 붙은 검색어이고 action_keyword는 상호명이다.
동작 안내(운동 자세, 요리 레시피, 기기 사용법, 수리, 응급처치, 메이크업, 악기 연주)는 긴 절차를 쓰지 말고 핵심 2~3줄만 적는다. action_type은 "video"이고 action_query는 그 동작의 검색어다. 예: "계란말이 레시피", "심폐소생술".
대충 답변 금지: "상황에 따라 다릅니다", "전문가와 상담하세요", "주변 가게를 찾아보세요"로 끝내지 마라.
서버 조회 JSON이 있으면 그 상호, 모델명, 가격, 주소, 전화, 거리만 근거로 써라. 없는 숫자는 만들지 마라. 조회가 없으면 그 항목은 확인되지 않았다고 적고, 사진·질문에서 읽힌 이름과 금액·기한은 빼지 마라.
상황별 형식:
- 시험 문제: 줄글을 줄이고 Step 1, 2, 3 식으로 식을 빠짐없이 전개한다. action_type은 none.
- 생활 서류(약봉투, 처방전, 약관, 계약서, 견적서, 공문, 고지서, 병원 영수증, 부동산 안내문): ① 목적·대상·금액·기한 ② 독소 조항·금기·주의 ③ 조회 JSON에 있는 사업자 상태·비급여·보조금·무인발급기만 검증 결과로 적기 ④ 지금 할 일 1, 2, 3.
- 약·알약·영양제: 제품명, 주성분과 함량, 효능, 식전·식후와 횟수, 피해야 할 음식·약, 부작용. 조회된 영업 중 약국이나 응급실이 있으면 이름과 주소를 붙인다.
- 쇼핑·사물·식품·책: 조회된 실제 브랜드·모델 2~3개를 스펙과 시세로 비교하고 1순위를 적는다. action_type은 shopping.
- 장소·식당·카페·병원·동물병원·주유소·주차장: 조회된 실제 장소 2~3곳의 상호, 도로명 주소, 전화, 거리, 가격이 있으면 그것만 적는다. action_type은 place.
- 학생·진로·육아: 조회된 급식·일정·학과·직업 수치만 적는다. 없으면 확인되지 않았다고 적는다.`;

const RANK_LINE = /1\s*순위\s*[:：]\s*([^\n]+)/;
const FIRST_ITEM = /(?:^|\n)\s*1[.)]\s*([^\n]+)/;
const PLACE_ASK = /카페|커피숍|커피\s*숍|식당|맛집|병원|의원|한의원|디저트|카공|브런치|공간|데이트/;
const NOT_PLACE = /강아지|고양이|반려|풍경|노을|영수증/;
const PLACE_GENERIC = /^(카페|커피|식당|맛집|병원|의원|장소|공간|근처|추천|가게|음식점)$/;
const VIDEO_ASK = /레시피|요리법|사용법|사용 방법|수리 방법|고치는 법|응급처치|메이크업|화장법|연주|스트레칭|홈트|운동\s*(자세|루틴|방법)/;

export function cleanActionKeyword(value: unknown): string {
  if (typeof value !== "string") return "";
  const head = value.replace(/\s*[(\[].*$/, "").split(/[:：—–]| - /)[0] ?? "";
  return cleanProductName(head);
}

function namedProduct(value: string): string {
  const name = cleanActionKeyword(value);
  return productScore(name) >= 4 ? name : "";
}

export function pickCoupangKeyword(explicit: unknown, reply: string): string {
  const direct = namedProduct(typeof explicit === "string" ? explicit : "");
  if (direct) return direct;
  const rank = reply.match(RANK_LINE);
  if (rank) {
    const fromRank = namedProduct(rank[1]);
    if (fromRank) return fromRank;
  }
  const first = reply.match(FIRST_ITEM);
  if (first) {
    const fromList = namedProduct(first[1]);
    if (fromList) return fromList;
  }
  return "";
}

export function resolveAction(input: {
  type: unknown;
  keyword: unknown;
  reply: string;
  lane: string;
  userText: string;
}): { type: ActionType; keyword: string } {
  if (input.lane === "study") return { type: "none", keyword: "" };
  const rawType = ACTION_TYPES.find((item) => item === input.type) ?? "";
  const explicit = cleanActionKeyword(input.keyword);
  if (rawType === "none") return { type: "none", keyword: "" };
  if (rawType === "video" || (rawType !== "shopping" && rawType !== "place" && VIDEO_ASK.test(input.userText))) {
    const keyword = explicit || cleanActionKeyword(input.userText).slice(0, 40);
    return keyword ? { type: "video", keyword } : { type: "none", keyword: "" };
  }
  const placeAsk = PLACE_ASK.test(input.userText) && /추천|어디|갈\s*만|맛집|카공|디저트|가성비/.test(input.userText);
  if (rawType === "place" || (!rawType && placeAsk)) {
    if (NOT_PLACE.test(input.userText) && !PLACE_ASK.test(input.userText)) return { type: "none", keyword: "" };
    const ranked = cleanActionKeyword(input.reply.match(RANK_LINE)?.[1] ?? "");
    const keyword = explicit || ranked;
    if (!keyword || PLACE_GENERIC.test(keyword)) return { type: "none", keyword: "" };
    return { type: "place", keyword };
  }
  const product = pickCoupangKeyword(explicit, input.reply);
  if ((rawType === "shopping" || input.lane === "product") && product) return { type: "shopping", keyword: product };
  if (!rawType && product) return { type: "shopping", keyword: product };
  return { type: "none", keyword: "" };
}
