"use client";

import Link from "next/link";

export function QuotaModal({
  open,
  canReward,
  onClose,
  onReward,
  onSharePass,
}: {
  open: boolean;
  canReward: boolean;
  onClose: () => void;
  onReward: () => void;
  onSharePass: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="quota-title">
      <div className="flex w-full max-w-lg flex-col gap-3 rounded-3xl bg-white p-5">
        <h2 id="quota-title" className="text-[1.35rem] font-black text-[var(--green)]">
          오늘 무료 3회를 다 썼어요
        </h2>
        <p className="font-medium">플러스나 투게더로 이어 가거나, 가족·친구에게 이용권을 부탁할 수 있어요.</p>
        {canReward ? (
          <button type="button" onClick={onReward} className="min-h-14 rounded-2xl bg-[var(--charcoal)] font-black text-white">
            광고 1편 보고 오늘 추가 쓰기
          </button>
        ) : null}
        <Link href="/pricing" className="inline-flex min-h-14 items-center justify-center rounded-2xl bg-[var(--green)] font-black text-white">
          요금제 보기
        </Link>
        <button
          type="button"
          onClick={onSharePass}
          className="min-h-14 rounded-2xl border-2 border-[var(--charcoal)] font-black"
        >
          💬 카카오톡으로 조르기 카드 보내기
        </button>
        <button type="button" onClick={onClose} className="min-h-12 font-bold text-[var(--green)]">
          닫기
        </button>
      </div>
    </div>
  );
}

