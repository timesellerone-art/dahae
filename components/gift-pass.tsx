"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAccount, useAuthResume } from "@/components/account-provider";
import type { AuthPending } from "@/lib/account";
import { MinorConsent } from "@/components/minor-consent";
import { TossCheckout, type CheckoutPlan } from "@/components/toss-checkout";
import { type PaidPlan } from "@/lib/constants";
import { metalLabel } from "@/lib/gift-labels";
import { PLAN_CARDS, plansForAge } from "@/lib/plan-catalog";
import { STUDY_PACKS, studyPackById } from "@/lib/study-packs";
import { readUserProfile } from "@/lib/user-profile";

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
  together_unlimited: {
    idle: "border-[1.5px] border-[#F5D061]/75 bg-[#131918]/95",
    active: "border-2 border-[#FDE047] shadow-[0_0_26px_rgba(245,208,97,0.35)] bg-[#1A1C16]",
    price: "text-[#F5D061]",
  },
  oneta_pass: {
    idle: "border-[1.5px] border-[#7CE0C3]/70 bg-[#10211C]/95",
    active: "border-2 border-[#2DD4BF] shadow-[0_0_26px_rgba(45,212,191,0.35)] bg-[#10211C]",
    price: "text-[#7CE0C3]",
  },
};

export function GiftPass({ id, requestedPlan }: { id: string; requestedPlan: string }) {
  const studyPack = studyPackById(requestedPlan);
  const [teen, setTeen] = useState(false);
  useEffect(() => {
    setTeen(readUserProfile()?.ageGroup === "10대");
  }, []);
  const monthly = plansForAge(teen ? "10대" : null);
  const studyChoices: CheckoutPlan[] = STUDY_PACKS.map((pack) => ({
    id: pack.id,
    amount: pack.amount,
    orderName: pack.orderName,
    label: pack.label,
  }));
  const plans = studyPack ? studyChoices : monthly;
  const initial =
    plans.find((plan) => plan.id === requestedPlan) ??
    PLAN_CARDS.find((plan) => plan.id === requestedPlan) ??
    plans[1] ??
    plans[0];
  const [selected, setSelected] = useState<CheckoutPlan>(initial);
  const path = usePathname() || "/";
  const { requestAccount } = useAccount();
  const [pay, setPay] = useState<(plan: CheckoutPlan) => Promise<void>>(async () => {});
  const [adultOk, setAdultOk] = useState(false);
  const [payNote, setPayNote] = useState("");
  const bindPay = useCallback((next: (plan: CheckoutPlan) => Promise<void>) => {
    setPay(() => next);
  }, []);
  const resumePay = useCallback((pending: AuthPending) => {
    if (pending.kind !== "pay" || pending.returnTo !== path) return;
    const plan = plans.find((item) => item.id === pending.planId);
    if (plan) void pay(plan);
  }, [path, pay, plans]);
  useAuthResume(resumePay);
  function paySelected() {
    if (!adultOk) {
      setPayNote("미성년자 결제 안내에 동의해 주세요.");
      return;
    }
    setPayNote("");
    if (!requestAccount({ kind: "pay", planId: selected.id, returnTo: path })) return;
    void pay(selected);
  }

  if (studyPack) {
    return (
      <main className="min-h-[100lvh] bg-[#020504] px-5 py-8 text-[#F3F4F6]">
        <p className="text-[13px] tracking-[0.2em] text-[#7CE0C3]">OBRA</p>
        <h1 className="mt-3 text-[22px] leading-snug font-semibold">문제 풀이권은 더 이상 제공하지 않아요.</h1>
        <a href="/" className="mt-6 inline-block text-[15px] font-medium text-[#2DD4BF]">
          생활 비서로 돌아가기
        </a>
      </main>
    );
  }

  return (
    <main className="min-h-[100lvh] bg-[#020504] px-5 py-8 text-[#F3F4F6]">
      <p className="text-[13px] tracking-[0.2em] text-[#7CE0C3]">OBRA</p>
      <h1 className="mt-3 text-[22px] leading-snug font-semibold">
        {`친구분이 [${metalLabel(requestedPlan as PaidPlan)}] 이용권을 조르셨어요! 원하시는 이용권을 선택해 선물할 수 있습니다.`}
      </h1>
      <div className="mt-6 flex flex-col gap-2">
        {plans.map((plan) => {
          const picked = selected.id === plan.id;
          const face = FACE[plan.id as PaidPlan] ?? FACE.plus;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelected(plan)}
              className={`rounded-2xl px-4 py-3 text-left ${picked ? face.active : face.idle}`}
            >
              <p className="text-[15px] font-semibold">{plan.label}</p>
              <p className={`mt-1 text-[18px] font-semibold ${face.price}`}>
                {studyPack ? "" : "월 "}
                {plan.amount.toLocaleString("ko-KR")}원
              </p>
              {studyPack ? (
                <p className="mt-1 text-[12px] text-[#9CA3AF]">
                  {STUDY_PACKS.find((pack) => pack.id === plan.id)?.badge
                    ? `${STUDY_PACKS.find((pack) => pack.id === plan.id)?.badge} · `
                    : ""}
                  +{STUDY_PACKS.find((pack) => pack.id === plan.id)?.credits}회 · 구매일로부터 180일
                </p>
              ) : null}
              {"detail" in plan && typeof plan.detail === "string" ? <p className="mt-1 text-[12px] text-[#9CA3AF]">{plan.detail}</p> : null}
            </button>
          );
        })}
      </div>
      <MinorConsent checked={adultOk} onChange={setAdultOk} light />
      {payNote ? <p className="mt-2 text-[12px] text-[#F5D061]">{payNote}</p> : null}
      <button
        type="button"
        onClick={paySelected}
        className="mt-4 w-full rounded-full bg-[#2DD4BF] py-3 text-[16px] font-semibold text-[#07090E]"
      >
        {studyPack ? `${selected.label} ${selected.amount.toLocaleString("ko-KR")}원` : metalLabel(selected.id as PaidPlan)} 선물 결제하기
      </button>
      <div className="mt-4">
        <TossCheckout
          plans={plans}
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
