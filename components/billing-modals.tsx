"use client";

export function QuotaModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="quota-title">
      <div className="flex w-full max-w-lg flex-col gap-3 rounded-3xl bg-white p-5">
        <h2 id="quota-title" className="text-[1.35rem] font-black text-[var(--green)]">
          잠시 후 다시 보낼 수 있어요
        </h2>
        <p className="font-medium">질문과 서류 분석은 결제 없이 계속 이용할 수 있어요.</p>
        <button type="button" onClick={onClose} className="min-h-12 font-bold text-[var(--green)]">
          닫기
        </button>
      </div>
    </div>
  );
}

