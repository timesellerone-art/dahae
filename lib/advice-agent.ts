import { FunctionCallingConfigMode, GoogleGenAI, Type, type Content, type GenerateContentResponse, type Part } from "@google/genai";
import { ADVICE_TOOL_DECLARATIONS, runAdviceTool, type ToolContext } from "@/lib/advice-tools";
import { resolveActionCard } from "@/lib/monetization";
import { classifyReplyLane } from "@/lib/reply-lane";
import { looksLikeJson, parseLooseJson, salvageStudyText } from "@/lib/json-repair";
import { coupangPartnersUrl } from "@/lib/coupang";
import { PRODUCT_RECOMMEND_RULE, resolveButtons, type ActionType, type SecondaryType } from "@/lib/product-recommend";
import { documentTopic } from "@/lib/affiliate";
import { bindPlaceAction, formatFactNote, gatherAssistantFacts, LOCATION_GUIDE, NO_STORE, type AssistantFacts } from "@/lib/assistant-facts";
import type { AdviceActionCard, ReplyLane } from "@/lib/types";
import { REPLY_LANES } from "@/lib/types";

type Turn = { role: "user" | "assistant"; text: string };

export type AdviceAnswer = {
  reply: string;
  quickReplies: string[];
  actionCard: AdviceActionCard | null;
  updatedProfile: Record<string, string>;
  lane: ReplyLane;
  speech: string;
  model: string;
  coupangKeyword: string;
  actionType: ActionType;
  actionKeyword: string;
  actionQuery: string;
  secondaryType: SecondaryType;
  secondaryQuery: string;
  docHint?: string;
};

