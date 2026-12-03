import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { GiftJump } from "@/components/gift-jump";
import { GiftScreen } from "@/components/gift-screen";
import { cleanDeviceId } from "@/lib/device";
import { coupangUrl } from "@/lib/affiliate";
import { cleanGiftItem, giftMetadata, isPreviewCrawler } from "@/lib/gift-route";

export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ item: string }> }): Promise<Metadata> {
  const cleanItem = cleanGiftItem((await params).item);
  if (cleanDeviceId(cleanItem)) return { title: "이용권 선물" };
  return giftMetadata(cleanItem);
}

export default async function GiftItemPage({ params }: { params: Promise<{ item: string }> }) {
  const cleanItem = cleanGiftItem((await params).item);
  if (cleanDeviceId(cleanItem)) {
    return (
      <Suspense fallback={<p className="p-6 font-bold">선물 링크를 준비하고 있어요</p>}>
        <GiftScreen />
      </Suspense>
    );
  }

  const userAgent = (await headers()).get("user-agent") ?? "";
  if (!isPreviewCrawler(userAgent)) return <GiftJump url={coupangUrl(cleanItem)} />;

  return (
    <main className="px-4 py-8">
      <h1 className="text-[1.8rem] font-black">{cleanItem} 사주세요!</h1>
    </main>
  );
}
