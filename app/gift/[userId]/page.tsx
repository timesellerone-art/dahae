import type { Metadata } from "next";
import { Suspense } from "react";
import { GiftScreen } from "@/components/gift-screen";

export const metadata: Metadata = { title: "이용권 선물" };

export default function GiftPage() {
  return (
    <Suspense fallback={<p className="p-6 font-bold">선물 링크를 준비하고 있어요</p>}>
      <GiftScreen />
    </Suspense>
  );
}
