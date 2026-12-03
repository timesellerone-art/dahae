"use client";

import { useEffect } from "react";

export function GiftJump({ coupangUrl, item }: { coupangUrl: string; item: string }) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.location.href = coupangUrl;
    }, 700);
    return () => window.clearTimeout(timer);
  }, [coupangUrl]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-[#F7F8F6] px-6 text-center">
      <h1 className="text-[1.8rem] leading-tight font-black break-keep text-[#1F2937]">{item}</h1>
      <a
        href={coupangUrl}
        className="flex min-h-16 w-full max-w-sm items-center justify-center rounded-full bg-[#1B4332] px-6 text-center text-[1.35rem] leading-snug font-black break-keep text-white"
      >
        쿠팡에서 바로 상품 보기
      </a>
      <p className="text-[1rem] leading-snug font-bold break-keep text-[#1F2937]">잠시 후 같은 주소로 자동 이동합니다.</p>
    </main>
  );
}
