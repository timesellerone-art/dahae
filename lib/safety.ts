const DANGER_PATTERNS = [
  /안전\s*계좌/,
  /원격\s*제어/,
  /원격으로/,
  /팀뷰어/i,
  /애니데스크/i,
  /anydesk/i,
  /teamviewer/i,
  /검찰/,
  /경찰청/,
  /자금\s*세탁/,
  /계좌가\s*범죄/,
  /납치/,
  /몸값/,
  /지금\s*당장\s*(송금|입금)/,
  /인증\s*번호/,
  /앱을?\s*설치/,
  /(아들|딸|자녀).{0,8}사고/,
  /원격\s*앱/,
];

export function looksLikeScam(text: string): boolean {
  return DANGER_PATTERNS.some((pattern) => pattern.test(text));
}

export function scamScore(text: string): number {
  let score = 0;
  if (looksLikeScam(text)) score += 2;
  if (/bit\.ly|무료\s*쿠폰|당첨|대출\s*승인|상품권|비밀번호를?\s*입력|링크를?\s*누르/i.test(text)) {
    score += 1;
  }
  return score;
}
