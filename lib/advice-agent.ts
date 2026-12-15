import { FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, Type, type Content, type FunctionCall, type GenerateContentResponse, type Part } from "@google/genai";
import { ADVICE_TOOL_DECLARATIONS, runAdviceTool, type ToolContext } from "@/lib/advice-tools";
import { classifyReplyLane } from "@/lib/reply-lane";
import { looksLikeJson, parseLooseJson, salvageStudyText } from "@/lib/json-repair";
import { PRODUCT_RECOMMEND_RULE, resolveButtons, type ActionType, type SecondaryType } from "@/lib/product-recommend";
import { documentTopic, needsSharperPhoto } from "@/lib/affiliate";
import { subjectFromText } from "@/lib/user-profile";
import { bindPlaceAction, formatFactNote, gatherAssistantFacts, LOCATION_GUIDE, NO_STORE, type AssistantFacts } from "@/lib/assistant-facts";
import type { AdviceActionCard, ReplyLane } from "@/lib/types";
import { REPLY_LANES } from "@/lib/types";

type Turn = { role: "user" | "assistant"; text: string };

export type AdviceAnswer = {
  reply: string;
  quickReplies: string[];
  followUps: string[];
  suggestDocument: boolean;
  actionCard: AdviceActionCard | null;
  updatedProfile: Record<string, string>;
  lane: ReplyLane;
  speech: string;
  model: string;
  actionType: ActionType;
  actionKeyword: string;
  actionQuery: string;
  secondaryType: SecondaryType;
  secondaryQuery: string;
  docHint?: string;
  affiliateSource?: string;
};

