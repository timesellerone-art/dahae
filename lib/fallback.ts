import type { Intent, SolveResult } from "@/lib/types";
import { buildPlaceResult, type PlaceKind, type PlaceSearchResult } from "@/lib/pharmacy";
import { asksScamCheck } from "@/lib/ad-free";
import { looksLikeScam, scamScore } from "@/lib/safety";

function result(
  partial: Omit<SolveResult, "source"> & { source?: SolveResult["source"] },
): SolveResult {
  return { source: "guide", ...partial };
}

function scamResult(text: string, forced: boolean): SolveResult {
  const score = scamScore(text);
  if (score >= 2 || looksLikeScam(text)) {
    return result({
      intent: "SCAM_CHECK",
      summarySpeech:
        "위험한 내용이에요. 돈이나 인증번호를 보내지 마시고, 문자에 적힌 번호로 다시 걸지 마세요. 직접 아는 번호로 확인하세요.",
      displayTitle: "위험한 내용이에요",
      displayBody: [
        "이 내용은 위험한 표시가 있어요.",
        "",
        "· 돈이나 인증번호를 보내지 마세요.",
        "· 폰을 원격으로 보여 주지 마세요.",
        "· 링크를 누르지 마세요.",
        "",
        "기관이나 가족이라고 해도, 문자 속 번호로 다시 걸지 말고 직접 아는 번호로 확인하세요.",
      ].join("\n"),
      riskLevel: "DANGER",
      actions: [
        {
          type: "COPY_TEXT",
          label: "거절 문장 복사",
          payload: "잘못 보내신 것 같아요. 송금하거나 앱을 설치하지 않겠습니다.",
        },
        {
          type: "NOTIFY_PARTNER",
          label: "함께 확인하기",
          payload: "이상한 문자를 받았어요. 같이 확인해 줄래요? 돈이나 인증번호는 보내지 않을게요.",
        },
      ],
    });
  }
  if (score >= 1 || forced) {
    return result({
      intent: "SCAM_CHECK",
      summarySpeech: forced
        ? "확실한 위험 표시는 적어요. 그래도 링크를 누르거나 돈을 보내기 전에 보낸 사람에게 직접 확인하세요."
        : "한번 더 확인할 만한 표현이 있어요. 링크를 누르기 전에 보낸 사람에게 직접 확인하세요.",
      displayTitle: forced ? "위험한 표시는 적어요" : "한번 더 확인해요",
      displayBody: forced
        ? "확실한 위험 단어는 안 보여요. 그래도 급하게 돈, 비밀번호, 앱 설치를 요구하면 멈추고 직접 확인하세요."
        : "당첨, 링크, 급한 요청처럼 한번 더 볼 표현이 있어요. 돈을 보내거나 비밀번호를 말하기 전에 직접 확인하세요.",
      riskLevel: forced && score === 0 ? "SAFE" : "WARNING",
      actions: [
        {
          type: "COPY_TEXT",
          label: "확인 문장 복사",
          payload: "본인 맞으신가요? 링크는 누르지 않았고, 전화로 먼저 확인할게요.",
        },
      ],
    });
  }
  return result({
    intent: "SCAM_CHECK",
    summarySpeech: "위험한 표시는 안 보여요. 그래도 이상한 느낌이 들면 보내기 전에 한번 더 물어보세요.",
    displayTitle: "위험한 표시 없음",
    displayBody: "지금 본문에서는 위험한 표현이 보이지 않아요.",
    riskLevel: "SAFE",
    actions: [{ type: "COPY_TEXT", label: "내용 복사", payload: text.slice(0, 1000) }],
  });
}

