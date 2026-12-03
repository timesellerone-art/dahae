"use client";

import { useEffect } from "react";

export function GiftJump({ url, item }: { url: string; item: string }) {
  useEffect(() => {
    window.location.href = url;
  }, [url]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-[#F7F8F6] px-6 text-center">
      <h1 className="text-[1.8rem] leading-tight font-black break-keep text-[#1F2937]">{item}</h1>
      <p className="text-[1.15rem] leading-snug font-bold break-keep text-[#1F2937]">
        자동으로 열리지 않으면 아래 버튼을 눌러 주세요.
      </p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-16 w-full max-w-sm items-center justify-center rounded-full bg-[#1B4332] px-6 text-center text-[1.35rem] leading-snug font-black break-keep text-white"
      >
        🛒 쿠팡에서 최저가 바로 보기
      </a>
    </main>
  );
}
