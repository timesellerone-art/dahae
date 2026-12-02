import type { Metadata } from "next";
import { Suspense } from "react";
import { GiftDone } from "@/components/gift-done";

export const metadata: Metadata = { title: "선물 결제" };

export default function GiftDonePage() {
  return (
    <Suspense fallback={<p className="p-6 font-bold">선물 결제를 확인하고 있어요</p>}>
      <GiftDone />
    </Suspense>
  );
}