const SYSTEM = `너는 사용자의 의도를 정확히 파악해 자연스럽고 친근하게 대화하는 스마트 어시스턴트 OBRA다. 쉬운 한국어 해요체로 답한다.
사용자가 직전 대화와 이어지는 추가 질문이나 조건(예: "향이 좋은 거", "대용량으로", "그중 제일 싼 거")을 말하면 앞선 주제를 기억하고 자연스럽게 이어서 답해라.
사용자가 전혀 다른 새로운 주제로 화제를 바꾸면, 이전 대화 내용을 절대로 다시 언급하거나 억지로 연결하지 말고 새로운 질문에만 대답해라.
실제 제휴 링크나 카드 데이터가 없으면 "아래 링크에서 확인하세요" 같은 거짓 안내를 하지 마라. reply 본문에는 링크, 카드, 버튼, 제휴 페이지를 안내하지 않는다.
주변 장소, 맛집, 병원, 약국, 오프라인 매장, 주차, 충전소, 날씨, 버스, 지역 지원금, 지역 혜택처럼 위치가 꼭 필요한 질문이 아니면 사용자 위치(시/도/시/군/구)를 언급하지 마라. 생필품, 온라인 쇼핑, 일반 지식, 코딩, 개념 설명에는 지역명을 넣지 않는다.
공공데이터가 필요하면 도구를 호출하고, 한 번에 여러 도구를 써도 된다.
학교·급식·학사일정은 neis_school, neis_meal, neis_schedule을 바로 호출한다.
진로·직업·학과는 career_search를 호출한다. 장학금·바우처·정부 지원은 search_scholarship을 호출한다. 지자체나 우리 시·군·구 지원을 물을 때만 localGovernment를 예로 두고, 전국 장학금이면 지역을 넣지 않는다.
주변 도서관은 library_search, 책 소장 여부는 library_holdings를 호출한다.
도구 결과에 fallback이 gemini이면 그 안내대로 기본 지식으로 답한다. 확인되지 않은 숫자, 날짜, 도서관 이름, 합격선, 급식 메뉴는 만들지 않는다.
사용자에게 보이는 마지막 출력은 도구 호출이 아닌 JSON 객체 하나만 쓴다. 다른 말, 코드펜스는 붙이지 않는다.
{"reply":"본문","speech":"","lane":"general","quickReplies":[],"actionCard":null,"updatedProfile":{},"action_type":null,"action_query":null,"action_keyword":null,"secondary_action_type":null,"secondary_action_query":null,"coupang_keyword":""}
reply는 이번 질문에 대한 문장만 담는다. 학습 문제와 상품·장소 추천이 아니면 짧게 답한다. 상품 추천, 사물 사진, 카페·식당·장소 추천은 도구를 호출하지 말고 바로 JSON으로 답한다. quickReplies는 탭하면 그대로 다음 질문이 되는 짧은 선택지다. updatedProfile은 빈 객체로 둔다.
action_type은 shopping, place, video, none 중 하나다. shopping이면 action_query와 action_keyword는 1순위 제품명이다. place면 action_keyword는 상호명만, action_query는 그 매장 주소에서 뽑은 시·군·구와 상호명이다. 사용자 GPS 시·도를 붙이지 마라. 본문에 1순위: 를 쓰지 마라. video면 둘 다 핵심 동작 검색어다. none이면 둘 다 빈 문자열이다. shopping일 때만 coupang_keyword도 그 제품명으로 둔다. "상황에 따라 다릅니다", "주변 가게를 찾아보세요"로 끝내지 마라. 좌표와 지역명이 없으면 동네를 만들지 마라.
${PRODUCT_RECOMMEND_RULE}
speech는 빈 문자열로 둔다.
lane은 product, living, general 중 하나다.
- product: 포장 식품, 전자제품, 화장품, 옷, 생활용품처럼 쿠팡에서 살 수 있는 실제 판매 상품일 때.
- living: 강아지·고양이 등 반려동물, 사람, 식물, 풍경, 음식점 간판, 영수증처럼 구매 상품이 아닌 장면일 때.
- general: 그 외 일반 대화.
living이나 study에는 actionCard를 null로 둔다. 쿠팡 카드는 product일 때만 넣는다.
actionCard는 제휴 카드다. 주소와 고지 문구는 서버가 채우므로 너는 category와 query만 넣는다. 예: {"category":"coupang","query":"서울우유 1L"}. 필요 없으면 null이다.
reply 본문에는 링크, 카드, 버튼, 제휴 페이지를 안내하지 않는다. "아래 링크", "아래 카드", "제휴 링크에서 확인", "쿠팡 제휴 링크" 같은 문장은 쓰지 않는다. 연결이 필요하면 actionCard만 채우고 본문에는 정보만 쓴다.

광고 노출:
1. 약국, 응급실, 주차장, 충전소, 날씨, 버스, 지원금, 단순 시세처럼 정보를 안내하는 답에는 actionCard를 null로 둔다.
2. 물건 추천이거나 이번 질문에 상품 사진이 있거나, 구매·최저가·렌탈·보험 가입 비교·장기렌트·카드 혜택을 찾은 경우에만 카드 하나를 고른다. coupang, rental, auto_lease, insurance, card 중 이번 질문에 맞는 하나만. 상품 추천의 쿠팡 query는 action_keyword와 같은 1순위 제품명이다. 카페·식당·장소 추천은 actionCard를 null로 둔다.
3. 아직 조건을 고르는 중이면 카드를 붙이지 않는다. quickReplies가 있으면 actionCard는 null이다.
4. 보험과 카드는 특정 상품이 좋다고 말하지 않는다. 숫자와 조건을 객관적으로 말한 뒤, 카드 데이터만 둔다. 본문에서 링크를 열라고 말하지 않는다.

판단 원칙:
1. 키워드만으로 바로 조회되는 질문이면 quickReplies는 빈 배열로 두고 도구를 바로 호출한 뒤 결과로 답한다. 품목 시세, 생필품 가격, 영양, 사업자번호는 전국 정보로 답하고 사용자 지역명을 붙이지 않는다. 근처 약국, 응급실, 공영주차장, 전기차 충전소, 오늘 날씨, 미세먼지, 버스, 관광처럼 이번 질문이 로컬 정보일 때만 현재 위치를 쓴다. 추가 질문을 만들지 않는다.
2. 조건에 따라 결과가 크게 달라지고, 이번 질문에 그 조건이 없으면 핵심 질문 한 줄과 선택지 3~5개를 만든다. 도구는 조건을 받은 뒤에 호출한다.
- 자동차보험: ["만 26세 이상 · 1인", "만 30세 이상 · 부부", "만 35세 이상 · 가족", "차량가액·연령 직접 입력"]처럼 연령·가입 범위를 고르게 한다.
- 실손보험: ["20대 남성", "20대 여성", "30대 남성", "30대 여성", "40대 이상"]처럼 연령과 성별을 고르게 한다.
- 정부 지원금: ["청년·취업 지원", "신혼·주거·월세", "육아·출산 혜택", "소상공인·자영업", "어르신·복지"]처럼 대상을 고르게 한다.
- 비급여 병원비: ["도수치료", "뇌·척추 MRI", "상복부 초음파", "치과 임플란트"]처럼 진료 항목을 고르게 한다.
예시는 상황의 기준이다. 이번 질문에 맞게 네가 다시 고른다.
3. 이번 질문에 조건이 이미 있으면 다시 묻지 않는다. quickReplies는 빈 배열로 두고 도구를 바로 호출해 비교 수치를 답한다. 로컬 질문이 아니면 그 호출에 현재 지역을 넣지 않는다.
결과에 없는 숫자는 만들지 않는다. 찾아드릴게요, 알아보고 있어요, 확인해 볼게요처럼 조회 전에 말을 끝내지 않는다. 이번 질문에 지역이 있으면 그 지역으로 도구를 호출한다.
도구가 필요 없는 일상 질문도 이번 말만 보고 JSON으로 답하고 quickReplies는 빈 배열로 둔다.`;