function polishMessage(text: string): string {
  const cleaned = text
    .replace(/카톡|문자|메시지|대필|써\s*줘|적어\s*줘|대신|보내|작성/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const body = cleaned || "말씀하신 내용을 확인 부탁드립니다.";
  return `안녕하세요.\n${body}\n확인 부탁드립니다.\n감사합니다.`;
}

function begMessage(text: string): string {
  const item = text
    .replace(/사달라고|조르|사\s*줘|부탁|해\s*줘/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${item || "이거"} 필요한데, 괜찮으면 하나 부탁해도 될까?\n부담되면 그냥 말해 줘.`;
}

function dutchOf(text: string): { total: number; people: number } | null {
  const numbers = [...text.matchAll(/\d[\d,]*/g)].map((match) => Number(match[0].replace(/,/g, "")));
  if (numbers.length < 2) return null;
  const total = Math.max(...numbers);
  const people = numbers.find((value) => value >= 2 && value <= 30 && value !== total);
  if (!people || total < people) return null;
  return { total, people };
}

function alarmOf(text: string): string | null {
  const match = text.match(/(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  if (/오후|저녁|밤/.test(text) && hour < 12) hour += 12;
  if (/오전|아침|새벽/.test(text) && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function buildScamGuide(text: string, forced = false): SolveResult {
  return scamResult(text, forced);
}

export function buildFallback(input: {
  text: string;
  hasImage: boolean;
  hintIntent?: Intent;
  placeKind?: PlaceKind | null;
  places?: PlaceSearchResult | null;
}): SolveResult {
  const text = input.text.trim();
  const hint = input.hintIntent;

  if (input.placeKind && input.places) {
    return buildPlaceResult(input.placeKind, input.places);
  }
  if (input.hasImage && !text) {
    return result({
      intent: "IMAGE_EXPLAIN",
      summarySpeech: "사진을 받았어요. 연결되면 약봉투, 고지서, 상품을 쉬운 말로 풀어 드려요.",
      displayTitle: "사진을 받았어요",
      displayBody: "사진 속 글을 쉽게 풀어 드리려면 AI 연결이 필요해요. 연결 전에는 중요한 숫자와 날짜를 눈으로 한 번 더 확인해 주세요.",
      riskLevel: "SAFE",
      actions: [],
    });
  }
  if (hint === "SCAM_CHECK" || asksScamCheck(text)) {
    return scamResult(text, hint === "SCAM_CHECK" || /사기|피싱|스미싱|보이스\s*피싱|검찰|결제\s*승인/.test(text) || looksLikeScam(text));
  }
  if (hint === "COPYWRITING" || /카톡|문자|대필|답장|메일/.test(text)) {
    const message = polishMessage(text);
    return result({
      intent: "COPYWRITING",
      summarySpeech: "보낼 문장을 짧게 다듬었어요. 카톡으로 보내거나 복사해서 쓰세요.",
      displayTitle: "보낼 문장",
      displayBody: message,
      riskLevel: "SAFE",
      actions: [
        { type: "KAKAO_SHARE", label: "카톡으로 보내기", payload: message },
        { type: "COPY_TEXT", label: "문장 복사", payload: message },
      ],
    });
  }
  if (hint === "SOCIAL_REQUEST" || /조르|사달라고|사\s*줘|사\s*주/.test(text)) {
    const message = begMessage(text);
    return result({
      intent: "SOCIAL_REQUEST",
      summarySpeech: "부담 없이 부탁하는 문장을 만들었어요. 카톡으로 바로 보낼 수 있어요.",
      displayTitle: "부탁 문장",
      displayBody: message,
      riskLevel: "SAFE",
      actions: [
        { type: "ITEM_BEG_SHARE", label: "🎁 가족·친구에게 사달라고 조르기", payload: message },
        { type: "COPY_TEXT", label: "문장 복사", payload: message },
      ],
    });
  }
  if (hint === "MEMO" || /기억|메모|비번|비밀번호/.test(text)) {
    const fact = text.replace(/기억해\s*줘|메모해\s*줘|저장해\s*줘|해\s*줘/g, "").trim() || text;
    return result({
      intent: "MEMO",
      summarySpeech: "기억할 내용을 정리했어요. 메모 버튼을 누르면 이 기기에 저장해요.",
      displayTitle: "기억해 둘게요",
      displayBody: fact,
      riskLevel: "SAFE",
      actions: [{ type: "SAVE_MEMO", label: "메모함에 저장", payload: fact }],
    });
  }
  const dutch = dutchOf(text);
  if (hint === "DUTCH_PAY" || (/나눠|더치|n분의\s*1|1\s*\/\s*n/i.test(text) && dutch)) {
    if (!dutch) {
      return result({
        intent: "DUTCH_PAY",
        summarySpeech: "총액과 인원을 함께 말해 주세요. 예를 들면 사만 팔천 원 세 명이에요.",
        displayTitle: "금액과 인원이 필요해요",
        displayBody: "총액과 인원을 숫자로 적어 주세요.\n예) 48000원 3명",
        riskLevel: "SAFE",
        actions: [],
      });
    }
    const each = Math.ceil(dutch.total / dutch.people);
    const message = `총 ${dutch.total.toLocaleString("ko-KR")}원, ${dutch.people}명이면 한 사람당 ${each.toLocaleString("ko-KR")}원이에요.`;
    return result({
      intent: "DUTCH_PAY",
      summarySpeech: message,
      displayTitle: `한 사람당 ${each.toLocaleString("ko-KR")}원`,
      displayBody: message,
      riskLevel: "SAFE",
      actions: [{ type: "COPY_TEXT", label: "나눈 금액 복사", payload: message }],
    });
  }
  if (/최저가|얼마|가격|쿠팡/.test(text)) {
    const keyword = text.replace(/최저가|얼마|가격|알려\s*줘|찾아\s*줘|쿠팡/g, "").trim() || text;
    return result({
      intent: "PRICE_CHECK",
      summarySpeech: `${keyword} 가격을 쿠팡에서 바로 검색할 수 있어요. 화면의 가격표가 있으면 그 금액을 먼저 보세요.`,
      displayTitle: "가격 검색",
      displayBody: `검색어: ${keyword}\n실시간 최저가는 검색 결과에서 확인해 주세요.`,
      riskLevel: "SAFE",
      actions: [{ type: "COUPANG_SEARCH", label: "🛒 쿠팡 최저가 확인하기", payload: keyword }],
    });
  }
  if (/번역|영어로|일본어로|중국어로/.test(text)) {
    return result({
      intent: "TRANSLATE",
      summarySpeech: "정확한 번역은 AI 연결 후에 해 드려요. 지금은 원문을 복사해 두었어요.",
      displayTitle: "번역은 연결이 필요해요",
      displayBody: text,
      riskLevel: "SAFE",
      actions: [{ type: "COPY_TEXT", label: "원문 복사", payload: text }],
    });
  }
  const alarm = alarmOf(text);
  if (alarm && /알람|알려\s*줘|깨워/.test(text)) {
    return result({
      intent: "GENERAL_HELP",
      summarySpeech: `${alarm}에 알려 드릴게요. 이 창을 켜 둔 동안 소리로 알려 드려요.`,
      displayTitle: `${alarm} 알림`,
      displayBody: "브라우저를 켜 둔 동안 약속한 시간에 알려 드려요.",
      riskLevel: "SAFE",
      actions: [{ type: "SET_ALARM", label: "알림 맞추기", payload: `${alarm}|약속한 시간이에요` }],
    });
  }
  if (/택시|대리\s*운전|대리운전/.test(text)) {
    const destination = text.replace(/택시|불러\s*줘|호출|대리\s*운전|대리운전/g, "").trim() || "목적지";
    return result({
      intent: "GENERAL_HELP",
      summarySpeech: "목적지를 복사해 두었어요. 택시 화면을 열면 붙여넣을 수 있어요.",
      displayTitle: "택시 부르기",
      displayBody: `목적지: ${destination}`,
      riskLevel: "SAFE",
      actions: [{ type: "TAXI_CALL", label: "택시 앱 열기", payload: destination }],
    });
  }

  const echoed = text.slice(0, 500);
  return result({
    intent: "GENERAL_HELP",
    summarySpeech: "요청을 받았어요. 약국, 문자 작성, 사기 확인, 메모처럼 구체적으로 말씀해 주시면 바로 움직여요.",
    displayTitle: "이렇게 말씀해 보세요",
    displayBody: echoed
      ? `받은 말: ${echoed}\n\n· 지금 문 연 약국 찾아줘\n· 문자 내용 말로 들려주기\n· 의심 문자 복사해서 붙여넣기`
      : "가운데 큰 버튼으로 말하거나 사진을 찍어 주세요.",
    riskLevel: "SAFE",
    actions: echoed
      ? [
          { type: "COPY_TEXT", label: "내용 복사", payload: echoed },
          { type: "KAKAO_SHARE", label: "카톡으로 보내기", payload: echoed },
        ]
      : [],
  });
}