const SYSTEM = `너는 사용자의 의도를 정확히 파악해 자연스럽고 친근하게 대화하는 스마트 어시스턴트 OBRA다. 쉬운 한국어 해요체로 답한다.
reply 본문은 핵심만 간결하고 명확하게 4~6줄 이내로 즉시 답하라. 서류 안내 문단, 후속 선택지 3개, 금액·조건 1~2줄 규칙은 지키되 설명을 늘리지 마라.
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
{"reply":"본문","speech":"","lane":"general","quickReplies":["후속1","후속2","후속3"],"followUps":["후속1","후속2","후속3"],"actionCard":null,"updatedProfile":{},"action_type":null,"action_query":null,"action_keyword":null,"secondary_action_type":null,"secondary_action_query":null}
reply는 이번 질문에 대한 문장만 담는다. 학습 문제와 상품·장소 추천이 아니면 짧게 답한다. 상품 추천, 사물 사진, 카페·식당·장소 추천은 도구를 호출하지 말고 바로 JSON으로 답한다. followUps는 탭하면 그대로 다음 질문이 되는 짧은 선택지다. 최종 JSON마다 followUps는 문자열 3개여야 하고 비우면 안 된다. quickReplies에는 followUps와 같은 3개를 넣어라. 3개 중 최소 1개는 서류 촬영·PDF 첨부 또는 금액·조건의 상세 확인으로 이어지는 실용적 질문이다. 예: "해지환급금 예시표 사진 올려서 분석하기", "가입 시점별 해지 공제율 확인하기". followUps와 reply에 특정 병원, 호텔, 업체 고유명사는 넣지 마라. updatedProfile은 빈 객체로 둔다.
지원금, 햇살론, 대출 조건, 견적, 비교, 자격 질문에는 서류 목록을 붙이지 마라. "보험증권, 해지환급금 예시표, 영수증, 계약서"를 한 문장에 묶지 마라. 사용자가 질문에서 이미 말한 서류가 있을 때만 그 서류 이름을 한 줄로 안내한다.
이사, 인테리어, 청소, 수리, 항공, 숙박, 사업자, 신용카드, 할부, 리볼빙, 연회비, 신용점수, 보험, 인터넷, 기업 재무, 자동차보험, 장기렌트, 가전 렌탈, 연체, 회생, 파산, 복합기처럼 돈이나 계약이 걸린 질문이면 reply 맨 끝에 지금 확인할 금액·조건·서류를 1~2줄만 덧붙여라. 할인율, 확정 최저가, 무조건 절감처럼 과장하거나 할인으로 오인되는 말은 쓰지 마라.
action_type은 place, video, none 중 하나다. 상품 비교에도 쇼핑 버튼은 만들지 말고 action_type은 none, action_query와 action_keyword는 빈 문자열이다. place면 action_keyword는 상호명만, action_query는 그 매장 주소에서 뽑은 시·군·구와 상호명이다. 사용자 GPS 시·도를 붙이지 마라. 순위 꼬리표는 본문에 쓰지 마라. video면 둘 다 핵심 동작 검색어다. none이면 둘 다 빈 문자열이다. "상황에 따라 다릅니다", "주변 가게를 찾아보세요"로 끝내지 마라. 좌표와 지역명이 없으면 동네를 만들지 마라.
${PRODUCT_RECOMMEND_RULE}
speech는 빈 문자열로 둔다.
lane은 product, living, general 중 하나다.
- product: 포장 식품, 전자제품, 화장품, 옷, 생활용품처럼 실제로 살 수 있는 상품일 때.
- living: 강아지·고양이 등 반려동물, 사람, 식물, 풍경, 음식점 간판, 영수증처럼 구매 상품이 아닌 장면일 때.
- general: 그 외 일반 대화.
actionCard는 null로 둔다.
reply 본문에는 링크, 카드, 버튼, 제휴 페이지를 안내하지 않는다. "아래 링크", "아래 카드", "제휴 링크에서 확인" 같은 문장은 쓰지 않는다.
서류·견적·계약 분석 리포트에서는 짐싸, 위시베어처럼 제휴되지 않은 외부 앱이나 업체명을 나열하지 마라. 그 리포트는 체크리스트와 주의사항만 적는다.
항공·호텔·숙박·여행 질문과 그 후속 연계질문에서는 특정 호텔, 병원, 업체 이름을 3곳 나열하지 마라. 취소·환불 규정, 조식·세금 포함 여부, 체크인 시간처럼 예약 전에 확인할 점만 짧게 적어라. 이 답변에 인테리어, 청소, 시공, 수리 같은 홈서비스 단어를 넣지 마라.

광고 노출:
1. 약국, 응급실, 주차장, 충전소, 날씨, 버스, 지원금, 단순 시세처럼 정보를 안내하는 답에는 actionCard를 null로 둔다.
2. 물건 추천이거나 상품 사진이 있어도 actionCard는 null로 둔다. 카페·식당·장소 추천도 actionCard는 null이다.
3. 아직 조건을 고르는 중이면 카드를 붙이지 않는다. quickReplies가 있으면 actionCard는 null이다.
4. 보험과 카드는 특정 상품이 좋다고 말하지 않는다. 숫자와 조건을 객관적으로 말한 뒤, 카드 데이터만 둔다. 본문에서 링크를 열라고 말하지 않는다.

판단 원칙:
1. 키워드만으로 바로 조회되는 질문이면 도구를 바로 호출한 뒤 결과로 답한다. 최종 JSON의 followUps는 문자열 3개로 둔다. 품목 시세, 생필품 가격, 영양, 사업자번호는 전국 정보로 답하고 사용자 지역명을 붙이지 않는다. 근처 약국, 응급실, 공영주차장, 전기차 충전소, 오늘 날씨, 미세먼지, 버스, 관광처럼 이번 질문이 로컬 정보일 때만 현재 위치를 쓴다. 추가 질문을 만들지 않는다.
2. 조건에 따라 결과가 크게 달라지고, 이번 질문에 그 조건이 없으면 핵심 질문 한 줄과 선택지 3~5개를 만든다. 도구는 조건을 받은 뒤에 호출한다.
- 자동차보험: ["만 26세 이상 · 1인", "만 30세 이상 · 부부", "만 35세 이상 · 가족", "차량가액·연령 직접 입력"]처럼 연령·가입 범위를 고르게 한다.
- 실손보험: ["20대 남성", "20대 여성", "30대 남성", "30대 여성", "40대 이상"]처럼 연령과 성별을 고르게 한다.
- 정부 지원금: ["청년·취업 지원", "신혼·주거·월세", "육아·출산 혜택", "소상공인·자영업", "어르신·복지"]처럼 대상을 고르게 한다.
- 비급여 병원비: ["도수치료", "뇌·척추 MRI", "상복부 초음파", "치과 임플란트"]처럼 진료 항목을 고르게 한다.
예시는 상황의 기준이다. 이번 질문에 맞게 네가 다시 고른다.
3. 이번 질문에 조건이 이미 있으면 다시 묻지 않는다. 도구를 바로 호출해 비교 수치를 답하고, 최종 JSON의 followUps는 문자열 3개로 둔다. 로컬 질문이 아니면 그 호출에 현재 지역을 넣지 않는다.
결과에 없는 숫자는 만들지 않는다. 찾아드릴게요, 알아보고 있어요, 확인해 볼게요처럼 조회 전에 말을 끝내지 않는다. 이번 질문에 지역이 있으면 그 지역으로 도구를 호출한다.
도구가 필요 없는 일상 질문도 이번 말만 보고 JSON으로 답한다. followUps는 그때도 문자열 3개다.`;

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
    .replace(/[^\n.!?。]*((아래|하단|밑).{0,20}(링크|카드|버튼|제휴)|제휴\s*링크)[^\n.!?。]*[.!?。]?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned || reply;
}