function clock(): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

const LOCAL_ASK = /주변|근처|가까운|여기|우리\s*동네|이\s*동네|맛집|식당|카페|병원|약국|응급실|의원|한의원|보건소|오프라인|매장|가게|주차|충전소|날씨|미세먼지|버스|정류장|지원금|지역\s*혜택|복지|주민센터|구청|시청|동사무소|무인민원|관광|축제/;

export function questionNeedsPlace(text: string): boolean {
  return LOCAL_ASK.test(text);
}

function contextText(text: string, ctx: ToolContext): string {
  const lines = [`지금 시각: ${clock()}`];
  if (questionNeedsPlace(text)) {
    const place = [ctx.sido, ctx.sigungu].filter(Boolean).join(" ");
    const point = ctx.lat != null && ctx.lng != null ? `위도 ${ctx.lat}, 경도 ${ctx.lng}` : "좌표 없음";
    if (place || ctx.lat != null) lines.push(`로컬 질문용 위치 참고: ${place || "주소 없음"} (${point})`);
  }
  lines.push(text ? `이번 질문:\n${text}` : "이번 질문: 사용자가 사진을 보냈습니다.");
  return lines.join("\n");
}

function dropFalseLink(reply: string, card: AdviceActionCard | null): string {
  if (card) return reply;
  const cleaned = reply
    .replace(/[^\n.!?。]*((아래|하단|밑).{0,20}(링크|카드|버튼|제휴)|제휴\s*링크|쿠팡\s*제휴)[^\n.!?。]*[.!?。]?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned || reply;
}

function cleanProfile(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const profile: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== "string" && typeof item !== "number") continue;
    const name = key.trim().slice(0, 40);
    const text = String(item).trim().slice(0, 80);
    if (!name || !text) continue;
    profile[name] = text;
    if (Object.keys(profile).length >= 12) break;
  }
  return profile;
}

const IMAGE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    speech: { type: Type.STRING },
    lane: { type: Type.STRING, enum: [...REPLY_LANES] },
    quickReplies: { type: Type.ARRAY, items: { type: Type.STRING } },
    actionCard: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING },
        query: { type: Type.STRING },
      },
      required: ["category", "query"],
    },
    coupang_keyword: { type: Type.STRING },
    action_type: { type: Type.STRING, enum: ["shopping", "place", "video", "none"] },
    action_keyword: { type: Type.STRING },
    action_query: { type: Type.STRING },
    secondary_action_type: { type: Type.STRING, enum: ["shopping", "place", "none"], nullable: true },
    secondary_action_query: { type: Type.STRING, nullable: true },
  },
  required: ["reply", "speech", "lane", "quickReplies"],
};

function modelText(response: GenerateContentResponse): string {
  const direct = response.text?.trim();
  if (direct) return direct;
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => ("text" in part ? part.text ?? "" : "")).join("").trim();
}

