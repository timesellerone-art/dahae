"use client";

import { useEffect, useState } from "react";

export function GiftJump({ url }: { url: string }) {
  const [showButton, setShowButton] = useState(false);

  useEffect(() => {
    window.location.replace(url);
    const timer = window.setTimeout(() => setShowButton(true), 1000);
    return () => window.clearTimeout(timer);
  }, [url]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F7F8F6] px-6">
      {showButton ? (
        <a
          href={url}
          className="flex min-h-16 w-full max-w-sm items-center justify-center rounded-full bg-[#1B4332] px-6 text-center text-[1.35rem] font-black text-white"
        >
          쿠팡에서 바로 보기
        </a>
      ) : null}
    </main>
  );
}