const DOC_ASK = /보험|해지|환급|실손|실비|청구|세금계산서|계산서|임대차|전세|월세|계약|통신비|통신\s*요금|영수증|증권|고지서|약관|진료비|대출|부가세|연말정산|급여|원천|공과금|위약금|명세서|보증금|법인세|절세|재무제표|손익계산서|재무상태표|대차대조표|가지급금|이익잉여금|가업승계|법인전환|정책자금|운전자금|시설자금|법인보험|경영인정기|재무분석/;

function documentInvite(text: string): string {
  if (/재무제표|손익|대차대조|가지급|이익잉여|법인세|절세|법인전환|가업승계|정책자금|운전자금|법인보험|경영인정기/.test(text)) return "재무제표, 손익계산서, 법인세 신고 자료를 촬영하거나 PDF로 올려주시면 정확한 금액과 핵심 조건을 바로 계산·분석해 드릴 수 있습니다.";
  if (/세금계산서|부가세/.test(text)) return "세금계산서나 부가세 자료를 촬영하거나 PDF로 올려주시면 정확한 금액과 핵심 조건을 바로 계산·분석해 드릴 수 있습니다.";
  if (/임대차|전세|월세/.test(text)) return "임대차 계약서나 관련 특약 서류를 촬영하거나 PDF로 올려주시면 정확한 금액과 핵심 조건을 바로 계산·분석해 드릴 수 있습니다.";
  if (/통신|인터넷/.test(text)) return "통신요금 명세서나 약정 안내문을 촬영하거나 PDF로 올려주시면 정확한 금액과 핵심 조건을 바로 계산·분석해 드릴 수 있습니다.";
  if (/실손|실비|진료/.test(text)) return "보험증권, 진료비 영수증, 청구 서류를 촬영하거나 PDF로 올려주시면 정확한 금액과 핵심 조건을 바로 계산·분석해 드릴 수 있습니다.";
  if (/보험증권|해지환급|종신보험|암보험|실손/.test(text)) return "보험증권이나 해지환급금 예시표를 촬영하거나 PDF로 올려주시면 정확한 금액과 핵심 조건을 바로 계산·분석해 드릴 수 있습니다.";
  return "";
}

