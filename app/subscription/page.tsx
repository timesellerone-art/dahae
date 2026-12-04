import type { Metadata } from "next";
import { SubscriptionScreen } from "@/components/subscription-screen";

export const metadata: Metadata = { title: "내 구독 관리" };

export default function SubscriptionPage() {
  return <SubscriptionScreen />;
}
