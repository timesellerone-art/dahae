"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDeviceId } from "@/lib/device";
import { createOrderId, loadTossPayments, tossClientKey, type TossWidgets } from "@/lib/toss";

export type CheckoutPlan = {
  id: "plus" | "together" | "unlimited";
  amount: number;
  orderName: string;
  label: string;
};

export function TossCheckout({
  plans,
  successUrl,
  failUrl,
  orderPrefix,
  buttonless = false,
  amount,
  onPayRef,
}: {
  plans: CheckoutPlan[];
  successUrl: string;
  failUrl: string;
  orderPrefix: string;
  buttonless?: boolean;
  amount?: number;
  onPayRef?: (pay: (plan: CheckoutPlan) => Promise<void>) => void;
}) {
  const widgetsRef = useRef<TossWidgets | null>(null);
  const started = useRef(false);
  const amountRef = useRef(amount ?? plans[0]?.amount ?? 0);
  amountRef.current = amount ?? plans[0]?.amount ?? 0;
  const [message, setMessage] = useState("");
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
      if (!clientKey) return;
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
    if (buttonless) return null;
    return <p className="rounded-2xl bg-white p-4 font-bold">결제 연결 전이에요. 키를 넣으면 이 화면에서 바로 결제할 수 있어요.</p>;
  }

  if (buttonless) {
    return (
      <div className="flex flex-col gap-3">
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
