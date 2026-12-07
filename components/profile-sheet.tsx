"use client";

import { useState } from "react";
import { AGE_GROUPS, GENDERS, type UserProfile } from "@/lib/user-profile";

export function ProfileSheet({
  initial,
  required,
  credits = null,
  onSave,
  onClose,
}: {
  initial: UserProfile | null;
  required: boolean;
  credits?: number | null;
  onSave: (profile: UserProfile) => void;
  onClose?: () => void;
}) {
  const [ageGroup, setAgeGroup] = useState<UserProfile["ageGroup"] | "">(initial?.ageGroup ?? "");
  const [gender, setGender] = useState<UserProfile["gender"] | "">(initial?.gender ?? "");
  const ready = Boolean(ageGroup && gender);

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end bg-black/50"
      onClick={() => {
        if (!required) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-sheet-title"
        className="w-full rounded-t-3xl border border-white/10 bg-[rgba(7,9,14,0.82)] px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))] text-[#F3F4F6] shadow-2xl backdrop-blur-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="profile-sheet-title" className="text-[18px] font-semibold">
          {required ? "맞춤 답변을 위해 한 번만 알려 주세요" : "내 정보(연령·성별)"}
        </h2>
        <p className="mt-1 text-[13px] leading-snug text-[#9CA3AF]">이 기기에 저장되고, 저장한 뒤에는 다시 묻지 않아요.</p>
        <p className="mt-3 text-[14px] font-medium text-[#E5E7EB]">잔여 문제 풀이권: {credits ?? 0}회</p>
        <p className="mt-4 text-[13px] text-[#D1D5DB]">연령대</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {AGE_GROUPS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setAgeGroup(item)}
              className={`rounded-2xl px-2 py-3 text-[14px] font-medium ${
                ageGroup === item ? "bg-[#2DD4BF] text-[#07090E]" : "bg-white/10 text-[#E5E7EB]"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        <p className="mt-4 text-[13px] text-[#D1D5DB]">성별</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {GENDERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setGender(item)}
              className={`rounded-2xl px-2 py-3 text-[14px] font-medium ${
                gender === item ? "bg-[#2DD4BF] text-[#07090E]" : "bg-white/10 text-[#E5E7EB]"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            if (!ageGroup || !gender) return;
            onSave({ ageGroup, gender });
          }}
          className="mt-5 w-full rounded-full bg-[#2DD4BF] py-3 text-[16px] font-semibold text-[#07090E] disabled:opacity-40"
        >
          저장
        </button>
      </div>
    </div>
  );
}
