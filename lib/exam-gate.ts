import { GoogleGenAI, Type } from "@google/genai";

const MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-3-flash-preview", "gemini-3-flash"];

const PROMPT = `이 사진이 풀어야 하는 학습 문제인지 한 가지만 판별한다. 출력은 {"is_exam_problem": true 또는 false} JSON 하나다.

is_exam_problem true:
- 객관식 선지 ①②③④⑤, 배점 [3점], "~의 값을 구하시오", "옳은 것은?" 같은 시험·문제집 문항
- 선지나 문제 번호가 없어도, 풀어야 하는 수학 방정식·적분·함수·기하 도형, 손글씨 수식 계산, 빈칸(____)이 있는 영어·국어 독해

is_exam_problem false:
- 계약서, 고지서, 영수증, 약 봉투, 메뉴판, 안내문, 질문이나 빈칸이 없는 책 본문, 일상 사물·풍경`;

export async function classifyExamImage(apiKey: string, imageBase64: string, mimeType: string): Promise<boolean> {
  const data = imageBase64.replace(/^data:image\/[-+.\w]+;base64,/i, "");
  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  for (const model of MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: PROMPT }, { inlineData: { mimeType, data } }] }],
        config: {
          temperature: 0,
          maxOutputTokens: 32,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: { is_exam_problem: { type: Type.BOOLEAN } },
            required: ["is_exam_problem"],
          },
          abortSignal: AbortSignal.timeout(8000),
        },
      });
      const text = response.text ?? "";
      const parsed = JSON.parse(text) as { is_exam_problem?: boolean };
      return parsed.is_exam_problem === true;
    } catch {
      continue;
    }
  }
  return false;
}
