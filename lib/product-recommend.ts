const GENERIC_PRODUCT = new Set([
  "프로틴바",
  "단백질바",
  "프로틴",
  "과자",
  "음료",
  "생수",
  "우유",
  "빵",
  "라면",
  "상품",
  "제품",
  "간식",
  "음식",
  "영양제",
  "건강식품",
  "추천상품",
  "추천 상품",
  "마트",
  "식품",
]);

const ASK_NOISE = /사달라고|조르|사진이야|사진|알려\s*줘|추천|최저가|해\s*줘|부탁|검색어/;

export function cleanProductName(value: string): string {
  const line = value
    .split("\n")
    .map((item) => item.trim())
    .find(Boolean);
  if (!line || /^https?:\/\//i.test(line)) return "";
  return line
    .replace(/^검색어:\s*/, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[🛒🎁]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function productScore(value: string): number {
  const name = cleanProductName(value);
  if (name.length < 2) return -20;
  const compact = name.replace(/\s/g, "");
  if (GENERIC_PRODUCT.has(name) || GENERIC_PRODUCT.has(compact)) return -10;
  let score = 0;
  if (/\d+\s?(g|mg|kg|ml|l|팩|개입|개|포|입)\b/i.test(name)) score += 4;
  if (name.split(" ").length >= 2) score += 3;
  if (name.length >= 8) score += 2;
  if (name.length <= 3) score -= 2;
  if (ASK_NOISE.test(name)) score -= 6;
  return score;
}

export const ACTION_TYPES = ["shopping", "place", "video", "none"] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const PRODUCT_RECOMMEND_RULE = `추천 규칙:
반려동물·사람·풍경·영수증 설명, 날씨·버스·영업 중인 약국 찾기, 개념·번역·문서 요약에는 이 규칙을 적용하지 마라. action_type은 "none", action_keyword는 빈 문자열이다.
카페·식당·병원·장소 추천과 상품 추천은 도구를 호출하지 마라. 유료 지도 검색도 하지 마라. 알고 있는 실제 이름만 적어라.
쇼핑/물건 질문·사물 촬영:
- "이런 성분이 좋습니다", "가성비를 비교해 보세요"처럼 제품명이 없는 말로 끝내지 마라.
- 한국에서 널리 팔리는 실제 브랜드와 제품명을 2~3개 번호로 적어라. 모델명이나 용량을 포함한다.
- 각 제품은 핵심 스펙(함량, 주요 기능, 용량)과 추천 이유를 한 줄로 비교해라. 순위 꼬리표는 쓰지 마라.
- action_type은 "none"이다. action_keyword는 빈 문자열이다. 영양제, 화장품, 책처럼 범주만 넣지 마라.
- lane은 product다. actionCard는 null로 둔다.
장소/카페/식당/병원 추천:
- 항공·호텔·숙박·여행, 병원, 업체 비교와 그 후속 질문에서는 특정 호텔·병원·업체 이름을 3곳 나열하지 마라. 취소·환불 규정, 조식·세금 포함 여부, 체크인 시간처럼 예약 전에 확인할 점만 짧게 적어라. 호텔·숙박 답변에 인테리어, 청소, 시공, 수리 단어를 넣지 마라. action_type은 none이고 action_keyword와 action_query는 빈 문자열이다.
- 카페·식당만 매장명을 적는다. "근처 카페가 좋아요"처럼 매장명 없는 말로 끝내지 마라.
- 카페·식당은 질문 목적(카공, 대화, 디저트, 가성비 등)에 맞는 실제 브랜드·매장명 2~3곳을 번호로 적어라. 각 곳은 분위기, 좌석, 대표 메뉴 같은 특징을 한 줄로 적어라. 호텔·병원·업체에는 이 나열을 쓰지 마라.
- 사용자가 지역명을 말했거나 서버 조회 JSON에 실제 상호가 있으면 그 매장의 이름과 주소만 적는다. 사용자 GPS 시·도를 다른 지역 매장에 붙이지 마라.
- 지역명도 좌표도 없으면 동네를 추측하지 마라. 전국 브랜드로 대신 채우지 마라.
- 순위 꼬리표는 쓰지 마라. action_keyword는 상호명만이다.
- action_type은 "place"다. action_query는 그 매장 주소의 시·군·구와 상호명만 붙인다. 시·도 이름은 빼라. 예: action_keyword "마블식당", action_query "서초구 마블식당". action_keyword "온궁한정식", action_query "아산시 온궁한정식". 매장 주소가 없으면 action_type은 none이다. actionCard는 null이다.
본문에 링크, 버튼, 제휴, 지도 안내는 쓰지 마라.
상품 비교의 action_type은 none이고 action_query와 action_keyword는 빈 값이다. video면 둘 다 영상 검색어다. none이나 null이면 둘 다 빈 값이다. place의 action_query는 지역이 붙은 검색어이고 action_keyword는 상호명이다.
secondary_action_type은 shopping, place, null 중 하나다. 버튼이 없으면 action_type과 secondary_action_type을 null로 둔다. 억지로 버튼을 붙이지 마라.
버튼은 아래 셋 중 하나만 고른다.
- 규칙 A: 요리·베이킹 레시피, 헬스·웨이트·홈트 루틴, 가전·자동차 청소와 필터·부품 교체, 메이크업·헤어·네일 튜토리얼, 셀프 인테리어·공구·캠핑·낚시 세팅처럼 방법 영상과 재료·도구 구매가 둘 다 필요할 때만 action_type은 "video", secondary_action_type은 "shopping"이다. action_query는 영상 검색어, secondary_action_query는 네이버 쇼핑 조회에 있는 실제 품목명이다. 예: "김치찌개 레시피"와 "김치찌개용 돼지고기 앞다리살 묵은지".
- 규칙 B: 버튼은 하나만. 응급처치·화상·심폐소생술·맨몸 스트레칭·스마트폰·PC·와이파이 설정·앱 사용법·악기 운지법은 action_type "video"만 두고 secondary_action_type은 null이다. 사물·영양제·식품·책 촬영과 제품 비교는 action_type "shopping"만. 약국·병원·동물병원·주유소·식당·카페·주차장·도서관·무인민원발급기는 action_type "place"만.
- 규칙 C: 공문·고지서·계약서·보험 약관·처방전, 날씨·미세먼지·급식·학사일정·진로 상담은 action_type과 secondary_action_type을 모두 null로 둔다.
동작 안내는 긴 절차 대신 핵심 2~3줄만 적는다.
대충 답변 금지: "상황에 따라 다릅니다", "전문가와 상담하세요", "주변 가게를 찾아보세요"로 끝내지 마라.
서버 조회 JSON이 있으면 그 상호, 모델명, 가격, 주소, 전화, 거리만 근거로 써라. 없는 숫자는 만들지 마라. 조회가 없으면 그 항목은 확인되지 않았다고 적고, 사진·질문에서 읽힌 이름과 금액·기한은 빼지 마라.
상황별 형식:
- 생활 서류(약봉투, 처방전, 약관, 계약서, 견적서, 공문, 고지서, 병원 영수증, 영양성분표, 책 표지): ① 목적·대상·금액·기한 ② 독소 조항·금기·주의 ③ 조회 JSON에 있는 사업자 상태·식약처·보조금·무인발급기·도서관만 검증 결과로 적기 ④ 지금 할 일 1, 2, 3. action_type은 none.
- 약·알약·영양제: 제품명, 주성분과 함량, 효능, 식전·식후와 횟수, 피해야 할 음식·약, 부작용. 조회된 영업 중 약국이나 응급실이 있으면 이름과 주소를 붙인다.
- 쇼핑·사물·식품·책: 조회된 실제 브랜드·모델 2~3개를 스펙과 시세로 비교한다. 순위 꼬리표는 쓰지 마라. action_type은 none.
- 항공·호텔·숙박·병원·업체: 상호를 나열하지 말고 예약 전 확인 항목만 적는다. action_type은 none.
- 식당·카페·주유소·주차장: 조회된 실제 장소 2~3곳의 상호, 도로명 주소, 전화, 거리, 가격이 있으면 그것만 적는다. action_type은 place.
- 학생·진로·육아: 조회된 급식·일정·학과·직업 수치만 적는다. 없으면 확인되지 않았다고 적는다.`;

const RANK_LINE = /1\s*순위\s*[:：]\s*([^\n]+)/;
const FIRST_ITEM = /(?:^|\n)\s*1[.)]\s*([^\n]+)/;
const PLACE_ASK = /카페|커피숍|커피\s*숍|식당|맛집|병원|의원|한의원|디저트|카공|브런치|공간|데이트/;
const NOT_PLACE = /강아지|고양이|반려|풍경|노을|영수증/;
const PLACE_GENERIC = /^(카페|커피|식당|맛집|병원|의원|장소|공간|근처|추천|가게|음식점)$/;
const VIDEO_ONLY = /응급\s*처치|응급처치|화상|심폐소생|맨몸|와이파이|wi-?fi|운지|앱\s*사용|스마트폰.{0,8}설정|컴퓨터.{0,8}설정|pc\s*설정/i;
const DUAL_HOWTO = /레시피|요리|베이킹|홈\s*트|홈트|헬스|웨이트|덤벨|벤치|스쿼트|필터|부품\s*교체|세정|청소|메이크업|화장법|헤어|네일|인테리어|공구|캠핑|낚시|셀프\s*수리|수리/;
const HOW_TO = /방법|레시피|자세|루틴|튜토리얼|하는\s*법|어떻게|교체|수리|청소|세정|요리|베이킹|홈\s*트|홈트|메이크업|화장|네일|헤어|공구|캠핑|낚시|인테리어|웨이트|헬스|덤벨/;
const INFO_ONLY = /날씨|미세먼지|급식|학사|진로|고지서|계약서|약관|처방전|공문|세금\s*고지/;

export const SECONDARY_TYPES = ["shopping", "place", "none"] as const;
export type SecondaryType = (typeof SECONDARY_TYPES)[number];

export function videoOnlyAsk(text: string): boolean {
  if (VIDEO_ONLY.test(text)) return true;
  return /스트레칭/.test(text) && !/홈\s*트|홈트|웨이트|덤벨|헬스/.test(text);
}

export function allowsVideoShopping(text: string): boolean {
  return DUAL_HOWTO.test(text) && HOW_TO.test(text) && !videoOnlyAsk(text) && !INFO_ONLY.test(text);
}

function supplyQuery(text: string, hinted: string): string {
  const named = namedProduct(hinted);
  if (named) return named;
  const clean = cleanActionKeyword(hinted);
  if (clean && productScore(clean) >= 2 && !/레시피|방법|루틴|튜토리얼|하는\s*법/.test(clean)) return clean;
  if (/레시피|요리|베이킹/.test(text)) return "식재료";
  if (/홈\s*트|홈트|웨이트|덤벨|헬스/.test(text)) return "홈트 덤벨";
  if (/필터|청소|세정/.test(text)) return "교체 필터";
  if (/메이크업|화장|네일|헤어/.test(text)) return "메이크업";
  if (/수리|공구/.test(text)) return "공구세트";
  if (/캠핑/.test(text)) return "캠핑용품";
  if (/낚시/.test(text)) return "낚시용품";
  if (/인테리어/.test(text)) return "인테리어 부자재";
  return "";
}

export function cleanActionKeyword(value: unknown): string {
  if (typeof value !== "string") return "";
  const head = value.replace(/\s*[(\[].*$/, "").split(/[:：—–]| - /)[0] ?? "";
  return cleanProductName(head);
}

function namedProduct(value: string): string {
  const name = cleanActionKeyword(value);
  return productScore(name) >= 4 ? name : "";
}

export function pickProductKeyword(explicit: unknown, reply: string): string {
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
  const rawType = ACTION_TYPES.find((item) => item === input.type) ?? "";
  const explicit = cleanActionKeyword(input.keyword);
  if (rawType === "none") return { type: "none", keyword: "" };
  if (rawType === "video") {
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
  const product = pickProductKeyword(explicit, input.reply);
  if ((rawType === "shopping" || input.lane === "product") && product) return { type: "shopping", keyword: product };
  if (!rawType && product) return { type: "shopping", keyword: product };
  return { type: "none", keyword: "" };
}

function readKind(value: unknown): string {
  if (value == null) return "none";
  if (typeof value !== "string") return "";
  const text = value.trim().toLowerCase();
  if (!text || text === "null" || text === "none") return "none";
  return text;
}

export function resolveButtons(input: {
  type: unknown;
  keyword: unknown;
  secondaryType: unknown;
  secondaryQuery: unknown;
  shopHint?: string;
  reply: string;
  lane: string;
  userText: string;
}): { type: ActionType; keyword: string; secondaryType: SecondaryType; secondaryQuery: string } {
  const empty = { type: "none" as const, keyword: "", secondaryType: "none" as const, secondaryQuery: "" };
  if (INFO_ONLY.test(input.userText)) return empty;
  const primary = resolveAction({
    type: readKind(input.type) === "none" ? "none" : input.type,
    keyword: input.keyword,
    reply: input.reply,
    lane: input.lane,
    userText: input.userText,
  });
  const videoOnly = videoOnlyAsk(input.userText);
  const dual = allowsVideoShopping(input.userText);
  let type = primary.type;
  let keyword = primary.keyword;
  if ((videoOnly || dual) && type !== "video") {
    const videoWord = cleanActionKeyword(input.userText).slice(0, 40);
    if (videoWord) {
      type = "video";
      keyword = videoWord;
    }
  }
  if (videoOnly) return { type, keyword: type === "none" ? "" : keyword, secondaryType: "none", secondaryQuery: "" };
  if (dual && type === "video") {
    const hinted = typeof input.secondaryQuery === "string" ? input.secondaryQuery : "";
    const supply = supplyQuery(input.userText, `${hinted} ${input.shopHint ?? ""}`.trim());
    return { type, keyword, secondaryType: supply ? "shopping" : "none", secondaryQuery: supply };
  }
  return {
    type,
    keyword: type === "none" ? "" : keyword,
    secondaryType: "none",
    secondaryQuery: "",
  };
}
