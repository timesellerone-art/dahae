import { NextResponse } from "next/server";
import { coupangPartnersUrl, coupangProductAffiliateUrl, firstCoupangProductUrl } from "@/lib/coupang";

const SEARCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ko-KR,ko;q=0.9",
  Referer: "https://www.coupang.com/",
};

async function productUrlFor(keyword: string): Promise<string | null> {
  const searchUrl = `https://www.coupang.com/np/search?q=${encodeURIComponent(keyword)}`;
  const response = await fetch(searchUrl, {
    headers: SEARCH_HEADERS,
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  return firstCoupangProductUrl(await response.text());
}

export async function GET(request: Request) {
  const item = new URL(request.url).searchParams.get("item")?.replace(/\s+/g, " ").trim() ?? "";
  const keyword = item.slice(0, 80);
  if (!keyword) return NextResponse.json({ error: "상품명이 필요해요." }, { status: 400 });
  const fallback = coupangPartnersUrl(keyword);
  try {
    const product = await productUrlFor(keyword);
    if (!product) return NextResponse.json({ url: fallback });
    return NextResponse.json({ url: coupangProductAffiliateUrl(product) });
  } catch {
    return NextResponse.json({ url: fallback });
  }
}
