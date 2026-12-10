import type { Metadata } from "next";
import { connection } from "next/server";
import { GiftPass } from "@/components/gift-pass";
import { cleanGiftItem, giftMetadata } from "@/lib/gift-route";
import { isGiftRequestId } from "@/lib/gift-labels";
import { readGiftRequest } from "@/lib/gift-requests";

export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ item: string }> }): Promise<Metadata> {
  const item = (await params).item;
  if (isGiftRequestId(item)) return { title: "OBRA 이용권" };
  return giftMetadata(cleanGiftItem(item));
}

export default async function GiftItemPage({ params }: { params: Promise<{ item: string }> }) {
  const raw = (await params).item;
  if (isGiftRequestId(raw)) {
    await connection();
    const request = await readGiftRequest(raw);
    if (!request || request.status !== "pending") {
      return (
        <main className="min-h-[100lvh] bg-[#020504] px-5 py-10 text-[#F3F4F6]">
          <h1 className="text-[22px] font-semibold">이미 선물되었거나 없는 요청이에요.</h1>
        </main>
      );
    }
    return <GiftPass id={request.id} requestedPlan={request.requested_plan} />;
  }
  const item = cleanGiftItem(raw);
  if (!item) {
    return (
      <main className="px-4 py-8">
        <h1 className="text-[1.8rem] font-black">상품 이름을 보내 주세요.</h1>
      </main>
    );
  }

  return (
    <main className="px-4 py-8">
      <h1 className="text-[1.8rem] font-black">{item} 사주세요</h1>
      <p className="mt-3 text-[1.1rem] font-bold">선물 요청을 확인했어요.</p>
    </main>
  );
}
