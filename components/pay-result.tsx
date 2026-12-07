"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PLUS_DAILY_LIMIT, PLUS_MONTHLY_LIMIT, TOGETHER_DAILY_LIMIT, TOGETHER_MONTHLY_LIMIT } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { setActivePlan } from "@/lib/local-store";

const confirmations = new Map<string, Promise<{ ok: boolean; message: string; connectCode: string | null }>>();

function confirmPayment(paymentKey: string, orderId: string, amount: string, giftRequestId: string) {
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
        deviceId: getDeviceId(),
        payerDeviceId: getDeviceId(),
        giftRequestId,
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
    if (typeof data.plan === "string" && data.plan.startsWith("study_")) {
      return {
        ok: true,
        connectCode: null,
        message: giftRequestId
          ? "문제 풀이권을 선물했어요. 구매일로부터 180일 동안 쓸 수 있어요."
          : "문제 풀이권을 넣었어요. 구매일로부터 180일 동안 쓸 수 있어요.",
      };
    }
    const active =
      data.plan === "unlimited" ? "together_unlimited" : data.plan === "plus" || data.plan === "together" || data.plan === "together_unlimited" || data.plan === "oneta_pass" ? data.plan : null;
    if (!giftRequestId && active) setActivePlan(active, data.currentPeriodEnd);
    return {
      ok: true,
      connectCode: data.connectCode ?? null,
      message: giftRequestId
        ? "선물 결제를 완료했어요. 요청하신 분의 이용권이 결제된 등급으로 켜졌어요."
        : active === "oneta_pass"
          ? "정밀 풀이 패스를 켰어요."
          : active === "together_unlimited"
            ? "투게더 무제한을 켰어요. 광고 없이 횟수 제한 없이 쓸 수 있어요."
            : active === "together"
              ? `투게더를 켰어요. 광고 없이 하루 ${TOGETHER_DAILY_LIMIT}회, 한 달 ${TOGETHER_MONTHLY_LIMIT.toLocaleString("ko-KR")}회까지 쓸 수 있어요.`
              : `플러스를 켰어요. 광고 없이 하루 ${PLUS_DAILY_LIMIT}회, 한 달 ${PLUS_MONTHLY_LIMIT.toLocaleString("ko-KR")}회까지 쓸 수 있어요.`,
    };
  })();
  confirmations.set(paymentKey, pending);
  return pending;
}

export function PaySuccess() {
  const params = useSearchParams();
  const paymentKey = params.get("paymentKey");
  const orderId = params.get("orderId");
  const amount = params.get("amount");
  const giftRequestId = params.get("gift") ?? "";
  const [remoteMessage, setRemoteMessage] = useState<string | null>(null);
  const [connectCode, setConnectCode] = useState<string | null>(null);
  const message =
    !paymentKey || !orderId || !amount
      ? "결제 정보가 없어요. 요금제 화면에서 다시 시도해 주세요."
      : (remoteMessage ?? "결제를 확인하고 있어요");

  useEffect(() => {
    if (!paymentKey || !orderId || !amount) return;
    let active = true;
    void confirmPayment(paymentKey, orderId, amount, giftRequestId).then((result) => {
      if (!active) return;
      setRemoteMessage(result.message);
      setConnectCode(result.connectCode);
    });
    return () => {
      active = false;
    };
  }, [paymentKey, orderId, amount, giftRequestId]);

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-6">
        <h1 className="text-[1.5rem] font-black text-[var(--green)]">결제</h1>
        <p className="font-bold">{message}</p>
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

export function PayFail() {
  const params = useSearchParams();
  const message = params.get("message") || "결제가 끝나지 않았어요. 다시 시도해 주세요.";
  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-6">
        <h1 className="text-[1.5rem] font-black text-[var(--green)]">결제</h1>
        <p className="font-bold">{message}</p>
        <Link href="/pricing" className="inline-flex min-h-12 items-center font-black text-[var(--green)]">
          요금제로 돌아가기
        </Link>
      </main>
    </AppShell>
  );
}
