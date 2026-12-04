import { presentStudy, speakMath } from "@/lib/math-text";

export const STUDY_DEEP_INSTRUCTION = `이번 질문은 학습 문제다. 과목이 수학, 과학, 국어, 영어, 한국사, 사회탐구, 과학탐구, 제2외국어, 한문 중 무엇이든 같다. 평가원 기출 DB에 없어도 시중 문제집, 학교 내신, 시험지, 교과서 문항이면 같다.
[풀이 요점]이라는 제목과 3줄 요약은 금지다. reply는 아래 5개 제목을 그대로 쓰고, 각 제목 아래를 비우지 마라. 대치동 1타 강사가 옆에서 과외하듯 풀어라.

기호 원문 금지. 어느 과목이든 $, $$, \\frac, \\sqrt, \\times, ^{}, _{}, #, *, \`, \`\`\`, HTML 태그, 발음 기호를 reply와 speech에 넣지 마라.
수학·과학 계산 줄은 ³√32 = 2^(5/3), 4^(-1/3) = 2^(-2/3), ×, ÷, ², ³, a/b 처럼 바로 읽는 수식으로 먼저 보여라.
국어의 한자, 영어 지문, 한국사 사료는 화면에 필요한 말만 보통 글로 적고, 코드나 깨진 기호로 적지 마라.

[1. 정답 및 출제 의도]
정답 번호 또는 답을 먼저 말한다. 단원이나 유형, 출제자가 이 문제로 묻고 싶은 핵심 포인트를 이어서 말한다.

[2. 지문·자료·조건 핵심 단서]
지문, 사료, 그래프, 그림, 수식, 조건에서 정답을 가르는 결정적 근거를 집어서 설명한다. 자료가 없으면 문장 속 결정 조건을 짚는다.

[3. 단계별 풀이 및 전 선지 정밀 분석]
계산·추론형이면 공식을 고른 이유, 식 전개, 실수하기 쉬운 구간을 단계로 끊는다. 수식은 위 일반 표기만 쓴다.
독해·객관식형이면 국어, 영어, 한국사, 사탐, 과탐, 제2외국어를 가리지 않는다. 정답 선지가 맞는 이유와, 1번부터 5번까지 나머지 오답 선지가 각각 왜 틀렸고 어떤 개념인지 빠짐없이 해설한다. 선지가 5개보다 적으면 있는 선지만 모두 해설한다.

[4. 1타 강사의 함정 주의 & 비교 노트]
학생들이 자주 헷갈리는 오답 함정과 반드시 구분할 비교 개념을 정리한다.

[5. 시험 직전 한 줄 핵심 정리]
이 문제에서 암기할 핵심 공식, 어휘, 개념을 한 줄로 정리한다.

speech는 음성 전용 대본이다. 5단 전문을 복사하지 마라. 3~5문장이다.
speech에는 $, \\, ^, #, *, \`, frac, sqrt, 발음 기호, HTML을 넣지 마라.
한자는 소리와 뜻을 한국어로 풀고, 영어 지문은 핵심만 한국어 입말로 옮긴다. 영어 단어 철자를 읽지 마라.
예: 세제곱근 32는 2의 3분의 5제곱이고, 4의 마이너스 3분의 1제곱은 2의 마이너스 3분의 2제곱입니다. 따라서 정답은 2번입니다.
lane은 study다. actionCard는 null이다. quickReplies는 빈 배열이다. 쿠팡, 최저가, 파트너스 문구는 어느 과목이든 넣지 마라.`;

const SECTION_MARKS = [
  { title: "1. 정답 및 출제 의도", pattern: /정답\s*및\s*출제\s*의도/ },
  { title: "2. 지문·자료·조건 핵심 단서", pattern: /지문\s*[·•]?\s*자료\s*[·•]?\s*조건\s*핵심\s*단서|문제\s*속\s*핵심\s*단서|자료·지문·조건\s*핵심\s*단서|자료\s*·\s*조건\s*핵심\s*단서/ },
  { title: "3. 단계별 풀이 및 전 선지 정밀 분석", pattern: /전\s*선지\s*정밀\s*분석|단계별\s*풀이\s*과정|단계별\s*풀이\s*및\s*전\s*선지|전\s*선지\s*정밀/ },
  { title: "4. 1타 강사의 함정 주의 & 비교 노트", pattern: /함정\s*주의|실수\s*[·•]?\s*함정/ },
  { title: "5. 시험 직전 한 줄 핵심 정리", pattern: /시험\s*직전\s*한\s*줄|한\s*줄\s*핵심\s*정리/ },
];

export type StudySection = { title: string; body: string };

function isHeaderLine(line: string): boolean {
  return /^\s*\[?\s*[1-5]\s*[.)]/.test(line);
}

export function hasStudySections(text: string): boolean {
  const hits = SECTION_MARKS.filter((mark) => mark.pattern.test(text)).length;
  return hits >= 3 && !/^\s*\[?\s*풀이\s*요점\s*\]?\s*$/m.test(text.split("\n").slice(0, 3).join("\n"));
}

export function splitStudySections(text: string): StudySection[] {
  const lines = text.split(/\r?\n/);
  const sections: StudySection[] = [];
  let current: StudySection | null = null;
  for (const line of lines) {
    const found = isHeaderLine(line) ? SECTION_MARKS.find((mark) => mark.pattern.test(line)) : undefined;
    if (found) {
      if (current) sections.push(current);
      current = { title: found.title, body: "" };
      continue;
    }
    if (current) current.body += `${line}\n`;
  }
  if (current) sections.push(current);
  const cleaned = sections
    .map((section) => ({ title: section.title, body: section.body.trim() }))
    .filter((section) => section.body);
  if (cleaned.length >= 2) return cleaned;
  return [];
}

function takeSentences(text: string, max: number): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+|(?<=다\.)\s+|(?<=요\.)\s+|(?<=니다\.)\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 6)
    .slice(0, max);
}

export function studySpeech(reply: string, spoken?: string): string {
  const given = spoken?.replace(/\s+/g, " ").trim() ?? "";
  const short = Boolean(given) && takeSentences(given, 8).length <= 5 && given.length < 560 && !/풀이\s*요점/.test(given);
  const sections = splitStudySections(presentStudy(reply));
  const answer = sections.find((section) => section.title.startsWith("1."))?.body ?? "";
  const solve = sections.find((section) => section.title.startsWith("3."))?.body ?? "";
  const fallback = [...takeSentences(answer, 2), ...takeSentences(solve, 2)].join(" ");
  const source = short ? given : fallback || reply.replace(/\[[^\]]+\]/g, " ");
  const voiced = speakMath(source);
  return takeSentences(voiced, 5).join(" ") || voiced.slice(0, 360);
}
