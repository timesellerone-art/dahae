"use client";

import { useEffect, useState } from "react";

export function ProblemPhoto({ photo }: { photo: { base64: string; mimeType: string } }) {
  const [open, setOpen] = useState(false);
  const src = `data:${photo.mimeType || "image/jpeg"};base64,${photo.base64}`;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 w-full overflow-hidden rounded-2xl border border-white/15 bg-black/40"
        aria-label="내가 찍은 문제 크게 보기"
      >
        <img src={src} alt="내가 찍은 문제" className="max-h-52 w-full object-contain" />
      </button>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/88 p-4"
          onClick={() => setOpen(false)}
          aria-label="사진 닫기"
        >
          <img src={src} alt="내가 찍은 문제 크게 보기" className="max-h-[92vh] max-w-full object-contain" />
        </button>
      ) : null}
    </>
  );
}
