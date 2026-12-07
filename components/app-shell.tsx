"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { BusinessFooter } from "@/components/business-footer";
import { emptyRemainSnapshot, remainSnapshot, subscribeRemain } from "@/lib/remain";

export function AppShell({
  children,
  accessory,
}: {
  children: React.ReactNode;
  accessory?: React.ReactNode;
}) {
  const remain = useSyncExternalStore(subscribeRemain, remainSnapshot, emptyRemainSnapshot);

  return (
    <div className="overflow-hidden bg-[#E6E8E3]" style={{ height: "var(--dahae-h, 100lvh)", maxHeight: "var(--dahae-h, 100lvh)" }}>
      <div className="mx-auto flex h-full max-h-full min-h-0 w-full max-w-lg flex-col overflow-hidden bg-[#F7F8F6] pb-[calc(62px+env(safe-area-inset-bottom))] text-[#1F2937]">
        <header className="sticky top-0 z-30 bg-[#F7F8F6]/92 px-5 pt-[max(0.7rem,env(safe-area-inset-top))] pb-2 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="flex shrink-0 items-center gap-2">
              <span className="grid h-[32px] w-[32px] shrink-0 place-items-center rounded-[12px] bg-[#1B4332] text-white shadow-[0_10px_18px_-10px_rgba(27,67,50,0.9)]">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden>
                  <path
                    d="M12 2.5c2.8 3.6 3.6 6.8 3.6 10.1 0 3.8-1.7 6.7-3.6 8.9-1.9-2.2-3.6-5.1-3.6-8.9 0-3.3.8-6.5 3.6-10.1z"
                    fill="currentColor"
                  />
                </svg>
              </span>
              <span className="text-[20px] font-black tracking-[-0.04em] whitespace-nowrap text-[#1B4332]">OBRA</span>
            </Link>
            <span
              className="inline-flex min-h-[36px] items-center rounded-full bg-white px-2.5 text-[13px] font-bold tracking-tight whitespace-nowrap text-[#1B4332]"
              style={{ boxShadow: "0 10px 22px -14px rgba(31,41,55,0.45), 0 1px 4px rgba(31,41,55,0.05)" }}
            >
              {remain}
            </span>
          </div>
          {accessory ? <div className="pt-2">{accessory}</div> : null}
        </header>
        <div className="flex h-0 min-h-0 flex-1 basis-0 flex-col">{children}</div>
        <BusinessFooter />
      </div>
    </div>
  );
}
