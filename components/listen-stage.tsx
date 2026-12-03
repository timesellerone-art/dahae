"use client";

import { Mic } from "lucide-react";

const BARS = [0, 1, 2, 3, 4];
const KAKAO_HINT =
  "매번 허용을 누르기 번거로우시면 우측 상단 ⋮ 메뉴에서 '다른 브라우저로 열기' 또는 홈 화면에 추가해 주세요";

function inKakaoTalk(): boolean {
  return typeof navigator !== "undefined" && /KAKAOTALK/i.test(navigator.userAgent);
}

export function ListenStage({
  text,
  placeholder,
  onStop,
}: {
  text: string;
  placeholder: string;
  onStop: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 pt-1 pb-8 text-center">
      {inKakaoTalk() ? (
        <p className="w-full rounded-2xl bg-white px-3 py-2 text-center text-[12px] leading-snug font-bold break-keep text-[#1F2937]">
          {KAKAO_HINT}
        </p>
      ) : null}
      <div className="relative grid h-32 w-32 place-items-center">
        <span className="pulse-ring absolute inset-0 rounded-full bg-[#1B4332]/25" />
        <span className="pulse-ring absolute inset-3 rounded-full bg-[#1B4332]/20 [animation-delay:0.45s]" />
        <span className="relative grid h-20 w-20 place-items-center rounded-full bg-[#1B4332] text-white shadow-[0_18px_32px_-16px_rgba(27,67,50,0.8),inset_0_1px_0_rgba(255,255,255,0.28)]">
          <Mic size={30} strokeWidth={2.2} aria-hidden />
        </span>
      </div>
      <div className="flex h-12 items-end gap-1.5" aria-hidden>
        {BARS.map((bar) => (
          <span
            key={bar}
            className="eq-bar block h-10 w-1.5 origin-bottom rounded-full bg-[#1B4332]"
            style={{ animationDelay: `${bar * 0.08}s` }}
          />
        ))}
      </div>
      <p className="text-[0.95rem] font-bold text-[#1B4332]">듣고 있어요</p>
      <p className="min-h-[3.6rem] max-w-sm text-[1.35rem] leading-snug font-black tracking-[-0.03em]" aria-live="polite">
        {text ? (
          <>
            {text}
            <span className="listen-caret" />
          </>
        ) : (
          <span className="font-bold text-[#9CA3AF]">{placeholder}</span>
        )}
      </p>
      <button
        type="button"
        onClick={onStop}
        className="min-h-14 rounded-full bg-[#1F2937] px-8 font-black text-white shadow-[0_12px_24px_-12px_rgba(31,41,55,0.7)]"
      >
        그만 듣기
      </button>
    </div>
  );
}
