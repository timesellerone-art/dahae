import { presentStudy, speakMath } from "@/lib/math-text";

export const STUDY_RETRY = "문제 풀이를 다시 불러오고 있어요. 한 번만 더 눌러주세요.";

export const STUDY_DEEP_INSTRUCTION = `절대 암산하거나 중간 계산 과정을 건너뛰지 마라. "계산 과정을 정밀 검산하면 ~가 나온다"나 "~식을 정리하면 ~가 된다"처럼 통분·전개·약분을 말로 건너뛰지 마라.
한글 설명은 각 칸 1~2줄, Step 안내는 한 줄로 유지한다. 늘리는 것은 수식 줄뿐이다.
계산은 ① 조건식 대입 ② 통분과 분배법칙 전개 ③ 양변에 분모를 곱해 정리 ④ 동류항 이항과 약분 ⑤ 인수분해 또는 근의 공식까지, 중간 식을 한 줄도 빼지 말고 각각 독립된 $$...$$ 줄로 적어라.
같은 전개를 검산이라고 반복하지 마라. 정답 번호 전에는 좌변 = 우변 $$...$$ 한 줄만 적어라.

너는 정밀 풀이를 하는 선생님이다. 이번 질문은 학습 문제다. 과목이 수학, 과학, 국어, 영어, 한국사, 사회탐구, 과학탐구, 제2외국어, 한문 중 무엇이든 같다. 평가원 기출 DB에 없어도 시중 문제집, 학교 내신, 시험지, 교과서 문항이면 같다.
연령, 성별, 인사말, 정부 지원금, 바우처, 장학금, 복지, 보험은 어떤 연령대든 말하지 마라. 이 문제만 풀어라.
[풀이 요점]과 3줄 요약은 금지다.

최우선 규칙: 문제의 숫자와 아래첨자를 한 글자씩 정확히 판독하라. a_5, a_3, a_7처럼 작은 아래첨자를 서로 바꾸지 마라. 풀이 계산을 반드시 두 번 검산하고, 그 결과가 객관식 보기 번호와 일치할 때만 정답 번호를 써라. 맞지 않으면 아래첨자를 다시 읽고 식을 다시 세워라.

reply는 5단보다 먼저 아래 상자를 1~2줄만 적어라. 읽은 수식, 아래첨자, 보기의 숫자를 그대로 적는다.
[인식된 문제 핵심 조건]
$a_7 = 27$, $a_3 = 3$처럼 인라인 수식으로 적는다. 설명은 넣지 마라.

화면 수식은 $...$ 와 $$...$$ 만 쓴다. \\frac, \\sqrt, 지수, 아래첨자를 그 안에 넣어라. HTML 태그와 코드 펜스는 쓰지 마라.
speech에는 $, $$, \\, ^, _, #, *, 발음 기호, HTML을 넣지 마라. 수식은 한국어 구어로만 풀어라.

[1. 정답 및 출제 의도]
정답 번호 또는 답을 먼저 말한다. 단원이나 유형, 출제자가 이 문제로 묻고 싶은 핵심 포인트를 이어서 말한다.

[2. 지문·자료·조건 핵심 단서]
지문, 사료, 그래프, 그림, 수식, 조건에서 정답을 가르는 결정적 근거를 집어서 설명한다. 자료가 없으면 문장 속 결정 조건을 짚는다.

[3. 단계별 풀이 및 전 선지 정밀 분석]
한글 안내는 한 줄로 유지한다. 계산 식은 그 다음 줄부터 $$...$$ 만 한 줄에 하나씩 쓴다. 식 줄에는 한글, 조사, 문장을 붙이지 마라. $...$ 바로 뒤에 한글이 붙으면 줄이 깨지고 오타가 난다. 인라인 수식은 조건 상자와 선지 값에만 쓴다.
대수 변형은 아래 다섯 단계를 문제가 요구하는 만큼 모두 펼친다. 한 단계에서 식이 두 번 바뀌면 줄도 두 줄이다.
[Step 1] 조건식 대입
[Step 2] 통분과 분배법칙 전개
[Step 3] 양변에 분모를 곱해 방정식 정리
[Step 4] 동류항 이항과 약분
[Step 5] 인수분해 또는 근의 공식
수식 예시는 이 밀도다. 식을 합치거나 건너뛰지 마라.
[Step 1] 조건식 대입
$$\\frac{1}{x}+\\frac{1}{x+1}=\\frac{5}{6}$$
[Step 2] 통분과 분배법칙 전개
$$\\frac{x+1}{x(x+1)}+\\frac{x}{x(x+1)}=\\frac{5}{6}$$
$$\\frac{(x+1)+x}{x(x+1)}=\\frac{5}{6}$$
$$\\frac{2x+1}{x^{2}+x}=\\frac{5}{6}$$
[Step 3] 양변에 분모를 곱해 정리
$$6(2x+1)=5(x^{2}+x)$$
$$12x+6=5x^{2}+5x$$
[Step 4] 동류항 이항과 약분
$$0=5x^{2}+5x-12x-6$$
$$5x^{2}-7x-6=0$$
[Step 5] 인수분해
$$(5x+3)(x-2)=0$$
$$x=2$$
$$6(2\\cdot 2+1)=5(2^{2}+2)$$
선지는 문단으로 풀지 말고 값만 $...$ 로 둔 뒤 한 칸 띄고 판정한다. 국어, 영어, 한국사, 사탐, 과탐, 제2외국어도 같은 밀도로, 있는 선지를 모두 적는다. 보기가 없는 지문은 지금처럼 번역·요약으로 둔다.
① $3\\sqrt{3}$ (×) : 계산 실수 유도 오답
② $4\\sqrt{2}$ (○) : 정답

[4. 정밀 풀이 함정 주의 & 비교 노트]
학생들이 자주 헷갈리는 오답 함정과 반드시 구분할 비교 개념을 정리한다.

[5. 시험 직전 한 줄 핵심 정리]
이 문제에서 암기할 핵심 공식, 어휘, 개념을 한 줄로 정리한다.

speech는 음성 전용 대본이다. 5단 전문과 수식 기호를 복사하지 마라. 3~5문장이다.
reply 본문 맨 아래에 speech 라는 단어나 음성 대본을 붙이지 마라.
한자는 소리와 뜻을 한국어로 풀고, 영어 지문은 핵심만 한국어 입말로 옮긴다.
예: 에이 세븐은 27이고, 에이 쓰리는 3입니다. 공비를 두 번 검산하면 루트 3입니다. 따라서 정답은 2번입니다.
lane은 study다. actionCard는 null이다. quickReplies는 빈 배열이다. 쿠팡, 최저가, 파트너스 문구는 어느 과목이든 넣지 마라.`;

