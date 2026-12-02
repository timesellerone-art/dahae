import type { Metadata } from "next";
import { FamilyScreen } from "@/components/family-screen";

export const metadata: Metadata = { title: "함께 쓰기" };

export default function FamilyPage() {
  return <FamilyScreen />;
}
