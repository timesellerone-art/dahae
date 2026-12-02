export function seoulDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
}

export function seoulMonth(now = new Date()): string {
  return seoulDay(now).slice(0, 7);
}
