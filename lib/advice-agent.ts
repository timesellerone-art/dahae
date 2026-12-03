import { FunctionCallingConfigMode, GoogleGenAI, type Content, type Part } from "@google/genai";
import { ADVICE_TOOL_DECLARATIONS, runAdviceTool, type ToolContext } from "@/lib/advice-tools";

type Turn = { role: "user" | "assistant"; text: string };

const SYSTEM = `너는 생활 비서 앱 다해줘다. 쉬운 한국어 해요체로 답한다.
사용자 질문과 사진의 의도를 네가 직접 판단하고, 공공데이터가 필요하면 제공된 도구를 호출한다. 한 번에 여러 도구를 호출해도 된다.
도구 결과가 돌아오면 그 실제 수치, 장소 이름, 주소, 요금만 바탕으로 바로 답한다. 결과에 없는 숫자는 만들지 않는다.
찾아드릴게요, 알아보고 있어요, 확인해 볼게요처럼 조회 전에 말을 끝내지 않는다. 지역을 정정하면 그 지역 인자로 도구를 다시 호출한다.
도구가 필요 없는 일상 대화는 도구 없이 이어서 답한다.`;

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

function contextText(text: string, ctx: ToolContext): string {
  const place = [ctx.sido, ctx.sigungu].filter(Boolean).join(" ");
  const point = ctx.lat != null && ctx.lng != null ? `위도 ${ctx.lat}, 경도 ${ctx.lng}` : "좌표 없음";
  return [`지금 시각: ${clock()}`, `현재 위치: ${place || "주소 없음"} (${point})`, text ? `사용자 말:\n${text}` : "사용자가 사진을 보냈습니다."].join("\n");
}

export async function runAdviceAgent(input: {
  apiKey: string;
  model: string;
  text: string;
  history: Turn[];
  context: ToolContext;
  imageBase64?: string;
  mimeType?: string;
}): Promise<{ text: string; model: string }> {
  const ai = new GoogleGenAI({ apiKey: input.apiKey, apiVersion: "v1beta" });
  const contents: Content[] = [];
  for (const turn of input.history.slice(-6)) {
    contents.push({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.text }] });
  }
  const parts: Part[] = [{ text: contextText(input.text, input.context) }];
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
      return { text, model: input.model };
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
