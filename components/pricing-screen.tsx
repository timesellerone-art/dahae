"use client";

import { Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useAccount, useAuthResume } from "@/components/account-provider";
import { AppShell } from "@/components/app-shell";
import { TabBar } from "@/components/tab-bar";
import { MinorConsent } from "@/components/minor-consent";
import { TossCheckout, type CheckoutPlan } from "@/components/toss-checkout";
import { PLAN_TERM } from "@/lib/plan-catalog";
import { useServerPlan } from "@/components/use-server-plan";
import { useDahaeStack } from "@/lib/dahae-history";
import {
  PLUS_DAILY_LIMIT,
  PLUS_MONTHLY_LIMIT,
  PLUS_ORDER_NAME,
  PLUS_PRICE,
  TOGETHER_DAILY_LIMIT,
  TOGETHER_MONTHLY_LIMIT,
  TOGETHER_ORDER_NAME,
  TOGETHER_PRICE,
  TOGETHER_UNLIMITED_ORDER_NAME,
  TOGETHER_UNLIMITED_PRICE,
  ONETA_ORDER_NAME,
  ONETA_PRICE,
  ONETA_DAILY_PRECISE,
} from "@/lib/constants";
import type { AuthPending } from "@/lib/account";
import { emptyPlanSnapshot, planSnapshot, subscribePlan } from "@/lib/local-store";

const SOFT = "0 14px 32px -18px rgba(31,41,55,0.28), 0 2px 8px rgba(31,41,55,0.04)";
const GREEN_BUTTON =
  "flex h-[52px] w-full items-center justify-center rounded-[18px] bg-[radial-gradient(circle_at_30%_20%,#3B7A5E_0%,#1B4332_58%,#0D241A_100%)] text-[16px] font-black text-white shadow-[inset_0_2px_6px_rgba(255,255,255,0.45),inset_0_-8px_16px_rgba(0,0,0,0.35),0_16px_28px_-10px_rgba(27,67,50,0.45)] transition-all duration-150 active:scale-[0.96]";

const plusPlan: CheckoutPlan = { id: "plus", amount: PLUS_PRICE, orderName: PLUS_ORDER_NAME, label: "플러스 시작하기" };
const togetherPlan: CheckoutPlan = {
  id: "together",
  amount: TOGETHER_PRICE,
  orderName: TOGETHER_ORDER_NAME,
  label: "함께 쓰기 시작하기",
};
const unlimitedPlan: CheckoutPlan = {
  id: "together_unlimited",
  amount: TOGETHER_UNLIMITED_PRICE,
  orderName: TOGETHER_UNLIMITED_ORDER_NAME,
  label: "투게더 무제한",
};
const onetaPlan: CheckoutPlan = {
  id: "oneta_pass",
  amount: ONETA_PRICE,
  orderName: ONETA_ORDER_NAME,
  label: "1타 스터디 패스",
};

