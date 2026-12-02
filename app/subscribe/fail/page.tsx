import type { Metadata } from "next";
import { Suspense } from "react";
import { PayFail } from "@/components/pay-result";

export const metadata: Metadata = { title: "결제" };

export default function SubscribeFailPage() {
  return (
    <Suspense fallback={<p className="p-6 font-bold">결제 결과를 확인하고 있어요</p>}>
      <PayFail />
    </Suspense>
  );
}
