import { looksLikeScam } from "@/lib/safety";

const SCAM_ASK = /사기|피싱|스미싱|보이스\s*피싱|링크|택배|부고|검찰|결제\s*승인/;
const BEG_ASK = /조르|사달라고|사\s*줘|사\s*주/;

export function asksScamCheck(text: string): boolean {
  return SCAM_ASK.test(text) || looksLikeScam(text);
}

export function asksBeg(text: string): boolean {
  return BEG_ASK.test(text);
}

export function isAdFreeExempt(input: { hint?: string; text?: string; intent?: string }): boolean {
  if (input.hint === "SOCIAL_REQUEST" || input.hint === "SCAM_CHECK") return true;
  if (input.intent === "SOCIAL_REQUEST" || input.intent === "SCAM_CHECK") return true;
  const text = input.text ?? "";
  if (!text) return false;
  return asksScamCheck(text) || asksBeg(text);
}
