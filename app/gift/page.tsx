import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { GiftJump } from "@/components/gift-jump";
import { coupangPartnersUrl as coupangUrl } from "@/lib/coupang";
import { cleanGiftItem, coupangOpenHref, isPreviewCrawler } from "@/lib/gift-route";

export const instant = false;

function first(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; pid?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}): Promise<Metadata> {
  const query = await searchParams;
  const item = cleanGiftItem(first(query.item)) || "선물";
  const pid = first(query.pid).toLowerCase();
  const title = `${item} 사주세요!`;
  const description = "눌러서 쿠팡 최저가로 바로 확인하고 선물해 주세요.";
  const image = /^[a-f0-9]{32}$/.test(pid)
    ? `https://dahae-omega.vercel.app/api/gift-photo?id=${pid}`
    : `https://dahae-omega.vercel.app/api/gift-image?item=${encodeURIComponent(item)}`;
  return {
    title,
    description,
    openGraph: { title, description, images: [image] },
  };
}

export default async function GiftPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; pid?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}) {
  const query = await searchParams;
  const item = cleanGiftItem(first(query.item));
  const type = first(query.type).slice(0, 40);
  if (item && type !== "voucher") {
    const userAgent = (await headers()).get("user-agent") ?? "";
    const target = coupangUrl(item);
    if (isPreviewCrawler(userAgent)) return null;
    const href = coupangOpenHref(target, userAgent);
    if (href.startsWith("http://") || href.startsWith("https://")) redirect(href);
    return <GiftJump href={href} fallback={target} />;
  }

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8">
        <h1 className="text-[1.8rem] leading-tight font-black tracking-[-0.03em] text-[var(--charcoal)]">선물</h1>
        <p className="text-[1.35rem] leading-snug font-bold">상품 이름을 보내 주세요.</p>
      </main>
    </AppShell>
  );
}
