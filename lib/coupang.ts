export function coupangPartnersUrl(keyword: string): string {
  const tag = process.env.COUPANG_PARTNER_TAG || process.env.NEXT_PUBLIC_COUPANG_PARTNER_TAG || "";
  const pageKey = keyword.trim().slice(0, 80) || "추천 상품";
  const params = new URLSearchParams({ subid: "dahaeapp", pageKey });
  if (tag) params.set("lptag", tag);
  return `https://link.coupang.com/re/AFFSRP?${params.toString()}`;
}
