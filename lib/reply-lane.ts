import { hasStudySections } from "@/lib/study-answer";
import { isStudyQuestion } from "@/lib/study-question";
import { REPLY_LANES, type ReplyLane } from "@/lib/types";

const BUY = /구매|최저가|사\s*줘|쇼핑|장바구니|쿠팡/;
const LIVING =
  /강아지|고양이|반려|애완|식물|화분|풍경|노을|하늘|바다|산\b|사람|얼굴|아기|아이|영수증|간판|메뉴판|음식점|식당|카페/;
const GOODS =
  /소프트바|초콜릿|과자|음료|화장품|크림|로션|샴푸|세제|옷|신발|충전기|이어폰|영양제|비타민|생수|라면|우유|책|소설|생활용품/;

export function classifyReplyLane(input: {
  text: string;
  reply?: string;
  itemName?: string;
  hasImage?: boolean;
  modelLane?: string;
}): ReplyLane {
  const text = input.text ?? "";
  const reply = input.reply ?? "";
  const itemName = input.itemName ?? "";
  const blob = `${text}\n${itemName}\n${reply}`;
  const asked = text.replace(/상품이면\s*최저가와\s*구매\s*정보를\s*알려줘/g, "");
  const buy = BUY.test(asked);
  const model = REPLY_LANES.find((lane) => lane === input.modelLane);
  const solution = hasStudySections(reply) || /\\frac|\\sqrt|\\sin|\\cos|\\lim|\[Step\s*\d|풀이\s*요점/.test(reply) || (/정답/.test(reply) && /선지|풀이|방정식|근호|지문|어휘|문법|사료/.test(reply));
  if (solution || (!buy && (isStudyQuestion(text) || isStudyQuestion(itemName) || model === "study"))) return "study";
  if (LIVING.test(blob) && !buy) return "living";
  if (buy || GOODS.test(itemName) || (GOODS.test(blob) && (buy || input.hasImage))) return "product";
  if (model === "product" && !LIVING.test(blob)) return "product";
  if (model === "study") return "study";
  if (model === "living") return "living";
  if (model === "general") return "general";
  return input.hasImage ? "living" : "general";
}
