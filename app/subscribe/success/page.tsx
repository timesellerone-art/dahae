import type { Metadata } from "next";
import { Suspense } from "react";
import { PaySuccess } from "@/components/pay-result";

export const metadata: Metadata = { title: "결제" };

export default function SubscribeSuccessPage() {
  return (
    <Suspense fallback={<p className="p-6 font-bold">결제 확인 중이에요</p>}>
      <PaySuccess />
    </Suspense>
  );
}
