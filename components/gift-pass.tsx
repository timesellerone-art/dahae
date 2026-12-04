"use client";

import { useCallback, useState } from "react";
import { TossCheckout, type CheckoutPlan } from "@/components/toss-checkout";
import { PLUS_ORDER_NAME, PLUS_PRICE, TOGETHER_ORDER_NAME, TOGETHER_PRICE, UNLIMITED_ORDER_NAME, UNLIMITED_PRICE, type PaidPlan } from "@/lib/constants";
import { metalLabel } from "@/lib/gift-labels";

const PLANS: CheckoutPlan[] = [
  { id: "plus", amount: PLUS_PRICE, orderName: PLUS_ORDER_NAME, label: "플러스" },
  { id: "together", amount: TOGETHER_PRICE, orderName: TOGETHER_ORDER_NAME, label: "투게더" },
  { id: "unlimited", amount: UNLIMITED_PRICE, orderName: UNLIMITED_ORDER_NAME, label: "투게더 무제한" },
];

const FACE: Record<PaidPlan, { idle: string; active: string; price: string }> = {
  plus: {
    idle: "border-[1.5px] border-[#CD7F32]/65 bg-[#12161F]/90",
    active: "border-2 border-[#D98A3C] shadow-[0_0_20px_rgba(205,127,50,0.3)] bg-[#191718]",
    price: "text-[#E2A165]",
  },
  together: {
    idle: "border-[1.5px] border-[#CBD5E1]/70 bg-[#12161F]/90",
    active: "border-2 border-[#E2E8F0] shadow-[0_0_22px_rgba(203,213,225,0.3)] bg-[#161B24]",
    price: "text-[#E2E8F0]",
  },
  unlimited: {
    idle: "border-[1.5px] border-[#F5D061]/75 bg-[#131918]/95",
    active: "border-2 border-[#FDE047] shadow-[0_0_26px_rgba(245,208,97,0.35)] bg-[#1A1C16]",
    price: "text-[#F5D061]",
  },
};

export function GiftPass({ id, requestedPlan }: { id: string; requestedPlan: PaidPlan }) {
  const initial = PLANS.find((plan) => plan.id === requestedPlan) ?? PLANS[1];
  const [selected, setSelected] = useState<CheckoutPlan>(initial);
  const [pay, setPay] = useState<(plan: CheckoutPlan) => Promise<void>>(async () => {});
  const bindPay = useCallback((next: (plan: CheckoutPlan) => Promise<void>) => {
    setPay(() => next);
  }, []);

  return (
    <main className="min-h-[100lvh] bg-[#020504] px-5 py-8 text-[#F3F4F6]">
      <p className="text-[13px] tracking-[0.2em] text-[#7CE0C3]">ORBA</p>
      <h1 className="mt-3 text-[22px] leading-snug font-semibold">
        친구분이 [{metalLabel(requestedPlan)}] 이용권을 조르셨어요! 원하시는 이용권을 선택해 선물할 수 있습니다.
      </h1>
      <div className="mt-6 flex flex-col gap-2">
        {PLANS.map((plan) => {
          const picked = selected.id === plan.id;
          const face = FACE[plan.id];
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelected(plan)}
              className={`rounded-2xl px-4 py-3 text-left ${picked ? face.active : face.idle}`}
            >
              <p className="text-[15px] font-semibold">{plan.label}</p>
              <p className={`mt-1 text-[18px] font-semibold ${face.price}`}>월 {plan.amount.toLocaleString("ko-KR")}원</p>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => void pay(selected)}
        className="mt-4 w-full rounded-full bg-[#2DD4BF] py-3 text-[16px] font-semibold text-[#07090E]"
      >
        {metalLabel(selected.id)} 선물 결제하기
      </button>
      <div className="mt-4">
        <TossCheckout
          plans={PLANS}
          amount={selected.amount}
          orderPrefix="gift"
          successUrl={`/pricing/success?gift=${id}`}
          failUrl="/pricing/fail"
          buttonless
          onPayRef={bindPay}
        />
      </div>
    </main>
  );
}