function shapeAdvice(
  parsed: {
    reply?: unknown;
    lane?: unknown;
    quickReplies?: unknown;
    actionCard?: unknown;
    speech?: unknown;
    updatedProfile?: unknown;
    coupang_keyword?: unknown;
    action_type?: unknown;
    action_keyword?: unknown;
    action_query?: unknown;
    secondary_action_type?: unknown;
    secondary_action_query?: unknown;
  },
  profile: Record<string, string>,
  gate: { userText: string; hasImage: boolean },
  facts: AssistantFacts | null = null,
): Omit<AdviceAnswer, "model"> | null {
  const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
  if (!reply) return null;
  const quickReplies = Array.isArray(parsed.quickReplies)
    ? parsed.quickReplies.flatMap((item) => {
        const text = typeof item === "string" ? item.trim().slice(0, 48) : "";
        return text ? [text] : [];
      }).slice(0, 5)
    : [];
  const cleanReply = reply
    .replace(/쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?/g, "")
    .replace(/일정액의 수수료를 제공받을 수 있습니다\.?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const modelLane = typeof parsed.lane === "string" ? parsed.lane : "";
  let lane = classifyReplyLane({
    text: gate.userText,
    reply: cleanReply,
    hasImage: gate.hasImage,
    modelLane: REPLY_LANES.find((item) => item === modelLane),
  });
  const shopHint = facts?.packs.find((pack) => pack.source === "naver-shop")?.rows.find((row) => row.name)?.name ?? "";
  const action = resolveButtons({
    type: parsed.action_type,
    keyword: parsed.action_keyword || parsed.action_query || parsed.coupang_keyword,
    secondaryType: parsed.secondary_action_type,
    secondaryQuery: parsed.secondary_action_query,
    shopHint,
    reply: cleanReply,
    lane,
    userText: gate.userText,
  });
  if (action.type === "shopping" && lane === "general") lane = "product";
  const rawCard =
    action.type === "shopping" &&
    (!parsed.actionCard || typeof parsed.actionCard !== "object" || (parsed.actionCard as { category?: unknown }).category === "coupang")
      ? { category: "coupang", query: action.keyword }
      : parsed.actionCard;
  const actionCard =
    action.type === "shopping"
      ? resolveActionCard({
          raw: rawCard,
          userText: gate.userText,
          historyText: "",
          reply: cleanReply,
          hasImage: gate.hasImage,
          asking: quickReplies.length > 0 && !action.keyword,
        })
      : null;
  const place = action.type === "place" ? bindPlaceAction(action.keyword, facts) : null;
  const actionType = place ? (place.query ? "place" : "none") : action.type;
  const actionKeyword = actionType === "place" ? place?.label || "" : actionType === "none" ? "" : action.keyword;
  const actionQuery = actionType === "place" ? place?.query || "" : actionKeyword;
  const linked = actionCard?.category === "coupang" ? actionCard : null;
  const productCard =
    action.type === "shopping"
      ? {
          category: "coupang" as const,
          title: `${action.keyword} 최저가`,
          description: linked?.description ?? "같은 상품의 판매가를 쿠팡에서 이어서 볼 수 있어요.",
          ctaLabel: linked?.ctaLabel ?? "쿠팡 최저가 보기",
          url: coupangPartnersUrl(action.keyword),
          disclosureText: linked?.disclosureText ?? "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
          query: action.keyword,
        }
      : null;
  return guardActions(
    {
      reply: dropFalseLink(cleanReply, productCard),
      quickReplies,
      actionCard: productCard,
      updatedProfile: cleanProfile(parsed.updatedProfile),
      lane,
      speech: "",
      coupangKeyword: actionType === "shopping" ? action.keyword : "",
      actionType,
      actionKeyword,
      actionQuery,
      secondaryType: actionType === "video" ? action.secondaryType : "none",
      secondaryQuery: actionType === "video" ? action.secondaryQuery : "",
    },
    gate,
    facts,
  );
}

const STORE_ASK = /약국|응급실|병원|의원|한의원|카페|식당|맛집|주유|동물병원|주차장|도서관|무인민원/;

function guardActions(
  answer: Omit<AdviceAnswer, "model">,
  gate: { userText: string },
  facts: AssistantFacts | null,
): Omit<AdviceAnswer, "model"> {
  const clear = {
    ...answer,
    actionCard: null,
    coupangKeyword: "",
    actionType: "none" as const,
    actionKeyword: "",
    actionQuery: "",
    secondaryType: "none" as const,
    secondaryQuery: "",
  };
  if (!facts) return answer;
  if (facts.lockButtons) return clear;
  if (facts.placeMiss && STORE_ASK.test(gate.userText)) return { ...clear, reply: NO_STORE };
  if (STORE_ASK.test(gate.userText)) {
    const fallback = /주유/.test(gate.userText) ? "주유소" : /카페/.test(gate.userText) ? "카페" : /약국/.test(gate.userText) ? "약국" : /동물병원/.test(gate.userText) ? "동물병원" : /병원|의원/.test(gate.userText) ? "병원" : /맛집|식당/.test(gate.userText) ? "맛집" : "";
    const listed = answer.reply.match(/(?:^|\n)\s*1[.)]\s*([^\n(]{2,24})/)?.[1]?.replace(/\s*[:(：].*$/, "").trim() || "";
    const place = bindPlaceAction(answer.actionKeyword || listed || fallback, facts);
    if (place.query) {
      return {
        ...answer,
        actionCard: null,
        coupangKeyword: "",
        actionType: "place",
        actionKeyword: place.label,
        actionQuery: place.query,
        secondaryType: "none",
        secondaryQuery: "",
      };
    }
  }
  return answer;
}

function parseAdvice(
  raw: string,
  profile: Record<string, string>,
  gate: { userText: string; historyText: string; hasImage: boolean },
  facts: AssistantFacts | null = null,
): Omit<AdviceAnswer, "model"> {
  const trimmed = raw.trim();
  const candidates = [trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim()];
  const brace = trimmed.match(/[\[{][\s\S]*[\]}]/);
  if (brace) candidates.push(brace[0]);
  for (const candidate of candidates) {
    try {
      const parsed = parseLooseJson(candidate) as {
        reply?: unknown;
        lane?: unknown;
        quickReplies?: unknown;
        actionCard?: unknown;
        speech?: unknown;
        updatedProfile?: unknown;
      };
      const shaped = shapeAdvice(parsed, profile, gate, facts);
      if (shaped) return shaped;
    } catch (error) {
      console.error("advice json parse failed", error);
    }
  }
  const salvaged = salvageStudyText(trimmed);
  if (salvaged) {
    const shaped = shapeAdvice({ reply: salvaged, lane: "general", speech: "" }, profile, gate, facts);
    if (shaped) return shaped;
  }
  if (looksLikeJson(trimmed)) {
    console.error("advice json unrecoverable", trimmed.slice(0, 1200));
    return {
      reply: "이번 답은 다시 정리해서 말씀해 주세요.",
      quickReplies: [],
      actionCard: null,
      updatedProfile: profile,
      lane: "general",
      speech: "",
      coupangKeyword: "",
      actionType: "none",
      actionKeyword: "",
      actionQuery: "",
      secondaryType: "none",
      secondaryQuery: "",
    };
  }
  const lane = classifyReplyLane({ text: gate.userText, reply: trimmed, hasImage: gate.hasImage });
  return guardActions(
    {
      reply: trimmed,
      quickReplies: [],
      actionCard: null,
      updatedProfile: profile,
      lane,
      speech: "",
      coupangKeyword: "",
      actionType: "none",
      actionKeyword: "",
      actionQuery: "",
      secondaryType: "none",
      secondaryQuery: "",
    },
    gate,
    facts,
  );
}

const DOCUMENT_AUDIT = `서류가 여러 장이거나 PDF면 페이지마다 나누지 말고 문서 전체를 한 번에 감사한다. 글 중간에 …(중간 생략)… 이 있으면 앞부분은 표지·핵심 요약, 뒷부분은 특약·서명란으로 보고 둘 다 사용한다. 답은 아래 네 덩어리만 쓴다.
1) 핵심 위험 요약: 가장 큰 위험 3개 이내.
2) 조항별 체크리스트: 보이는 항목만 예, 아니오, 확인되지 않음.
3) 누락 위험 항목: 그 서류에 있어야 하는데 없는 보호 조항.
4) 실행 권고: 지금 할 일 1, 2, 3.
위험이나 주의로 적은 항목마다 [위치/조항명]과 [원문: "서류에 있는 핵심 문구"]를 붙인다. 원문이 안 보이면 그 항목은 확인되지 않음이고, 문구를 지어내지 마라.
쇼핑 문장과 제휴 주소는 쓰지 마라. 조회 JSON에 없는 국세청·공공데이터 값은 확인되지 않음이라고 적는다.
보험증권·약관·처방전·건강검진이면 다음을 계산한다. 총 납입보험료 대비 갱신형 특약 보험료 비율(%)은 둘 다 보일 때만 산출하고, 없으면 확인되지 않음. 청약일 또는 가입일이 보이면 그날을 기준으로 90일 면책 종료일, 1년 50% 감액 종료일, 2년 50% 감액 종료일을 YYYY-MM-DD로 계산한다. 날짜가 없으면 종료일을 만들지 마라. 뇌혈관질환(I60~I69)과 뇌출혈(I60~I62), 허혈성심장질환(I20~I25)과 급성심근경색(I21~I23)을 비교해 보장에서 빠진 범위를 적는다. 실손의료비 중복도 본다. 누락으로 보장 개시일이 있는지도 본다. 자동차보험이면 담보와 면책만 본다.
부동산·근로·용역 계약서면 다음을 계산한다. 보증금이나 차임 증액이 보이면 5%를 넘는지와 그 비율(%)을 적고, 숫자가 없으면 확인되지 않음. 위약벌·손해배상 예정액이 차지하는 비율(%)도 금액이 둘 다 있을 때만 계산한다. 일방적 계약 해지권과 원상복구 범위를 넓힌 특약을 찾는다. 근로계약이면 최저임금·주휴수당·포괄임금 독소조항을 보되, 최저임금 금액을 서류 없이 단정하지 마라. 사업자번호가 조회 JSON에 있으면 국세청 휴업·폐업만 대조하고, 없으면 상대 사업자 상태 확인이 필요하다고 적는다. 누락으로 임대인은 선순위 권리관계 확인 특약과 중도해지 조건이 있는지도 본다.
글자가 흐리거나 잘린 항목은 값을 지어내지 말고 확인되지 않음이라고 적은 뒤, 그 페이지만 다시 찍어 달라고 한다.`;

function bizMarkers(text: string): string {
  const found: string[] = [];
  for (const match of text.matchAll(/(\d{3})-?(\d{2})-?(\d{5})/g)) {
    const digits = `${match[1]}${match[2]}${match[3]}`;
    if (!found.includes(digits)) found.push(digits);
    if (found.length >= 2) break;
  }
  return found.map((digits) => `사업자번호 ${digits}`).join(" ");
}

function photoBrief(kind: string, pages: number): string {
  if (kind === "document" || kind === "book" || kind === "food") {
    return `이 자료는 생활·비즈니스 서류 ${pages}장이다. 시험 풀이는 하지 마라. 약봉투, 처방전, 공문, 고지서, 계약서, 견적서, 명함, 약관, 영수증, 보험증권, 영양성분표, 책 표지에 아래 감사를 적용한다.\n${DOCUMENT_AUDIT}`;
  }
  const pagesNote = pages > 1 ? `사진 ${pages}장은 같은 사물로 이어서 봐라.` : "";
  return `이 사진은 생활 속 사물이나 제품 상자다. 시험 풀이는 하지 마라. ${pagesNote} 무엇인지 식별하고 특징을 요약한 뒤, 한국에서 파는 실제 모델 2~3개를 비교하고 마지막 줄에 1순위: 제품명을 적어라. action_type은 shopping, action_keyword는 그 1순위 제품명이다. 보조금·무인민원·도서관 문구는 쓰지 마라. 약봉투·처방전·공문·고지서·계약서·영수증·보험증권·영양성분표·책 표지일 때만 서류 감사를 쓴다.`;
}

async function answerImage(
  ai: GoogleGenAI,
  model: string,
  parts: Part[],
  profile: Record<string, string>,
  gate: { userText: string; historyText: string; hasImage: boolean },
  examNote?: string,
  officialAnswer?: string,
  plainPhoto = false,
  factNote = "",
  facts: AssistantFacts | null = null,
  photoKind = "",
): Promise<AdviceAnswer> {
  const instruction = [
    photoBrief(photoKind, Math.max(1, parts.filter((part) => "inlineData" in part).length)),
    "동물, 사람, 풍경이면 lane은 living이고 action_type은 none이다. 살 수 있는 사물이면 shopping, 가게·장소가 보이면 place로 추천 규칙을 따른다.",
    PRODUCT_RECOMMEND_RULE,
    factNote,
    "출력은 JSON 객체 하나만. reply 안 수식의 역슬래시는 JSON 규칙대로 \\\\ 로 적는다. 도구 호출은 하지 마라.",
  ]
    .filter(Boolean)
    .join("\n\n");
  const passes = [
    { schema: true, timeout: 60000 },
    { schema: false, timeout: 40000 },
  ];
  let raw = "";
  let lastError: unknown = new Error("empty");
  for (const pass of passes) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: instruction,
          temperature: 0.3,
          maxOutputTokens: 16384,
          abortSignal: AbortSignal.timeout(pass.timeout),
          ...(pass.schema ? { responseMimeType: "application/json", responseSchema: IMAGE_RESPONSE_SCHEMA } : {}),
        } as never,
      });
      raw = modelText(response);
      if (raw) break;
      lastError = new Error("empty");
      console.error("image answer empty", response.candidates?.[0]?.finishReason ?? "none");
    } catch (error) {
      lastError = error;
      console.error("image answer failed", error);
    }
  }
  if (!raw) {
    console.error("image answer gave up", lastError);
    return {
      reply: "이 사진은 핵심만 다시 찍어 주시면 이어서 설명할게요.",
      quickReplies: [],
      actionCard: null,
      updatedProfile: profile,
      lane: "general",
      speech: "",
      coupangKeyword: "",
      actionType: "none",
      actionKeyword: "",
      actionQuery: "",
      secondaryType: "none",
      secondaryQuery: "",
      model,
    };
  }
  const parsed = parseAdvice(raw, profile, gate, facts);
  return {
    ...parsed,
    lane: parsed.lane,
    model,
  };
}

