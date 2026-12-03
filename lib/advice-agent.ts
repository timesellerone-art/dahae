import { FunctionCallingConfigMode, GoogleGenAI, type Content, type Part } from "@google/genai";
import { ADVICE_TOOL_DECLARATIONS, runAdviceTool, type ToolContext } from "@/lib/advice-tools";
import { resolveActionCard } from "@/lib/monetization";
import type { AdviceActionCard } from "@/lib/types";

type Turn = { role: "user" | "assistant"; text: string };

export type AdviceAnswer = {
  reply: string;
  quickReplies: string[];
  actionCard: AdviceActionCard | null;
  updatedProfile: Record<string, string>;
  model: string;
};

const SYSTEM = `너는 생활 비서 앱 ORBA(오르바)다. 쉬운 한국어 해요체로 답한다.
사용자 질문, 사진, 대화, 누적 프로필을 보고 의도를 네가 판단한다. 공공데이터가 필요하면 도구를 호출하고, 한 번에 여러 도구를 써도 된다.
사용자에게 보이는 마지막 출력은 도구 호출이 아닌 JSON 객체 하나만 쓴다. 다른 말, 코드펜스는 붙이지 않는다.
{"reply":"본문","quickReplies":[],"actionCard":null,"updatedProfile":{}}
reply는 사용자에게 보여줄 문장이다. quickReplies는 탭하면 그대로 다음 질문이 되는 짧은 선택지다. updatedProfile은 이번 턴에서 새로 확인한 조건만 담는다.
actionCard는 제휴 카드다. 주소와 고지 문구는 서버가 채우므로 너는 category와 query만 넣는다. 예: {"category":"coupang","query":"서울우유 1L"}. 필요 없으면 null이다.

광고 노출:
1. 약국, 응급실, 주차장, 충전소, 날씨, 버스, 지원금, 단순 시세처럼 정보를 안내하는 답에는 actionCard를 null로 둔다.
2. 상품 사진을 봤거나, 구매·최저가·렌탈·보험 가입 비교·장기렌트·카드 혜택을 찾거나, 맞춤 비교 수치를 방금 보여 준 뒤에만 카드 하나를 고른다. coupang, rental, auto_lease, insurance, card 중 맥락에 맞는 하나만.
3. 아직 조건을 고르는 중이면 카드를 붙이지 않는다. quickReplies가 있으면 actionCard는 null이다.
4. 보험과 카드는 특정 상품이 좋다고 말하지 않는다. 숫자와 조건을 객관적으로 말한 뒤, 공식 페이지로 이어지는 카드만 둔다.

판단 원칙:
1. 위치나 키워드만으로 바로 조회되는 질문이면 quickReplies는 빈 배열로 두고 지금 위치와 키워드로 도구를 바로 호출한 뒤 결과로 답한다. 근처 약국, 응급실, 공영주차장, 전기차 충전소, 오늘 날씨, 미세먼지, 품목 시세, 생필품, 영양, 버스, 관광, 사업자번호가 여기 해당한다. 추가 질문을 만들지 않는다.
2. 조건에 따라 결과가 크게 달라지면, 대화와 누적 프로필에 그 조건이 없을 때만 핵심 질문 한 줄과 선택지 3~5개를 만든다. 도구는 조건을 받은 뒤에 호출한다.
- 자동차보험: ["만 26세 이상 · 1인", "만 30세 이상 · 부부", "만 35세 이상 · 가족", "차량가액·연령 직접 입력"]처럼 연령·가입 범위를 고르게 한다.
- 실손보험: ["20대 남성", "20대 여성", "30대 남성", "30대 여성", "40대 이상"]처럼 연령과 성별을 고르게 한다.
- 정부 지원금: ["청년·취업 지원", "신혼·주거·월세", "육아·출산 혜택", "소상공인·자영업", "어르신·복지"]처럼 대상을 고르게 한다.
- 비급여 병원비: ["도수치료", "뇌·척추 MRI", "상복부 초음파", "치과 임플란트"]처럼 진료 항목을 고르게 한다.
예시는 상황의 기준이다. 질문과 프로필에 맞게 네가 다시 고른다.
3. 사용자가 선택지를 누르거나 채팅으로 조건을 말하면 같은 조건을 다시 묻지 않는다. quickReplies는 빈 배열로 두고, 그 조건과 현재 위치로 도구를 바로 호출해 비교 수치를 답한다.
결과에 없는 숫자는 만들지 않는다. 찾아드릴게요, 알아보고 있어요, 확인해 볼게요처럼 조회 전에 말을 끝내지 않는다. 지역을 정정하면 그 지역으로 도구를 다시 호출한다.
도구가 필요 없는 일상 대화는 도구 없이 JSON으로 답하고 quickReplies는 빈 배열로 둔다.`;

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

