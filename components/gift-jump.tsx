"use client";

import { useEffect } from "react";

export function GiftJump({ url }: { url: string }) {
  useEffect(() => {
    window.location.replace(url);
  }, [url]);

  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <p className="font-bold text-[var(--charcoal)]">쿠팡으로 이동하고 있어요.</p>
    </main>
  );
}
