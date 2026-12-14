export type CalendarEvent = { title: string; date: string };

export type MessageDraft = { body: string };

const SCHEDULES: { re: RegExp; title: string }[] = [
  { re: /갱신\s*통보(?:\s*기한)?|통보\s*기한|갱신\s*거절(?:\s*통보)?|거절\s*통보/, title: "갱신 통보 기한" },
  { re: /보험\s*갱신|갱신일/, title: "보험 갱신" },
  { re: /약정\s*(?:종료|만료)/, title: "약정 종료" },
  { re: /만기일|계약\s*만기|만기/, title: "계약 만기" },
  { re: /종료일|계약\s*종료/, title: "계약 종료" },
  { re: /납부\s*마감|납부기한|납부\s*기한|납기|결제일|이체일|고지|납부/, title: "납부 마감" },
  { re: /마감일|(?:까지\s*)?마감|기한/, title: "일정 마감" },
];

type Hit = { start: number; end: number; year: number; month: number; day: number };

function seoulParts(now: Date) {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .split("-")
    .map(Number);
  return { year, month, day };
}

function realDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function collectDates(text: string): Hit[] {
  const found: Hit[] = [];
  const patterns = [
    /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
    /(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})(?!\d)/g,
    /(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const parts = match.slice(1).map(Number);
      const year = parts.length === 3 ? parts[0] : 0;
      const month = parts.length === 3 ? parts[1] : parts[0];
      const day = parts.length === 3 ? parts[2] : parts[1];
      const start = match.index ?? 0;
      found.push({ start, end: start + match[0].length, year, month, day });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Hit[] = [];
  for (const hit of found) {
    if (kept.some((item) => hit.start >= item.start && hit.end <= item.end)) continue;
    kept.push(hit);
  }
  return kept;
}

function scheduleTitle(text: string, start: number, end: number): string {
  const from = Math.max(0, start - 24);
  const to = Math.min(text.length, end + 16);
  const slice = text.slice(from, to);
  const dateCenter = start - from + (end - start) / 2;
  const hits: { title: string; at: number; len: number; dist: number; rank: number }[] = [];
  SCHEDULES.forEach((rule, rank) => {
    const re = new RegExp(rule.re.source, "g");
    for (const match of slice.matchAll(re)) {
      const at = match.index ?? 0;
      const len = match[0].length;
      hits.push({ title: rule.title, at, len, dist: Math.abs(at + len / 2 - dateCenter), rank });
    }
  });
  const kept: typeof hits = [];
  for (const hit of [...hits].sort((a, b) => b.len - a.len || a.rank - b.rank)) {
    if (kept.some((item) => hit.at < item.at + item.len && item.at < hit.at + hit.len)) continue;
    kept.push(hit);
  }
  kept.sort((a, b) => a.dist - b.dist);
  return kept[0]?.title ?? "";
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function calendarEventsFromText(text: string, now: Date): CalendarEvent[] {
  const today = seoulParts(now);
  const todayStamp = Date.UTC(today.year, today.month - 1, today.day);
  const events: CalendarEvent[] = [];
  const seen = new Set<string>();
  for (const hit of collectDates(text)) {
    const title = scheduleTitle(text, hit.start, hit.end) || (/^\s*까지/.test(text.slice(hit.end, hit.end + 8)) ? "일정 마감" : "");
    if (!title) continue;
    let year = hit.year;
    if (!year) {
      year = today.year;
      const candidate = Date.UTC(year, hit.month - 1, hit.day);
      if ((todayStamp - candidate) / 86400000 > 45) year += 1;
    }
    if (!realDate(year, hit.month, hit.day)) continue;
    const stamp = Date.UTC(year, hit.month - 1, hit.day);
    const days = (stamp - todayStamp) / 86400000;
    if (days < -400 || days > 365 * 5) continue;
    const date = `${year}-${pad(hit.month)}-${pad(hit.day)}`;
    const key = `${date}:${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({ title, date });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  return events.slice(0, 4);
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function stampUtc(now: Date): string {
  const y = now.getUTCFullYear();
  const m = pad(now.getUTCMonth() + 1);
  const d = pad(now.getUTCDate());
  const hh = pad(now.getUTCHours());
  const mm = pad(now.getUTCMinutes());
  const ss = pad(now.getUTCSeconds());
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

export function icsDocument(events: CalendarEvent[], now: Date): string {
  const stamp = stampUtc(now);
  const body = events.map((event, index) => {
    const compact = event.date.replace(/-/g, "");
    const summary = `[OBRA] ${event.title}`;
    const [year, month, day] = event.date.split("-");
    const description = `${Number(year)}년 ${Number(month)}월 ${Number(day)}일 ${event.title}`;
    return [
      "BEGIN:VEVENT",
      `UID:obra-${compact}-${index}@obra.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Seoul:${compact}T090000`,
      `DTEND;TZID=Asia/Seoul:${compact}T100000`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(description)}`,
      "BEGIN:VALARM",
      "TRIGGER:-P1D",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(summary)}`,
      "END:VALARM",
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(summary)}`,
      "END:VALARM",
      "END:VEVENT",
    ].join("\r\n");
  });
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OBRA//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-TIMEZONE:Asia/Seoul",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Seoul",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0900",
    "TZOFFSETTO:+0900",
    "TZNAME:KST",
    "END:STANDARD",
    "END:VTIMEZONE",
    ...body,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function downloadIcs(events: CalendarEvent[]): void {
  if (!events.length || typeof document === "undefined") return;
  const blob = new Blob([icsDocument(events, new Date())], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "OBRA-일정.ics";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function pickEvent(events: CalendarEvent[], prefer: RegExp): CalendarEvent | undefined {
  return events.find((event) => prefer.test(event.title)) ?? events[0];
}

function koreanDate(event: CalendarEvent): string {
  const [year, month, day] = event.date.split("-");
  return `${Number(year)}년 ${Number(month)}월 ${Number(day)}일 ${event.title}`;
}

function moneyLine(text: string): string {
  const amount = text.match(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/)?.[1];
  return amount ? `본문에 보이는 금액은 ${amount}원입니다. ` : "";
}

export function messageDraftFromText(text: string, now: Date, contractDocument = false): MessageDraft | null {
  const source = text.replace(/본 분석 결과는 AI 참고용[\s\S]*/g, "").replace(/본 안내는 정보 제공[\s\S]{0,120}/g, "").trim();
  const intent = /해지|취소|갱신\s*거절|재계약\s*거절|갱신하지|연장하지|거절\s*통보|이의\s*제기|이의제기|환불|청구/.test(source);
  const asks = /문자|카톡|메시지|작성|보내|초안|통보|요청/.test(source);
  const quote = /견적|비교|조건/.test(source);
  if (!contractDocument && quote && !(intent && asks)) return null;
  if (!contractDocument && source.length > 400 && !asks) return null;
  if (!contractDocument && !intent) return null;
  const lease = /임대|전세|월세|집주인|임대인/.test(source);
  const refuse = /갱신\s*거절|재계약\s*거절|갱신하지|연장하지|거절\s*통보/.test(source);
  const renew = lease && /갱신|재계약/.test(source) && asks;
  const dispute = /부당\s*요금|과다\s*청구|요금\s*이의|부당\s*청구|이의\s*제기|환불/.test(source);
  const claim = /보험\s*청구|보험금\s*청구|보험금\s*문의|청구\s*문의|청구/.test(source);
  const term = /약정\s*만료|약정\s*종료|만료\s*상담/.test(source) && asks;
  const bareCancel = /^(해지|취소)\s*[?.!]*$/.test(source);
  const cancel = bareCancel || /계약\s*해지|약정\s*해지|해지\s*요청|해지\s*문의|해지\s*통보|해지\s*접수|중도\s*해지|해지하고|해지하려고|해지\s*절차|취소/.test(source);
  const events = calendarEventsFromText(source, now);
  const when = pickEvent(events, lease && (refuse || renew) ? /만기|종료|갱신/ : dispute ? /납부|마감/ : claim ? /보험|갱신/ : term ? /약정|종료|만료/ : /만기|종료|약정|납부/);
  const whenLine = when ? `확인된 일정은 ${koreanDate(when)}입니다. ` : "";
  const money = moneyLine(source);
  if (lease && refuse) {
    return {
      body: `안녕하세요. 임대차 계약 갱신을 원하지 않아 미리 알려드립니다.\n\n${whenLine}계약 만료 후 재계약은 진행하지 않겠습니다. 퇴거일과 보증금 반환 일정을 확인해 주세요.\n\n감사합니다.`,
    };
  }
  if (renew && !refuse) {
    return {
      body: `안녕하세요. 임대차 계약 갱신 의사를 알려드립니다.\n\n${whenLine}같은 조건으로 갱신이 가능한지, 바뀌는 금액과 기간이 있으면 알려주세요.\n\n감사합니다.`,
    };
  }
  if (dispute) {
    return {
      body: `안녕하세요. 청구된 요금에 확인이 필요해 연락드립니다.\n\n${whenLine}${money}청구 내역과 산정 근거를 알려주시고, 잘못 청구된 금액이 있으면 정정 또는 환불을 요청합니다.\n\n감사합니다.`,
    };
  }
  if (claim) {
    return {
      body: `안녕하세요. 보험금 청구 절차를 문의드립니다.\n\n${whenLine}필요한 서류와 접수 방법, 예상 처리 기간을 안내해 주세요.\n\n감사합니다.`,
    };
  }
  if (term) {
    return {
      body: `안녕하세요. 약정 만료를 앞두고 상담을 요청드립니다.\n\n${whenLine}만료 후 자동 연장 여부와 해지·재약정 조건, 위약금이 없는지도 확인해 주세요.\n\n감사합니다.`,
    };
  }
  if (cancel && (asks || bareCancel)) {
    return {
      body: `안녕하세요. 계약 해지를 요청드리려고 연락드립니다.\n\n${whenLine}${money}해지 가능일과 위약금·환급금이 있는지 확인해 주세요. 필요한 서류가 있으면 안내 부탁드립니다.\n\n감사합니다.`,
    };
  }
  if (contractDocument) {
    return {
      body: `안녕하세요. 서류에 적힌 일정과 금액을 확인해 주세요.\n\n${whenLine}${money}다르게 적힌 부분이 있으면 알려주세요.\n\n감사합니다.`,
    };
  }
  return null;
}

export function formatEventCaption(event: CalendarEvent): string {
  const [year, month, day] = event.date.split("-");
  return `${event.title} ${year}. ${Number(month)}. ${Number(day)}.`;
}