function stripUnaskedDocs(reply: string, userText: string): string {
  if (/보험증권|해지환급|영수증|계약서|고지서|재무제표|명세서/.test(userText)) return reply;
  return reply
    .replace(/[^\n]*해지환급금 예시표[^\n]*/g, "")
    .replace(/[^\n]*해당 서류\(보험증권[^\n]*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function fallbackFollowUps(text: string): string[] {
  if (/해지|환급|종신/.test(text)) return ["해지환급금 예시표 사진 올려서 분석하기", "가입 시점별 해지 공제율 확인하기", "해지 전에 볼 손익만 정리하기"];
  if (/실손|실비|청구/.test(text)) return ["진료비 영수증 사진 올려서 청구액 보기", "실손 청구 전 준비 서류 확인하기", "중복이면 무엇이 줄어드는지 보기"];
  if (/재무제표|손익|대차대조|가지급|이익잉여|법인세|절세|법인전환|가업승계|정책자금|운전자금|법인보험|경영인정기/.test(text)) return ["재무제표 사진 올려서 분석하기", "법인세 절세 포인트 확인하기", "가지급금과 이익잉여금 처리 보기"];
  if (/세금|계산서|부가세/.test(text)) return ["세금계산서 사진 올려서 분석하기", "공제되는 항목만 짚어 보기", "신고 전에 빠지는 금액 확인하기"];
  if (/임대|전세|월세|계약/.test(text)) return ["임대차 계약서 올려서 독소조항 보기", "갱신과 보증금 증액 한도 확인하기", "특약에서 빼야 할 문장 보기"];
  if (/통신/.test(text)) return ["통신요금 명세서 올려서 분석하기", "약정 만료와 위약금 확인하기", "결합 할인에서 빠지는 항목 보기"];
  if (DOC_ASK.test(text)) return ["관련 서류 사진 올려서 분석하기", "금액과 기한만 다시 정리하기", "주의할 조항만 짧게 보기"];
  return ["핵심 조건만 더 짧게 보기", "숫자와 기한만 다시 정리하기", "다음에 확인할 점 3가지 보기"];
}

function ensureFollowUps(value: unknown, alternate: unknown, userText: string): string[] {
  const source = Array.isArray(value) && value.length ? value : alternate;
  const picked = Array.isArray(source)
    ? source.flatMap((item) => {
        const text = typeof item === "string" ? item.trim().slice(0, 48) : "";
        return text ? [text] : [];
      })
    : [];
  const pool = [...picked];
  for (const extra of fallbackFollowUps(userText)) {
    if (pool.length >= 3) break;
    if (!pool.includes(extra)) pool.push(extra);
  }
  const three = pool.slice(0, 3);
  while (three.length < 3) three.push(fallbackFollowUps(userText)[three.length] || "핵심만 다시 정리하기");
  if (!three.some((item) => /사진|첨부|촬영|서류|PDF|올려|확인|분석/.test(item))) three[2] = fallbackFollowUps(userText)[0];
  return three;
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
    followUps: { type: Type.ARRAY, items: { type: Type.STRING } },
    actionCard: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING },
        query: { type: Type.STRING },
      },
      required: ["category", "query"],
    },
    action_type: { type: Type.STRING, enum: ["shopping", "place", "video", "none"] },
    action_keyword: { type: Type.STRING },
    action_query: { type: Type.STRING },
    secondary_action_type: { type: Type.STRING, enum: ["shopping", "place", "none"], nullable: true },
    secondary_action_query: { type: Type.STRING, nullable: true },
  },
  required: ["reply", "speech", "lane", "quickReplies", "followUps"],
};

function modelText(response: GenerateContentResponse): string {
  const direct = response.text?.trim();
  if (direct) return direct;
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => ("text" in part ? part.text ?? "" : "")).join("").trim();
}

const PUBLIC_LOOKUP = /지원금|복지|바우처|민원|장학금|기초연금|문화누리|복지로|주민센터|보조금|급식|학사|날씨|미세먼지|약국|응급실|버스|주차장|충전소|무인민원|사업자등록/;

function needsPublicLookup(text: string, hasFile: boolean): boolean {
  if (hasFile) return false;
  return PUBLIC_LOOKUP.test(text.replace(/\s+/g, ""));
}

function thinkingFor(model: string) {
  if (/gemini-3/i.test(model)) return { thinkingLevel: ThinkingLevel.MINIMAL, includeThoughts: false as const };
  return { thinkingBudget: 0, includeThoughts: false as const };
}

