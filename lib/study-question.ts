const STUDY = /학습|공부|숙제|문제|풀어|풀이|시험|수능|내신|수학|영어|국어|과학|사회|역사|문법|공식|개념|오답|기출|단어|독해|과제|1타|정밀\s*풀이/;

export function isStudyQuestion(text: string): boolean {
  return STUDY.test(text);
}
