import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppShell } from "@/components/app-shell";
import { GiftJump } from "@/components/gift-jump";
import { coupangUrl } from "@/lib/affiliate";
import { cleanGiftItem, giftMetadata, isPreviewCrawler } from "@/lib/gift-route";

export const instant = false;

function first(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}): Promise<Metadata> {
  const item = cleanGiftItem(first((await searchParams).item));
  return giftMetadata(item);
}

export default async function GiftPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}) {
  const query = await searchParams;
  const item = cleanGiftItem(first(query.item));
  const type = first(query.type).slice(0, 40);
  if (item && type !== "voucher") {
    const userAgent = (await headers()).get("user-agent") ?? "";
    if (!isPreviewCrawler(userAgent)) {
      return <GiftJump url={coupangUrl(item)} inKakao={/KAKAOTALK/i.test(userAgent)} />;
    }
    return (
      <main className="px-4 py-8">
        <h1 className="text-[1.8rem] font-black">{item} 사주세요!</h1>
      </main>
    );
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