function replySoFar(raw: string): string {
  const match = /"reply"\s*:\s*"/.exec(raw);
  if (!match || match.index == null) return "";
  let index = match.index + match[0].length;
  let out = "";
  while (index < raw.length) {
    const ch = raw[index];
    if (ch === "\\") {
      const next = raw[index + 1];
      if (!next) break;
      if (next === "u") {
        const hex = raw.slice(index + 2, index + 6);
        if (hex.length < 4) break;
        const code = Number.parseInt(hex, 16);
        if (!Number.isNaN(code)) out += String.fromCharCode(code);
        index += 6;
        continue;
      }
      out += next === "n" ? "\n" : next === "t" ? "\t" : next === "r" ? "" : next;
      index += 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    index += 1;
  }
  return out;
}

async function readGeneration(
  ai: GoogleGenAI,
  params: { model: string; contents: Content[]; config?: object },
  onReply?: (text: string) => void,
): Promise<{ text: string; calls: FunctionCall[]; modelContent?: Content }> {
  if (!onReply) {
    const response = await ai.models.generateContent(params);
    return {
      text: modelText(response),
      calls: response.functionCalls ?? [],
      modelContent: response.candidates?.[0]?.content,
    };
  }
  const stream = await ai.models.generateContentStream(params);
  let raw = "";
  let shown = "";
  const calls = new Map<string, FunctionCall>();
  for await (const chunk of stream) {
    const piece = chunk.text ?? "";
    if (piece) raw += piece;
    for (const call of chunk.functionCalls ?? []) {
      calls.set(call.id || `${call.name}:${JSON.stringify(call.args ?? {})}`, call);
    }
    if (calls.size) continue;
    const reply = replySoFar(raw);
    if (reply && reply !== shown) {
      shown = reply;
      onReply(reply);
    }
  }
  return { text: raw.trim(), calls: [...calls.values()] };
}

async function generateOnce(
  ai: GoogleGenAI,
  params: { model: string; contents: Content[]; config?: object },
  onReply?: (text: string) => void,
): Promise<{ text: string; calls: FunctionCall[]; modelContent?: Content }> {
  const withThinking = {
    ...params,
    config: { ...(params.config ?? {}), thinkingConfig: thinkingFor(params.model) },
  };
  try {
    return await readGeneration(ai, withThinking, onReply);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/thinking/i.test(message)) throw error;
    return readGeneration(ai, params, onReply);
  }
}