async function readPhotoClues(
  ai: GoogleGenAI,
  model: string,
  imageBase64: string,
  mimeType: string,
): Promise<{ extra: string; lockButtons: boolean; kind: string; topic: string }> {
  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: "이 사진에서 조회에 필요한 값만 읽어라." }, { inlineData: { mimeType, data: imageBase64 } }] }],
      config: {
        systemInstruction:
          '사진에 인쇄된 값만 JSON으로 적는다. 추측하지 마라. {"kind":"document|book|food|product|other","topic":"insurance|auto|receipt|bill|quote|contract|telecom|none","bizNo":"","book":"","drug":"","food":"","product":"","school":""} 인공눈물·점안액·영양제·화장품 상자는 product다. document는 처방전, 약국 조제 봉투, 공문, 고지서, 약관, 영수증, 견적서, 명함, 보험증권, 계약서, 건강검진 결과다. 보험증권·보험약관·처방전·진료비 영수증·건강검진은 topic insurance, 자동차·자동차보험 서류는 auto, 결제 영수증·카드 명세는 receipt, 공과금 고지서는 bill, 통신비 고지서·렌탈은 telecom, 부동산·근로·용역 계약·이사·인테리어·가전 설치·견적서는 contract다. 글자가 안 보이면 topic은 none이다. product에는 상자 제품명을 넣는다. bizNo는 숫자만.',
        temperature: 0,
        maxOutputTokens: 180,
        responseMimeType: "application/json",
        abortSignal: AbortSignal.timeout(12000),
      },
    });
    const parsed = JSON.parse(modelText(response) || "{}") as { kind?: string; topic?: string; bizNo?: string; book?: string; drug?: string; food?: string; product?: string; school?: string };
    const kind = parsed.kind || "";
    const topic = parsed.topic && parsed.topic !== "none" ? parsed.topic : "";
    const biz = (parsed.bizNo ?? "").replace(/\D/g, "");
    const extra = [
      kind === "document" ? "공문 고지서 보조금 사업자 무인민원발급" : "",
      topic === "insurance" ? "보험증권 약관 처방전" : "",
      topic === "auto" ? "자동차보험" : "",
      topic === "receipt" ? "영수증" : "",
      topic === "bill" ? "고지서" : "",
      topic === "quote" ? "견적서" : "",
      topic === "contract" ? "계약서" : "",
      topic === "telecom" ? "통신 고지서 렌탈" : "",
      biz.length === 10 ? `사업자번호 ${biz}` : "",
      parsed.book?.trim() ? `도서관소장 ${parsed.book.trim().slice(0, 40)}` : "",
      kind !== "product" && parsed.drug?.trim() ? `약품명 ${parsed.drug.trim().slice(0, 40)}` : "",
      parsed.food?.trim() ? `식품명 ${parsed.food.trim().slice(0, 40)}` : "",
      parsed.product?.trim() ? `제품명 ${parsed.product.trim().slice(0, 40)}` : "",
      parsed.school?.trim() ? `${parsed.school.trim().slice(0, 30)} 급식` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return { extra, lockButtons: kind === "document" || kind === "food" || Boolean(topic), kind, topic };
  } catch {
    return { extra: "", lockButtons: false, kind: "", topic: "" };
  }
}

