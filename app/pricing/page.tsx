import type { Metadata } from "next";
import { PricingScreen } from "@/components/pricing-screen";

export const metadata: Metadata = { title: "요금제" };

export default function PricingPage() {
  return <PricingScreen />;
}