function Perk({ children, light = false }: { children: React.ReactNode; light?: boolean }) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
          light ? "bg-[#F6E0A8] text-[#3F2A12]" : "bg-[#E7F3EC] text-[#1B4332]"
        }`}
      >
        <Check size={13} strokeWidth={3} aria-hidden />
      </span>
      <span className={`text-[15px] leading-snug font-semibold ${light ? "text-white" : "text-[#1F2937]"}`}>{children}</span>
    </li>
  );
}

export function PricingScreen() {
  const router = useRouter();
  const [ownTab, setOwnTab] = useState(false);
  useServerPlan();
  useEffect(() => {
    const fromApp = sessionStorage.getItem("dahae-from-home") === "1";
    sessionStorage.removeItem("dahae-from-home");
    if (!fromApp && window.history.length <= 1) setOwnTab(true);
  }, []);
  useDahaeStack(ownTab ? ["tab"] : [], () => {
    router.replace("/");
  });
  const planRaw = useSyncExternalStore(subscribePlan, planSnapshot, emptyPlanSnapshot);
  const plan = JSON.parse(planRaw) as { plan: string; until: string; active: boolean };
  const { requestAccount } = useAccount();
  const [adultOk, setAdultOk] = useState(false);
  const [payNote, setPayNote] = useState("");
  const payRef = useRef<(plan: CheckoutPlan) => Promise<void>>(async () => {});
  const bindPay = useCallback((pay: (plan: CheckoutPlan) => Promise<void>) => {
    payRef.current = pay;
  }, []);
  const resumePay = useCallback((pending: AuthPending) => {
    if (pending.kind !== "pay" || pending.returnTo !== "/pricing") return;
    const plan = [plusPlan, togetherPlan, unlimitedPlan, onetaPlan].find((item) => item.id === pending.planId);
    if (plan) void payRef.current(plan);
  }, []);
  useAuthResume(resumePay);
  function payPlan(plan: CheckoutPlan) {
    if (!adultOk) {
      setPayNote("미성년자 결제 안내에 동의해 주세요.");
      return;
    }
    setPayNote("");
    if (!requestAccount({ kind: "pay", planId: plan.id, returnTo: "/pricing" })) return;
    void payRef.current(plan);
  }

  const untilLabel =
    plan.active && plan.until ? `${new Date(plan.until).toLocaleDateString("ko-KR")}까지 이용 중이에요.` : "";

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-5">
        <div>
          <h1 className="text-[26px] font-black tracking-[-0.04em] text-[#1B4332]">요금제</h1>
          <p className="mt-1 text-[15px] font-medium text-[#6B7280]">필요한 만큼만 고르세요. 약정은 없어요.</p>
        </div>
        <article className="rounded-[28px] bg-white p-5" style={{ boxShadow: SOFT }}>
          <p className="text-[13px] font-bold tracking-tight text-[#6B7280]">무료</p>
          <h2 className="mt-1 text-[24px] font-black tracking-[-0.04em] text-[#1F2937]">무료</h2>
          <ul className="mt-4 flex flex-col gap-2.5">
            <Perk>매일 첫 3회 무광고 바로 답변</Perk>
            <Perk>이후 질문마다 5초 전면 광고</Perk>
            <Perk>가족·친구에게 조르기 · 스미싱 문자 판독 무제한 무료</Perk>
          </ul>
          {!plan.active ? <p className="mt-4 text-[14px] font-bold text-[#1B4332]">지금 이용 중</p> : null}
        </article>
        <article className="relative rounded-[28px] bg-white p-5 ring-2 ring-[#1B4332] shadow-[0_18px_36px_-16px_rgba(27,67,50,0.38)]">
          <span className="absolute top-4 right-4 rounded-full bg-[#1B4332] px-2.5 py-1 text-[12px] font-black text-white">인기</span>
          <p className="text-[13px] font-bold tracking-tight text-[#1B4332]">플러스</p>
          <h2 className="mt-1 text-[24px] font-black tracking-[-0.04em] text-[#1F2937]">플러스</h2>
          <p className="mt-2 text-[28px] leading-none font-black tracking-[-0.04em] text-[#1B4332]">
            월 {PLUS_PRICE.toLocaleString("ko-KR")}원
          </p>
          <ul className="mt-4 flex flex-col gap-2.5">
            <Perk>5초 광고 제거</Perk>
            <Perk>기다림 없이 0초 즉시 답변</Perk>
            <Perk>{PLAN_TERM}</Perk>
            <Perk>
              하루 {PLUS_DAILY_LIMIT}회 / 월 {PLUS_MONTHLY_LIMIT.toLocaleString("ko-KR")}회
            </Perk>
          </ul>
          {plan.active && plan.plan === "plus" && untilLabel ? (
            <p className="mt-3 text-[14px] font-bold text-[#1B4332]">{untilLabel}</p>
          ) : null}
          <button type="button" onClick={() => payPlan(plusPlan)} className={`${GREEN_BUTTON} mt-4`}>
            플러스 시작하기
          </button>
        </article>
        <article className="relative shrink-0 rounded-[28px] bg-[radial-gradient(circle_at_22%_0%,#2F6A50_0%,#14362A_46%,#0B1F18_100%)] p-5 text-white ring-1 ring-[#E6C78A]/80 shadow-[inset_0_1px_0_rgba(255,232,180,0.35),0_20px_36px_-16px_rgba(11,31,24,0.62)]">
          <span className="absolute top-4 right-4 rounded-full bg-[#F6E0A8] px-2.5 py-1 text-[12px] font-black text-[#3F2A12]">2인 추천</span>
          <p className="text-[13px] font-bold tracking-tight text-[#F6E0A8]">투게더</p>
          <h2 className="mt-1 pr-16 text-[24px] leading-tight font-black tracking-[-0.04em]">투게더</h2>
          <p className="mt-2 text-[28px] leading-none font-black tracking-[-0.04em] text-[#F6E0A8]">
            월 {TOGETHER_PRICE.toLocaleString("ko-KR")}원
          </p>
          <ul className="mt-4 flex flex-col gap-2.5">
            <Perk light>5초 광고 제거</Perk>
            <Perk light>{PLAN_TERM}</Perk>
            <Perk light>2인 계정 연동</Perk>
            <Perk light>
              하루 {TOGETHER_DAILY_LIMIT}회 / 월 {TOGETHER_MONTHLY_LIMIT.toLocaleString("ko-KR")}회
            </Perk>
            <Perk light>스미싱 위험 시 파트너 자동 알림</Perk>
          </ul>
          {plan.active && plan.plan === "together" && untilLabel ? (
            <p className="mt-3 text-[14px] font-bold text-[#F6E0A8]">{untilLabel}</p>
          ) : null}
          <button
            type="button"
            onClick={() => payPlan(togetherPlan)}
            className="mt-4 flex h-[52px] w-full items-center justify-center rounded-[18px] bg-gradient-to-b from-[#FDE68A] to-[#D97706] text-[16px] font-black text-[#3F2A12] shadow-[inset_0_2px_4px_rgba(255,255,255,0.7),0_14px_24px_-12px_rgba(0,0,0,0.5)] transition-all duration-150 active:scale-[0.96]"
          >
            함께 쓰기 시작하기
          </button>
        </article>
        <article className="rounded-[28px] bg-white p-5" style={{ boxShadow: SOFT }}>
          <h2 className="text-[24px] font-black tracking-[-0.04em] text-[#1F2937]">투게더 무제한</h2>
          <p className="mt-2 text-[28px] leading-none font-black tracking-[-0.04em] text-[#1B4332]">
            월 {TOGETHER_UNLIMITED_PRICE.toLocaleString("ko-KR")}원
          </p>
          <ul className="mt-4 flex flex-col gap-2.5">
            <Perk>2인 · 횟수 제한 없는 완전 무제한</Perk>
            <Perk>5초 광고 제거</Perk>
            <Perk>{PLAN_TERM}</Perk>
          </ul>
          <button type="button" onClick={() => payPlan(unlimitedPlan)} className={`${GREEN_BUTTON} mt-4`}>
            투게더 무제한 시작하기
          </button>
        </article>
        <article className="rounded-[28px] bg-[#10211C] p-5 text-white">
          <h2 className="text-[24px] font-black tracking-[-0.04em]">1타 스터디 패스</h2>
          <p className="mt-2 text-[28px] leading-none font-black tracking-[-0.04em] text-[#7CE0C3]">
            월 {ONETA_PRICE.toLocaleString("ko-KR")}원
          </p>
          <ul className="mt-4 flex flex-col gap-2.5">
            <Perk light>전 과목 1타 강사 정밀 풀이 1일 {ONETA_DAILY_PRECISE}회</Perk>
            <Perk light>평가원 기출 DB · 오답노트 · 5초 광고 제거</Perk>
            <Perk light>{PLAN_TERM}</Perk>
          </ul>
          <button type="button" onClick={() => payPlan(onetaPlan)} className={`${GREEN_BUTTON} mt-4`}>
            1타 스터디 패스 시작하기
          </button>
        </article>
        <TossCheckout
          orderPrefix=""
          successUrl="/pricing/success"
          failUrl="/pricing/fail"
          plans={[plusPlan, togetherPlan, unlimitedPlan, onetaPlan]}
          buttonless
          onPayRef={bindPay}
        />
        <MinorConsent checked={adultOk} onChange={setAdultOk} />
        {payNote ? <p className="text-center text-[13px] font-bold text-[#1B4332]">{payNote}</p> : null}
        <p className="px-2 pb-1 text-center text-[14px] font-semibold text-[#6B7280]">언제든 위약금 없이 바로 해지할 수 있어요</p>
      </main>
      <TabBar />
    </AppShell>
  );
}
