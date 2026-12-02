"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function InterstitialAdModal({ onClose }: { onClose: () => void }) {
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
      <div className="flex items-center justify-between gap-3 px-5 pt-[max(0.85rem,env(safe-area-inset-top))]">
        <p id="interstitial-title" className="rounded-full bg-[#1F2937] px-3 py-1 text-[0.85rem] font-bold text-white">
          광고
        </p>
        {ready ? null : (
          <p className="text-[1.05rem] font-black text-[#1F2937]" aria-live="polite">
            {left}초 후 닫기
          </p>
        )}
      </div>
      {ready ? (
        <button
          type="button"
          onClick={onClose}
          className="mx-5 mt-3 min-h-16 rounded-full bg-[#1B4332] px-5 text-[1.15rem] font-black text-white shadow-[0_16px_30px_-16px_rgba(27,67,50,0.75)]"
        >
          ✕ 광고 닫고 결과 보기
        </button>
      ) : null}
      <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-5">
        {/* 추후 구글 애드센스/애드몹 전면 광고 코드를 이 슬롯에 삽입 */}
        <div
          className="flex h-full max-h-[28rem] w-full max-w-lg flex-col items-center justify-center gap-3 rounded-[28px] bg-white px-6 text-center"
          style={{ boxShadow: "0 18px 40px -22px rgba(31,41,55,0.45)" }}
        >
          <p className="text-[0.8rem] font-bold tracking-[0.14em] text-[#9CA3AF]">AD</p>
          <p className="text-[1.28rem] leading-snug font-black tracking-[-0.03em] text-[#1F2937]">
            플러스는 광고 없이
            <br />
            0초 즉시 답변
          </p>
          <p className="font-medium text-[#6B7280]">광고를 보면 이어서 결과를 볼 수 있어요.</p>
        </div>
      </div>
      <Link
        href="/pricing"
        className="mx-5 mb-[max(1rem,env(safe-area-inset-bottom))] flex min-h-14 items-center justify-center rounded-full bg-white px-4 text-center text-[0.98rem] font-black text-[#1B4332]"
        style={{ boxShadow: "0 14px 28px -18px rgba(31,41,55,0.4)" }}
      >
        모든 광고 제거 · 0초 즉시 답변
      </Link>
    </div>
  );
}
