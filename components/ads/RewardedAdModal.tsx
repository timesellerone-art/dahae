"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getDeviceId } from "@/lib/device";

export function RewardedAdModal({
  onClose,
  onGranted,
}: {
  onClose: () => void;
  onGranted: (message: string) => void;
}) {
  const [left, setLeft] = useState(5);
  const [note, setNote] = useState("");
  const onCloseRef = useRef(onClose);
  const onGrantedRef = useRef(onGranted);
  const once = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
    onGrantedRef.current = onGranted;
  }, [onClose, onGranted]);

  useEffect(() => {
    const tick = window.setInterval(() => {
      setLeft((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (left > 0 || once.current) return;
    once.current = true;
    void (async () => {
      const response = await fetch("/api/reward", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: getDeviceId() }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setNote(data.error || "지금은 충전하지 못했어요.");
        return;
      }
      onGrantedRef.current("오늘 3회가 더 생겼어요.");
      onCloseRef.current();
    })();
  }, [left]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#F7F8F6]" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      <div className="flex items-center justify-between gap-3 px-5 pt-[max(0.85rem,env(safe-area-inset-top))]">
        <p id="reward-title" className="rounded-full bg-[#1F2937] px-3 py-1 text-[0.85rem] font-bold text-white">
          광고
        </p>
        <p className="text-[1.02rem] font-black text-[#1F2937]" aria-live="polite">
          {left > 0 ? `${left}초 후 3회 충전` : note ? "충전이 멈췄어요" : "충전하고 있어요"}
        </p>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-5">
        {/* 추후 구글 애드센스/애드몹 전면 광고 코드를 이 슬롯에 삽입 */}
        <div
          className="flex h-full max-h-[28rem] w-full max-w-lg flex-col items-center justify-center gap-3 rounded-[28px] bg-white px-6 text-center"
          style={{ boxShadow: "0 18px 40px -22px rgba(31,41,55,0.45)" }}
        >
          <p className="text-[0.8rem] font-bold tracking-[0.14em] text-[#9CA3AF]">AD</p>
          <p className="text-[1.35rem] font-black tracking-[-0.03em] text-[#1B4332]">광고를 보면 오늘 3회가 더 생겨요</p>
          <p className="font-medium text-[#6B7280]">{note || "화면을 닫지 않으면 횟수가 충전돼요."}</p>
        </div>
      </div>
      {note ? (
        <button
          type="button"
          onClick={onClose}
          className="mx-5 mb-3 min-h-16 rounded-full bg-[#1B4332] text-[1.15rem] font-black text-white"
        >
          ✕ 닫기
        </button>
      ) : null}
      <Link
        href="/pricing"
        className="mx-5 mb-[max(1rem,env(safe-area-inset-bottom))] flex min-h-14 items-center justify-center rounded-full bg-white px-4 text-center text-[0.98rem] font-black text-[#1B4332]"
        style={{ boxShadow: "0 14px 28px -18px rgba(31,41,55,0.4)" }}
      >
        광고 없이 바로 보기 · 플러스 구독
      </Link>
    </div>
  );
}
