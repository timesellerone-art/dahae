import type { Metadata } from "next";
import { connection } from "next/server";
import { GiftPass } from "@/components/gift-pass";
import { isGiftRequestId } from "@/lib/gift-labels";
import { readGiftRequest } from "@/lib/gift-requests";

export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ item: string }> }): Promise<Metadata> {
  const item = (await params).item;
  if (isGiftRequestId(item)) return { title: "OBRA 이용권" };
  return { title: "OBRA" };
}

export default async function GiftItemPage({ params }: { params: Promise<{ item: string }> }) {
  const raw = (await params).item;
  if (!isGiftRequestId(raw)) {
    return (
      <main className="min-h-[100lvh] bg-[#020504] px-5 py-10 text-[#F3F4F6]">
        <h1 className="text-[22px] font-semibold">없는 요청이에요.</h1>
      </main>
    );
  }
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
