"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { readPending, sendPhoneCode, startNaver, startOAuth, verifyPhoneCode } from "@/lib/account";
import { isValidPhone, toE164Kr } from "@/lib/phone";

export function AccountGate({ onClose, notice = "" }: { onClose: () => void; notice?: string }) {
  const pending = readPending();
  const returnTo = pending?.returnTo || "/";
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(notice);

  async function run(label: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "로그인을 시작하지 못했습니다.");
      setBusy("");
    }
  }

  return (
    <div className="fixed inset-0 z-[140] flex items-end bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-gate-title"
        className="w-full rounded-t-3xl bg-[#12161F] px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] text-[#F3F4F6]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="account-gate-title" className="text-[16px] font-semibold">결제 전에 한 번만 연결해 주세요</h2>
          <button type="button" aria-label="닫기" onClick={onClose} className="text-[#9CA3AF]">
            <X aria-hidden size={18} />
          </button>
        </div>
        <p className="mt-2 text-[13px] leading-snug text-[#9CA3AF]">무료 질문은 로그인 없이 그대로 쓸 수 있어요.</p>
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={() => void run("google", () => startOAuth("google", returnTo))} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white text-[14px] font-semibold text-zinc-900 disabled:opacity-60">
            {busy === "google" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Google로 계속하기
          </button>
          <button type="button" disabled={Boolean(busy)} onClick={() => void run("kakao", () => startOAuth("kakao", returnTo))} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#FEE500] text-[14px] font-semibold text-zinc-900 disabled:opacity-60">
            {busy === "kakao" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            카카오로 계속하기
          </button>
          <button type="button" disabled={Boolean(busy)} onClick={() => void run("naver", async () => startNaver(returnTo))} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#03C75A] text-[14px] font-semibold text-white disabled:opacity-60">
            {busy === "naver" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            네이버로 계속하기
          </button>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-white/10" />
          <span className="text-[12px] text-[#9CA3AF]">또는 전화번호</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>
        <div className="mt-3 flex gap-2">
          <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="numeric" autoComplete="tel" placeholder="01012345678" className="h-11 min-w-0 flex-1 rounded-xl bg-[#0B0E14] px-3 text-[14px] outline-none ring-1 ring-white/10" />
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void run("sms", async () => {
              if (!isValidPhone(phone)) throw new Error("올바른 휴대전화 번호를 입력해 주세요.");
              await sendPhoneCode(toE164Kr(phone));
              setSent(true);
              setBusy("");
            })}
            className="h-11 shrink-0 rounded-full bg-white px-3 text-[13px] font-semibold text-[#07090E] disabled:opacity-60"
          >
            {busy === "sms" ? <Loader2 className="h-4 w-4 animate-spin" /> : sent ? "재전송" : "인증번호"}
          </button>
        </div>
        <div className="mt-2 flex gap-2">
          <input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="h-11 min-w-0 flex-1 rounded-xl bg-[#0B0E14] px-3 tracking-[0.3em] outline-none ring-1 ring-white/10" />
          <button
            type="button"
            disabled={Boolean(busy) || !sent}
            onClick={() => void run("verify", async () => {
              await verifyPhoneCode(toE164Kr(phone), code);
            })}
            className="h-11 shrink-0 rounded-full bg-[#2DD4BF] px-3 text-[13px] font-semibold text-[#07090E] disabled:opacity-60"
          >
            {busy === "verify" ? <Loader2 className="h-4 w-4 animate-spin" /> : "확인"}
          </button>
        </div>
        {error ? <p className="mt-3 text-[13px] leading-snug text-[#FCA5A5]">{error}</p> : null}
      </div>
    </div>
  );
}
