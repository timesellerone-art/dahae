"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PaidPlan } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { createOrderId, loadTossPayments, tossClientKey, type TossWidgets } from "@/lib/toss";

export type CheckoutPlan = {
  id: PaidPlan;
  amount: number;
  orderName: string;
  label: string;
};

const PG_PENDING = "결제 시스템 연동 준비 중(PG 심사 중)입니다. 곧 이용하실 수 있습니다.";

function PgPendingNotice({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 px-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-pending-title"
        className="w-full max-w-sm rounded-3xl bg-[#12161F] px-5 py-6 text-center text-[#F3F4F6]"
        onClick={(event) => event.stopPropagation()}
      >
        <p id="pg-pending-title" className="text-[16px] leading-relaxed font-semibold">
          {PG_PENDING}
        </p>
        <button type="button" onClick={onClose} className="mt-5 w-full rounded-full bg-[#2DD4BF] py-3 text-[16px] font-semibold text-[#07090E]">
          확인
        </button>
      </div>
    </div>
  );
}

export function TossCheckout({
  plans,
  successUrl,
  failUrl,
  orderPrefix,
  buttonless = false,
  amount,
  onPayRef,
  hidden = false,
}: {
  plans: CheckoutPlan[];
  successUrl: string;
  failUrl: string;
  orderPrefix: string;
  buttonless?: boolean;
  amount?: number;
  onPayRef?: (pay: (plan: CheckoutPlan) => Promise<void>) => void;
  hidden?: boolean;
}) {
  const widgetsRef = useRef<TossWidgets | null>(null);
  const started = useRef(false);
  const amountRef = useRef(amount ?? plans[0]?.amount ?? 0);
  amountRef.current = amount ?? plans[0]?.amount ?? 0;
  const [message, setMessage] = useState("");
  const [pgNotice, setPgNotice] = useState(false);
  const clientKey = tossClientKey();
  const firstAmount = amountRef.current;

  useEffect(() => {
    if (!clientKey || started.current || firstAmount <= 0) return;
    started.current = true;
    void (async () => {
      try {
        await loadTossPayments();
        const widgets = window.TossPayments?.(clientKey)?.widgets({ customerKey: getDeviceId() });
        if (!widgets) throw new Error("결제 화면을 준비하지 못했어요.");
        widgetsRef.current = widgets;
        await widgets.setAmount({ currency: "KRW", value: amountRef.current || firstAmount });
        await widgets.renderPaymentMethods({ selector: "#payment-method", variantKey: "DEFAULT" });
        await widgets.renderAgreement({ selector: "#agreement", variantKey: "AGREEMENT" });
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "결제 화면을 불러오지 못했어요.");
      }
    })();
  }, [clientKey, firstAmount]);

  useEffect(() => {
    const widgets = widgetsRef.current;
    if (!widgets || !amount) return;
    void widgets.setAmount({ currency: "KRW", value: amount });
  }, [amount]);

  const pay = useCallback(
    async (plan: CheckoutPlan) => {
      if (!clientKey) {
        setPgNotice(true);
        return;
      }
      const widgets = widgetsRef.current;
      if (!widgets) {
        setMessage("결제 화면을 아직 준비하지 못했어요.");
        return;
      }
      try {
        await widgets.setAmount({ currency: "KRW", value: plan.amount });
        await widgets.requestPayment({
          orderId: createOrderId(`${orderPrefix}${plan.id}`),
          orderName: plan.orderName,
          successUrl: new URL(successUrl, window.location.origin).toString(),
          failUrl: new URL(failUrl, window.location.origin).toString(),
        });
      } catch {
        setMessage("결제를 시작하지 못했어요. 다시 눌러 주세요.");
      }
    },
    [clientKey, failUrl, orderPrefix, successUrl],
  );

  useEffect(() => {
    onPayRef?.(pay);
  }, [onPayRef, pay]);

  if (!clientKey) {
    return pgNotice ? <PgPendingNotice onClose={() => setPgNotice(false)} /> : null;
  }

  if (buttonless) {
    return (
      <div className={hidden ? "hidden" : "flex flex-col gap-3"}>
        <div id="payment-method" className="min-h-24" />
        <div id="agreement" />
        {message ? <p className="font-bold">{message}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div id="payment-method" className="min-h-24" />
      <div id="agreement" />
      {plans.map((plan) => (
        <button
          key={plan.id}
          type="button"
          onClick={() => void pay(plan)}
          className="min-h-14 rounded-2xl bg-[var(--green)] font-black text-white"
        >
          {plan.label}
        </button>
      ))}
      {message ? <p className="font-bold">{message}</p> : null}
    </div>
  );
}
