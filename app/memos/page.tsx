import type { Metadata } from "next";
import { MemosScreen } from "@/components/memos-screen";

export const metadata: Metadata = { title: "메모" };

export default function MemosPage() {
  return <MemosScreen />;
}
