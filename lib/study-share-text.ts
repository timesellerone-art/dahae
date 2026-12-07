const PROMPT_NOISE =
  /이 사진이 무엇인지 핵심만 바로 설명해주고, 상품이면 최저가와 구매 정보를 알려줘|이 사진이 무엇인지|이 사진 좀 봐줘|\(사진을 첨부했어요\)|최저가와 구매 정보/;

const TOPICS: { label: string; pattern: RegExp }[] = [
  { label: "함수 극한값 계산", pattern: /극한|\\lim/ },
  { label: "등비수열", pattern: /등비\s*수열|공비/ },
  { label: "등차수열", pattern: /등차\s*수열|공차/ },
  { label: "지수와 로그", pattern: /지수|로그/ },
  { label: "삼각함수", pattern: /삼각\s*함수/ },
  { label: "미분", pattern: /미분/ },
  { label: "적분", pattern: /적분/ },
  { label: "확률과 통계", pattern: /확률|통계/ },
  { label: "이차함수", pattern: /이차\s*함수/ },
  { label: "이차방정식", pattern: /이차\s*방정식/ },
  { label: "방정식", pattern: /방정식/ },
  { label: "함수", pattern: /함수/ },
  { label: "영어 독해", pattern: /영어|독해/ },
  { label: "국어", pattern: /국어|문학|비문학|화법|작문/ },
  { label: "한국사", pattern: /한국사|사료/ },
  { label: "물리학", pattern: /물리/ },
  { label: "화학", pattern: /화학/ },
  { label: "생명과학", pattern: /생명\s*과학/ },
  { label: "지구과학", pattern: /지구\s*과학/ },
];

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripMath(value: string): string {
  return value
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$[^$\n]+\$/g, " ")
    .replace(/\\(?:lim|frac|dfrac|tfrac|sqrt|sum|int|cdot|times|left|right|text|mathrm)[a-zA-Z]*/g, " ")
    .replace(/[{}_^$\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function answerNumber(answer: string): string {
  const head = answer.split(/\n\s*\[?\s*2\s*[.)]/)[0] ?? answer;
  return head.match(/정답(?:은|이)?\s*([1-5])\s*번/)?.[1] ?? "";
}

export function studyShareTitle(question: string, answer: string): string {
  const source = `${question}\n${answer}`;
  const topic = TOPICS.find((item) => item.pattern.test(source))?.label ?? "";
  const asked = stripMath(oneLine(question)).replace(PROMPT_NOISE, "").trim();
  const usable =
    asked &&
    asked.length <= 42 &&
    !PROMPT_NOISE.test(asked) &&
    !/정답\s*및\s*출제|인식된\s*문제|시험\s*직전|\[?\s*[1-5]\s*[.)]/.test(asked)
      ? asked
      : "";
  const label = topic ? `${topic} 문제` : usable || "학습 문제";
  const titled = /문제$/.test(label) ? label : `${label} 문제`;
  const number = answerNumber(answer);
  return (number ? `${titled} (정답 ${number}번)` : titled).replace(/\s+/g, " ").slice(0, 72);
}

export function studyShareBlurb(question: string, answer: string): string {
  return `OBRA 1타 AI 정밀 풀이 - ${studyShareTitle(question, answer)}`;
}
