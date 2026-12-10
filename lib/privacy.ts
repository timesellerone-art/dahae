export function maskPersonalIds(text: string): string {
  return text
    .replace(/(\d{6})\s*-\s*([1-4]\d{6})/g, "$1-******")
    .replace(/(\d{6})([1-4]\d{6})(?!\d)/g, "$1-******")
    .replace(/\d{2,6}-\d{2,6}-\d{4,8}/g, (value) => (/^01[016789]-/.test(value) || /^\d{3}-\d{2}-\d{5}$/.test(value) ? value : "******"));
}

export function countRiskPoints(text: string): number {
  const hits = text.match(/독소|위약|면책|감액|누락|비례|포괄임금|경업|체납|마감|절감|환급|과태료|지급명령/g);
  if (!hits) return 0;
  return Math.min(12, hits.length);
}