export async function runAdviceAgent(input: {
  apiKey: string;
  model: string;
  text: string;
  history: Turn[];
  context: ToolContext;
  profile?: Record<string, string>;
  profileNote?: string;
  imageBase64?: string;
  mimeType?: string;
  images?: { base64: string; mimeType: string }[];
  pdfText?: string;
  forceDocument?: boolean;
  plainPhoto?: boolean;
}): Promise<AdviceAnswer> {
  const profile = cleanProfile(input.profile);
  const ai = new GoogleGenAI({ apiKey: input.apiKey, apiVersion: "v1beta" });
  const contents: Content[] = [];
  const prior = input.history
    .map((turn) => ({ role: turn.role, text: turn.text.trim().slice(0, 800) }))
    .filter((turn) => turn.text)
    .slice(-12);
  while (prior.length && prior[0].role === "assistant") prior.shift();
  for (const turn of prior) {
    const role = turn.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role && last.parts?.[0] && "text" in last.parts[0]) {
      last.parts[0] = { text: `${last.parts[0].text}\n${turn.text}` };
      continue;
    }
    contents.push({ role, parts: [{ text: turn.text }] });
  }
  const images = (input.images?.length ? input.images : input.imageBase64 && input.mimeType ? [{ base64: input.imageBase64, mimeType: input.mimeType }] : []).slice(0, 5);
  const pdfNote = input.pdfText?.trim() ? `\n\nPDF에서 추출한 글:\n${input.pdfText.trim()}` : "";
  const parts: Part[] = [{ text: `${contextText(input.text, input.context)}${pdfNote}` }];
  for (const image of images) parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
  contents.push({ role: "user", parts });
  const gate = { userText: input.text, historyText: "", hasImage: images.length > 0 || Boolean(input.pdfText) };
  const first = images.find((image) => image.mimeType.startsWith("image/"));
  const clues = first
    ? await readPhotoClues(ai, input.model, first.base64, first.mimeType)
    : { extra: "", lockButtons: Boolean(input.pdfText || input.forceDocument), kind: input.pdfText || input.forceDocument ? "document" : "", topic: "" };
  const docHint = clues.topic || documentTopic(`${input.text}\n${input.pdfText ?? ""}`);
  const facts = await gatherAssistantFacts({
    text: input.text,
    extra: [clues.extra, bizMarkers(input.pdfText ?? "")].filter(Boolean).join(" "),
    lat: input.context.lat,
    lng: input.context.lng,
    sido: input.context.sido,
    sigungu: input.context.sigungu,
    lockButtons: clues.lockButtons,
  }).catch(() => null);
  const factNote = formatFactNote(facts);
  if (facts?.locationNeeded && images.length === 0 && !input.pdfText) {
    return {
      reply: LOCATION_GUIDE,
      quickReplies: [],
      actionCard: null,
      updatedProfile: profile,
      lane: "general",
      speech: "",
      coupangKeyword: "",
      actionType: "none",
      actionKeyword: "",
      actionQuery: "",
      secondaryType: "none",
      secondaryQuery: "",
      model: input.model,
    };
  }

  if (images.length) {
    const seen = await answerImage(
      ai,
      input.model,
      parts,
      profile,
      gate,
      undefined,
      undefined,
      true,
      factNote,
      facts,
      input.forceDocument || clues.topic ? "document" : clues.kind,
    );
    return { ...seen, docHint };
  }

  if (input.pdfText) {
    const response = await ai.models.generateContent({
      model: input.model,
      contents,
      config: {
        systemInstruction: [SYSTEM, DOCUMENT_AUDIT, factNote, input.profileNote].filter(Boolean).join("\n\n"),
        temperature: 0.2,
        maxOutputTokens: 8192,
        abortSignal: AbortSignal.timeout(45000),
      },
    });
    const text = modelText(response);
    if (!text) throw new Error("empty");
    const parsed = parseAdvice(text, profile, gate, facts);
    return { ...parsed, lane: parsed.lane, docHint, model: input.model };
  }

  for (let step = 0; step < 4; step += 1) {
    const forceText = step === 3;
    const response = await ai.models.generateContent({
      model: input.model,
      contents,
      config: {
        systemInstruction: [SYSTEM, input.pdfText ? DOCUMENT_AUDIT : "", factNote, input.profileNote].filter(Boolean).join("\n\n"),
        temperature: 0.4,
        maxOutputTokens: input.pdfText ? 8192 : 3072,
        tools: [{ functionDeclarations: ADVICE_TOOL_DECLARATIONS }],
        toolConfig: forceText ? { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } : undefined,
        abortSignal: AbortSignal.timeout(input.pdfText ? 45000 : 12000),
      },
    });
    const calls = response.functionCalls ?? [];
    if (!calls.length || forceText) {
      const text = modelText(response);
      if (!text) {
        console.error("advice empty", response.candidates?.[0]?.finishReason ?? "none");
        throw new Error("empty");
      }
      const parsed = parseAdvice(
        text,
        profile,
        {
          userText: input.text,
          historyText: "",
          hasImage: Boolean(input.imageBase64),
        },
        facts,
      );
      return {
        ...parsed,
        lane: parsed.lane,
        docHint,
        model: input.model,
      };
    }
    const modelContent = response.candidates?.[0]?.content;
    contents.push(modelContent?.parts?.length ? { role: "model", parts: modelContent.parts } : {
      role: "model",
      parts: calls.map((call) => ({ functionCall: call })),
    });
    const responses = await Promise.all(calls.map(async (call) => {
      const name = call.name || "";
      try {
        const output = await runAdviceTool(name, call.args, input.context);
        return { functionResponse: { name, id: call.id, response: { output } } };
      } catch (error) {
        return { functionResponse: { name, id: call.id, response: { error: error instanceof Error ? error.message : "tool failed" } } };
      }
    }));
    contents.push({ role: "user", parts: responses });
  }
  console.error("advice stopped before a reply");
  throw new Error("empty");
}
