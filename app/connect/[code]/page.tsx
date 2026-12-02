import type { Metadata } from "next";
import { Suspense } from "react";
import { ConnectScreen } from "@/components/connect-screen";

export const metadata: Metadata = { title: "계정 연결" };

export default function ConnectPage() {
  return (
    <Suspense fallback={<p className="p-6 font-bold">계정을 연결하고 있어요</p>}>
      <ConnectScreen />
    </Suspense>
  );
}
