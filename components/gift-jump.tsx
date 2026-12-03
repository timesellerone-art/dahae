"use client";

import { useEffect } from "react";

export function GiftJump({ url }: { url: string }) {
  useEffect(() => {
    window.location.replace(url);
  }, [url]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F7F8F6] px-6">
      <a
        href={url}
        className="flex min-h-16 w-full max-w-sm items-center justify-center rounded-full bg-[#1B4332] px-6 text-center text-[1.35rem] font-black text-white"
      >
        쿠팡에서 바로 사주기
      </a>
    </main>
  );
}
