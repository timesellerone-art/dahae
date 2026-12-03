import type { Metadata } from "next";
import { headers } from "next/headers";
import { GiftJump } from "@/components/gift-jump";
import { coupangUrl } from "@/lib/affiliate";
import { cleanGiftItem, giftMetadata, isPreviewCrawler } from "@/lib/gift-route";

export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ item: string }> }): Promise<Metadata> {
  return giftMetadata(cleanGiftItem((await params).item));
}

export default async function GiftItemPage({ params }: { params: Promise<{ item: string }> }) {
  const item = cleanGiftItem((await params).item);
  if (!item) {
    return (
      <main className="px-4 py-8">
        <h1 className="text-[1.8rem] font-black">상품 이름을 보내 주세요.</h1>
      </main>
    );
  }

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