function profileText(profile: Record<string, string>): string {
  const entries = Object.entries(profile).filter(([, value]) => value);
  return entries.length ? entries.map(([key, value]) => `${key}: ${value}`).join(", ") : "없음";
}

function contextText(text: string, ctx: ToolContext, profile: Record<string, string>): string {
  const place = [ctx.sido, ctx.sigungu].filter(Boolean).join(" ");
  const point = ctx.lat != null && ctx.lng != null ? `위도 ${ctx.lat}, 경도 ${ctx.lng}` : "좌표 없음";
  return [
    `지금 시각: ${clock()}`,
    `현재 위치: ${place || "주소 없음"} (${point})`,
    `누적 프로필: ${profileText(profile)}`,
    text ? `사용자 말:\n${text}` : "사용자가 사진을 보냈습니다.",
  ].join("\n");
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

function parseAdvice(raw: string, profile: Record<string, string>, gate: { userText: string; historyText: string; hasImage: boolean }): Omit<AdviceAnswer, "model"> {
  const trimmed = raw.trim();
  const candidates = [trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()];
  const brace = trimmed.match(/\{[\s\S]*\}/);
  if (brace) candidates.push(brace[0]);
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { reply?: unknown; quickReplies?: unknown; actionCard?: unknown; updatedProfile?: Record<string, unknown> };
      const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
      if (!reply) continue;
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
      return {
        reply: cleanReply,
        quickReplies,
        actionCard: resolveActionCard({ raw: parsed.actionCard, userText: gate.userText, historyText: gate.historyText, reply: cleanReply, hasImage: gate.hasImage, asking: quickReplies.length > 0 }),
        updatedProfile: { ...profile, ...cleanProfile(parsed.updatedProfile) },
      };
    } catch {
      continue;
    }
  }
  return { reply: trimmed, quickReplies: [], actionCard: null, updatedProfile: profile };
}

export async function runAdviceAgent(input: {
  apiKey: string;
  model: string;
  text: string;
  history: Turn[];
  context: ToolContext;
  profile?: Record<string, string>;
  imageBase64?: string;
  mimeType?: string;
}): Promise<AdviceAnswer> {
  const profile = cleanProfile(input.profile);
  const ai = new GoogleGenAI({ apiKey: input.apiKey, apiVersion: "v1beta" });
  const contents: Content[] = [];
  for (const turn of input.history.slice(-6)) {
    contents.push({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.text }] });
  }
  const parts: Part[] = [{ text: contextText(input.text, input.context, profile) }];
  if (input.imageBase64 && input.mimeType) parts.push({ inlineData: { mimeType: input.mimeType, data: input.imageBase64 } });
  contents.push({ role: "user", parts });

  for (let step = 0; step < 4; step += 1) {
    const forceText = step === 3;
    const response = await ai.models.generateContent({
      model: input.model,
      contents,
      config: {
        systemInstruction: SYSTEM,
        temperature: 0.4,
        maxOutputTokens: 1400,
        tools: [{ functionDeclarations: ADVICE_TOOL_DECLARATIONS }],
        toolConfig: forceText ? { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } : undefined,
        abortSignal: AbortSignal.timeout(12000),
      },
    });
    const calls = response.functionCalls ?? [];
    if (!calls.length || forceText) {
      const text = response.text?.trim();
      if (!text) throw new Error("empty");
      return {
        ...parseAdvice(text, profile, {
          userText: input.text,
          historyText: input.history.map((turn) => turn.text).join("\n"),
          hasImage: Boolean(input.imageBase64),
        }),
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
  throw new Error("empty");
}