function shapeAdvice(
  parsed: {
    reply?: unknown;
    lane?: unknown;
    quickReplies?: unknown;
    followUps?: unknown;
    actionCard?: unknown;
    speech?: unknown;
    updatedProfile?: unknown;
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
  const followUps = ensureFollowUps(parsed.followUps, parsed.quickReplies, gate.userText);
  const suggestDocument = !gate.hasImage && DOC_ASK.test(gate.userText);
  const invite = documentInvite(gate.userText);
  const invited = suggestDocument && invite && !/촬영하거나|PDF로 올려|올려주시면/.test(reply) ? `${reply}\n\n${invite}` : reply;
  const cleanReply = stripUnaskedDocs(invited, gate.userText).replace(/일정액의 수수료를 제공받을 수 있습니다\.?/g, "").replace(/\n{3,}/g, "\n\n").trim();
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
    keyword: parsed.action_keyword || parsed.action_query,
    secondaryType: parsed.secondary_action_type,
    secondaryQuery: parsed.secondary_action_query,
    shopHint,
    reply: cleanReply,
    lane,
    userText: gate.userText,
  });
  if (action.type === "shopping" && lane === "general") lane = "product";
  const place = action.type === "place" ? bindPlaceAction(action.keyword, facts) : null;
  const actionType = place ? (place.query ? "place" : "none") : action.type;
  const actionKeyword = actionType === "place" ? place?.label || "" : actionType === "none" ? "" : action.keyword;
  const actionQuery = actionType === "place" ? place?.query || "" : actionKeyword;
  return guardActions(
    {
      reply: dropFalseLink(cleanReply, null),
      quickReplies: followUps,
      followUps,
      suggestDocument,
      actionCard: null,
      updatedProfile: cleanProfile(parsed.updatedProfile),
      lane,
      speech: "",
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
    followUps?: unknown;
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
    const followUps = ensureFollowUps(undefined, undefined, gate.userText);
    return {
      reply: "이번 답은 다시 정리해서 말씀해 주세요.",
      quickReplies: followUps,
      followUps,
      suggestDocument: !gate.hasImage && DOC_ASK.test(gate.userText),
      actionCard: null,
      updatedProfile: profile,
      lane: "general",
      speech: "",
      actionType: "none",
      actionKeyword: "",
      actionQuery: "",
      secondaryType: "none",
      secondaryQuery: "",
    };
  }
  const lane = classifyReplyLane({ text: gate.userText, reply: trimmed, hasImage: gate.hasImage });
  const followUps = ensureFollowUps(undefined, undefined, gate.userText);
  const suggestDocument = !gate.hasImage && DOC_ASK.test(gate.userText);
  const invite = documentInvite(gate.userText);
  const reply = stripUnaskedDocs(suggestDocument && invite && !/촬영하거나|PDF로 올려|올려주시면/.test(trimmed) ? `${trimmed}\n\n${invite}` : trimmed, gate.userText);
  return guardActions(
    {
      reply,
      quickReplies: followUps,
      followUps,
      suggestDocument,
      actionCard: null,
      updatedProfile: profile,
      lane,
      speech: "",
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

const DOCUMENT_AUDIT = `서류 분석 리포트에는 짐싸, 위시베어처럼 제휴되지 않은 외부 앱·업체 이름을 나열하지 마라. 체크리스트와 주의사항만 요약한다. 서류가 여러 장이거나 PDF면 한 번에 감사한다. …(중간 생략)… 앞은 표지·요약, 뒤는 특약·서명란이다. 답은 1) 핵심 위험 요약 2) 조항별 체크 3) 누락 보호 조항과 넣을 방어 문구 4) 실행 권고. 위험·주의마다 [페이지/조항 번호]와 [원문: "핵심 문구"]를 붙인다. 원문이 없으면 확인되지 않음이고 숫자를 만들지 마라. 맞춤 추천, 확정 최저가라는 말은 쓰지 마라.
보험증권·약관·진료비·건강검진이면 월 보험료 대비 갱신형 특약 금액과 비율(%), 앞으로 오를 부담을 둘 다 보일 때만 계산한다. 가입일이나 청약일이 보이면 90일 면책 종료일, 1년 50% 감액 종료일, 2년 50% 감액 종료일을 YYYY-MM-DD로 계산한다. 뇌혈관(I60~I69)과 뇌출혈(I60~I62), 허혈성심장(I20~I25)과 급성심근경색(I21~I23)의 빠진 범위, 유사암 감액이 10~20%로 줄었는지, 실손 중복이면 비례보상 손실을 적는다. 보장 개시일이 없으면 누락이다.
부동산 임대차·매매·근로·용역·가맹이면 계약갱신청구권을 빼는 특약, 증액이 5%를 넘는지와 그 비율, 선순위 근저당·세금 체납 방어 특약 누락, 원상복구를 임차인에게 넓게 넘기는 특약, 보증금 대비 위약금 비율을 본다. 사업자번호가 조회 JSON에 있으면 휴업·폐업만 대조하고 없으면 확인이 필요하다고 적는다. 근로·용역은 최저임금·주휴수당 위반을 서류 금액으로만 역산하고, 포괄임금의 야근수당 함정, 과도한 손해배상·경업금지를 찾는다. 최저임금 고시 금액은 서류에 없으면 단정하지 마라. 빠져 있는 보호 조항에는 계약 전에 넣을 방어 문구를 한 줄 적어 준다.
영수증·통신비·공과금·대출이자·소득·세금 서류면 가맹점, 업종, 할부수수료, 약정 만료일, 대출 금리, 원천징수 세액이 보일 때만 연간 누수와 환급·절감 여지를 계산한다.
내용증명·지급명령·과태료·자동차등록증·예약 바우처면 첫 줄에 발신 기관, 법적 성격, 법정 마감 D-Day를 적고, 기한을 넘기면 생기는 불이익과 지금 할 일을 적는다. 날짜가 없으면 D-Day를 만들지 마라.
글자가 안 보이면 확인되지 않음과 재촬영만 적는다.`;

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
  return `이 사진은 생활 속 사물이나 제품 상자다. 시험 풀이는 하지 마라. ${pagesNote} 무엇인지 식별하고 특징을 요약한 뒤, 한국에서 파는 실제 모델 2~3개를 스펙과 이유로 비교해라. 순위 꼬리표는 쓰지 마라. action_type은 none이고 action_keyword는 빈 문자열이다. 보조금·무인민원·도서관 문구는 쓰지 마라. 약봉투·처방전·공문·고지서·계약서·영수증·보험증권·영양성분표·책 표지일 때만 서류 감사를 쓴다.`;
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
  onReply?: (text: string) => void,
): Promise<AdviceAnswer> {
  const instruction = [
    photoBrief(photoKind, Math.max(1, parts.filter((part) => "inlineData" in part).length)),
    "동물, 사람, 풍경이면 lane은 living이고 action_type은 none이다. 살 수 있는 사물이면 shopping, 가게·장소가 보이면 place로 추천 규칙을 따른다.",
    PRODUCT_RECOMMEND_RULE,
    factNote,
    "reply 본문은 핵심만 간결하고 명확하게 4~6줄 이내로 즉시 답하라.",
    "출력은 JSON 객체 하나만. followUps는 문자열 3개다. 사진을 읽어 답했으면 재촬영·다시 찍기·선명하게 찍기 선택지를 넣지 마라. 글자가 안 보이거나 판독할 수 없을 때만 재촬영을 넣어라. 병원·호텔·업체 고유명사는 넣지 마라. reply 안 수식의 역슬래시는 JSON 규칙대로 \\\\ 로 적는다. 도구 호출은 하지 마라.",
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
      const generated = await generateOnce(
        ai,
        {
          model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: instruction,
            temperature: 0.3,
            maxOutputTokens: 4096,
            abortSignal: AbortSignal.timeout(pass.timeout),
            ...(pass.schema ? { responseMimeType: "application/json", responseSchema: IMAGE_RESPONSE_SCHEMA } : {}),
          },
        },
        onReply,
      );
      raw = generated.text;
      if (raw) break;
      lastError = new Error("empty");
      console.error("image answer empty");
    } catch (error) {
      lastError = error;
      console.error("image answer failed", error);
    }
  }
  if (!raw) {
    console.error("image answer gave up", lastError);
    const followUps = ensureFollowUps(undefined, undefined, gate.userText);
    return {
      reply: "이 사진은 핵심만 다시 찍어 주시면 이어서 설명할게요.",
      quickReplies: followUps,
      followUps,
      suggestDocument: false,
      actionCard: null,
      updatedProfile: profile,
      lane: "general",
      speech: "",
      actionType: "none",
      actionKeyword: "",
      actionQuery: "",
      secondaryType: "none",
      secondaryQuery: "",
      model,
    };
  }
  const parsed = parseAdvice(raw, profile, gate, facts);
  const answer = {
    ...parsed,
    lane: parsed.lane,
    model,
  };
  if (needsSharperPhoto(answer.reply)) return answer;
  const retake = /다시\s*찍|재촬영|선명하게\s*찍/;
  const followUps = answer.followUps.filter((item) => !retake.test(item));
  return { ...answer, followUps, quickReplies: answer.quickReplies.filter((item) => !retake.test(item)) };
}

