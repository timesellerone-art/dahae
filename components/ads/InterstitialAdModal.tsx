"use client";

import { useEffect, useState } from "react";
import { AdSlot } from "@/components/ads/AdSlot";

export function InterstitialAdModal({ onClose, onUpgrade }: { onClose: () => void; onUpgrade: () => void }) {
  const [left, setLeft] = useState(5);

  useEffect(() => {
    const tick = window.setInterval(() => {
      setLeft((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  const ready = left === 0;

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#F7F8F6]" role="dialog" aria-modal="true" aria-labelledby="interstitial-title">
      <div className="flex items-center justify-end px-5 pt-[max(0.85rem,env(safe-area-inset-top))]">
        {ready ? (
          <button type="button" onClick={onClose} className="text-[1.05rem] font-black text-[#1F2937]">
            ✕ 닫기
          </button>
        ) : (
          <p id="interstitial-title" className="text-[1.05rem] font-black text-[#1F2937]" aria-live="polite">
            {left}초 후 닫기
          </p>
        )}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-5">
        <AdSlot />
      </div>
      <button
        type="button"
        onClick={onUpgrade}
        className="mx-5 mb-[max(1rem,env(safe-area-inset-bottom))] flex min-h-14 items-center justify-center rounded-full bg-[#1B4332] px-4 text-center text-[0.98rem] font-black text-white"
      >
        광고 없이 바로 답 보기 (월 5,900원~)
      </button>
    </div>
  );
}