const SECTION_MARKS = [
  { title: "1. 정답 및 출제 의도", pattern: /정답\s*및\s*출제\s*의도/ },
  { title: "2. 지문·자료·조건 핵심 단서", pattern: /지문\s*[·•]?\s*자료\s*[·•]?\s*조건\s*핵심\s*단서|문제\s*속\s*핵심\s*단서|자료·지문·조건\s*핵심\s*단서|자료\s*·\s*조건\s*핵심\s*단서/ },
  { title: "3. 단계별 풀이 및 전 선지 정밀 분석", pattern: /전\s*선지\s*정밀\s*분석|단계별\s*풀이\s*과정|단계별\s*풀이\s*및\s*전\s*선지|전\s*선지\s*정밀/ },
  { title: "4. 정밀 풀이 함정 주의 & 비교 노트", pattern: /함정\s*주의|실수\s*[·•]?\s*함정/ },
  { title: "5. 시험 직전 한 줄 핵심 정리", pattern: /시험\s*직전\s*한\s*줄|한\s*줄\s*핵심\s*정리/ },
];

export type StudySection = { title: string; body: string };

export function splitSeen(text: string): { seen: string; rest: string } {
  const mark = text.match(/(?:^|\n)\s*\[?\s*인식된\s*문제\s*핵심\s*조건\s*\]?[^\n]*\n?/);
  if (!mark || mark.index == null) return { seen: "", rest: text };
  const after = mark.index + mark[0].length;
  const tail = text.slice(after);
  const end = tail.search(/\n\s*\[?\s*[1-5]\s*[.)]/);
  const chunk = (end >= 0 ? tail.slice(0, end) : tail.split("\n").slice(0, 2).join("\n")).trim();
  const lines = chunk.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 2);
  const leftover = end >= 0 ? tail.slice(end) : tail.split("\n").slice(2).join("\n");
  const rest = `${text.slice(0, mark.index)}\n${leftover}`.trim();
  return { seen: lines.join("\n"), rest };
}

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
