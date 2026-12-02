"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { getDeviceId } from "@/lib/device";
import { setActivePlan } from "@/lib/local-store";

const confirmations = new Map<string, Promise<{ ok: boolean; message: string; connectCode: string | null }>>();

function confirmGift(paymentKey: string, orderId: string, amount: string, recipientId: string) {
  const existing = confirmations.get(paymentKey);
  if (existing) return existing;
  const pending = (async () => {
    const response = await fetch("/api/toss/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentKey,
        orderId,
        amount: Number(amount),
        recipientId,
        payerDeviceId: getDeviceId(),
        deviceId: recipientId,
      }),
    });
    const data = (await response.json()) as {
      error?: string;
      currentPeriodEnd?: string;
      plan?: string;
      connectCode?: string | null;
    };
    if (!response.ok || !data.currentPeriodEnd) {
      return { ok: false, message: data.error || "결제 확인에 실패했어요.", connectCode: null };
    }
    if (data.plan === "together") setActivePlan("together", data.currentPeriodEnd);
    const message =
      data.plan === "together"
        ? "투게더 이용권을 선물했어요. 아래 버튼으로 두 계정을 바로 연결해요."
        : "플러스 이용권을 선물했어요. 아래 버튼으로 두 계정을 바로 연결해요.";
    return { ok: true, message, connectCode: data.connectCode ?? null };
  })();
  confirmations.set(paymentKey, pending);
  return pending;
}

export function GiftDone() {
  const params = useSearchParams();
  const paymentKey = params.get("paymentKey");
  const orderId = params.get("orderId");
  const amount = params.get("amount");
  const recipientId = params.get("recipient");
  const [message, setMessage] = useState("결제를 확인하고 있어요");
  const [connectCode, setConnectCode] = useState<string | null>(null);

  useEffect(() => {
    if (!paymentKey || !orderId || !amount || !recipientId) return;
    let active = true;
    void confirmGift(paymentKey, orderId, amount, recipientId).then((result) => {
      if (!active) return;
      setMessage(result.message);
      setConnectCode(result.connectCode);
    });
    return () => {
      active = false;
    };
  }, [paymentKey, orderId, amount, recipientId]);

  const missing = !paymentKey || !orderId || !amount || !recipientId;

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-6">
        <h1 className="text-[1.5rem] font-black text-[var(--green)]">선물 결제</h1>
        <p className="font-bold">{missing ? "결제 정보가 없어요. 선물 링크에서 다시 시도해 주세요." : message}</p>
        {connectCode ? (
          <Link
            href={`/connect/${connectCode}`}
            className="inline-flex min-h-14 items-center justify-center rounded-2xl bg-[var(--green)] px-4 text-center font-black text-white"
          >
            두 계정 바로 연결하기
          </Link>
        ) : null}
        <Link href="/" className="inline-flex min-h-12 items-center font-black text-[var(--green)]">
          처음으로
        </Link>
      </main>
    </AppShell>
  );
}