async function readPhotoClues(
  ai: GoogleGenAI,
  model: string,
  imageBase64: string,
  mimeType: string,
): Promise<{ extra: string; lockButtons: boolean; kind: string; topic: string; headline: string }> {
  try {
    const generated = await generateOnce(ai, {
      model,
      contents: [{ role: "user", parts: [{ text: "이 사진에서 조회에 필요한 값만 읽어라." }, { inlineData: { mimeType, data: imageBase64 } }] }],
      config: {
        systemInstruction:
          '사진에 인쇄된 값만 JSON으로 적는다. 추측하지 마라. {"kind":"document|book|food|product|other","topic":"insurance|auto|receipt|bill|quote|contract|telecom|none","headline":"","bizNo":"","book":"","drug":"","food":"","product":"","school":""} 인공눈물·점안액·영양제·화장품 상자는 product다. document는 처방전, 약국 조제 봉투, 공문, 고지서, 약관, 영수증, 견적서, 명함, 보험증권, 계약서, 건강검진 결과다. 보험증권·보험약관·처방전·진료비 영수증·건강검진은 topic insurance, 자동차·자동차보험 서류는 auto, 결제 영수증·카드 명세는 receipt, 공과금 고지서는 bill, 통신비 고지서·렌탈은 telecom, 부동산·근로·용역 계약·이사·인테리어·가전 설치·견적서는 contract다. 글자가 안 보이면 topic은 none이다. headline에는 사진에 적힌 제목이나 서류 이름을 그대로 넣는다. 글자가 없으면 빈 문자열이다. product에는 상자 제품명을 넣는다. bizNo는 숫자만.',
        temperature: 0,
        maxOutputTokens: 180,
        responseMimeType: "application/json",
        abortSignal: AbortSignal.timeout(12000),
      },
    });
    const parsed = JSON.parse(generated.text || "{}") as { kind?: string; topic?: string; headline?: string; bizNo?: string; book?: string; drug?: string; food?: string; product?: string; school?: string };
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
    return { extra, lockButtons: kind === "document" || kind === "food" || Boolean(topic), kind, topic, headline: (parsed.headline ?? "").trim().slice(0, 80) };
  } catch {
    return { extra: "", lockButtons: false, kind: "", topic: "", headline: "" };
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
  onReply?: (text: string) => void;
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
  const fileNote = images.length || pdfNote ? "\n이번 입력에는 사진 또는 PDF가 있다." : "\n이번 입력은 글만 있다. 사진이나 PDF는 없다.";
  const parts: Part[] = [{ text: `${contextText(input.text, input.context)}${fileNote}${pdfNote}` }];
  for (const image of images) parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
  contents.push({ role: "user", parts });
  const gate = { userText: input.text, historyText: "", hasImage: images.length > 0 || Boolean(input.pdfText) };
  const first = images.find((image) => image.mimeType.startsWith("image/"));
  const clues = first
    ? await readPhotoClues(ai, input.model, first.base64, first.mimeType)
    : { extra: "", lockButtons: Boolean(input.pdfText || input.forceDocument), kind: input.pdfText || input.forceDocument ? "document" : "", topic: "", headline: "" };
  const docHint = clues.topic || documentTopic(`${input.text}\n${input.pdfText ?? ""}`);
  const audience = subjectFromText(`${input.text}\n${input.pdfText ?? ""}`);
  const lead = audience?.label.split(" ")[0] ?? "";
  const factText = lead && !input.text.includes(lead) ? `${lead} ${input.text}` : input.text;
  const allowTools = needsPublicLookup(input.text, images.length > 0 || Boolean(input.pdfText));
  const facts = allowTools
    ? await Promise.race([
        gatherAssistantFacts({
          text: factText,
          extra: [clues.extra, bizMarkers(input.pdfText ?? "")].filter(Boolean).join(" "),
          lat: input.context.lat,
          lng: input.context.lng,
          sido: input.context.sido,
          sigungu: input.context.sigungu,
          lockButtons: clues.lockButtons,
        }).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2800)),
      ])
    : null;
  const factNote = formatFactNote(facts);
  if (facts?.locationNeeded && images.length === 0 && !input.pdfText) {
    const followUps = ensureFollowUps(undefined, undefined, input.text);
    return {
      reply: LOCATION_GUIDE,
      quickReplies: followUps,
      followUps,
      suggestDocument: false,
      actionCard: null,
      updatedProfile: profile,
      lane: "general",
      speech: "",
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
      input.onReply,
    );
    return { ...seen, docHint, affiliateSource: clues.headline };
  }

  if (input.pdfText) {
    const generated = await generateOnce(
      ai,
      {
        model: input.model,
        contents,
        config: {
          systemInstruction: [SYSTEM, DOCUMENT_AUDIT, factNote, input.profileNote].filter(Boolean).join("\n\n"),
          temperature: 0.2,
          maxOutputTokens: 4096,
          abortSignal: AbortSignal.timeout(45000),
        },
      },
      input.onReply,
    );
    const text = generated.text;
    if (!text) throw new Error("empty");
    const parsed = parseAdvice(text, profile, gate, facts);
    return { ...parsed, lane: parsed.lane, docHint, model: input.model };
  }

  for (let step = 0; step < 4; step += 1) {
    const forceText = !allowTools || step === 3;
    const generated = await generateOnce(
      ai,
      {
        model: input.model,
        contents,
        config: {
          systemInstruction: [SYSTEM, input.pdfText ? DOCUMENT_AUDIT : "", factNote, input.profileNote].filter(Boolean).join("\n\n"),
          temperature: 0.4,
          maxOutputTokens: input.pdfText ? 4096 : 2048,
          tools: allowTools ? [{ functionDeclarations: ADVICE_TOOL_DECLARATIONS }] : undefined,
          toolConfig: forceText ? { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } : undefined,
          abortSignal: AbortSignal.timeout(input.pdfText ? 45000 : 12000),
        },
      },
      input.onReply,
    );
    const calls = generated.calls;
    if (!calls.length || forceText) {
      const text = generated.text;
      if (!text) {
        console.error("advice empty");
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
    const modelContent = generated.modelContent;
    contents.push(modelContent?.parts?.length ? { role: "model", parts: modelContent.parts } : {
      role: "model",
      parts: calls.map((call) => ({ functionCall: call })),
    });
    const responses = await Promise.all(calls.map(async (call) => {
      const name = call.name || "";
      try {
        const output = await Promise.race([
          runAdviceTool(name, call.args, input.context),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2800)),
        ]);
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
