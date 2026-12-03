const JUNK = new Set([
  "null",
  "undefined",
  "none",
  "n/a",
  "na",
  "없음",
  "미제공",
  "정보없음",
  "정보 없음",
  "-",
  "--",
  "비급여 항목",
  "생필품",
  "농산물",
  "충전소",
  "주차장",
  "관광지",
  "약",
  "조회",
  "지원 서비스",
  "일반약",
  "도착정보",
  "버스",
  "아파트",
  "실손보험",
  "자동차보험",
  "무인민원발급기",
]);

export function cleanFactValue(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || JUNK.has(text.toLowerCase())) return "";
  if (/^(0+|-+|\.+|x+|없음)$/i.test(text)) return "";
  return text.slice(0, 180);
}

export function projectFacts(
  items: Record<string, unknown>[],
  columns: { key: string; from: string[] }[],
  limit = 5,
): Record<string, string>[] {
  const seen = new Set<string>();
  const rows: Record<string, string>[] = [];
  for (const item of items) {
    const row: Record<string, string> = {};
    for (const column of columns) {
      for (const name of column.from) {
        const value = cleanFactValue(item[name]);
        if (!value) continue;
        row[column.key] = value;
        break;
      }
    }
    const identity = row.name || row.title || row.route || "";
    if (!identity) continue;
    const signature = JSON.stringify(row);
    if (seen.has(signature)) continue;
    seen.add(signature);
    rows.push(row);
    if (rows.length >= limit) break;
  }
  return rows;
}
