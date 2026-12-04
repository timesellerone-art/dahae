const STUDY = /학습|공부|숙제|문제|풀어|풀이|시험|수능|내신|수학|영어|국어|과학|사회|역사|한국사|사탐|과탐|사회\s*탐구|과학\s*탐구|한문|생활과\s*윤리|윤리와\s*사상|한국지리|세계지리|물리학|생명과학|지구과학|일본어|중국어|독일어|프랑스어|스페인어|러시아어|아랍어|베트남어|제2외국어|문법|공식|개념|오답|기출|단어|독해|지문|선지|사료|과제|1타|정밀\s*풀이/;
const EQUATION = /\\frac|\\sqrt|√|방정식|[0-9xyz]\s*\^\s*[-({\d]|[xyz0-9][²³]/i;

export function isStudyQuestion(text: string): boolean {
  return STUDY.test(text) || EQUATION.test(text);
}
