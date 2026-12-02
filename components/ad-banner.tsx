"use client";

import Link from "next/link";

export function AdBanner() {
  return (
    <aside
      className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-2.5"
      style={{ boxShadow: "0 14px 32px -18px rgba(31,41,55,0.28), 0 2px 8px rgba(31,41,55,0.04)" }}
    >
      <span className="shrink-0 rounded-full bg-[#1F2937] px-2 py-0.5 text-[0.72rem] font-bold text-white">광고</span>
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="ad-marquee flex w-max">
          <span className="pr-10 text-[0.78rem] font-semibold whitespace-nowrap">
            매일 첫 3회 무광고 바로 답변 · 이후 광고 보고 무제한 이용
          </span>
          <span className="pr-10 text-[0.78rem] font-semibold whitespace-nowrap" aria-hidden>
            매일 첫 3회 무광고 바로 답변 · 이후 광고 보고 무제한 이용
          </span>
        </div>
      </div>
      <Link href="/pricing" className="shrink-0 text-[0.86rem] font-bold whitespace-nowrap text-[#1B4332]">
        플러스
      </Link>
    </aside>
  );
}
