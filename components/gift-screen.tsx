"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { TossCheckout } from "@/components/toss-checkout";
import {
  PLUS_DAILY_LIMIT,
  PLUS_MONTHLY_LIMIT,
  PLUS_ORDER_NAME,
  PLUS_PRICE,
  TOGETHER_DAILY_LIMIT,
  TOGETHER_MONTHLY_LIMIT,
  TOGETHER_ORDER_NAME,
  TOGETHER_PRICE,
} from "@/lib/constants";
import { cleanDeviceId } from "@/lib/device";

export function GiftScreen() {
  const params = useParams<{ userId?: string; item?: string }>();
  const userId = cleanDeviceId(params.userId || params.item);

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8">
        <h1 className="text-[1.5rem] font-black text-[var(--green)]">이용권 선물</h1>
        {userId ? (
          <>
            <p className="font-medium">이 사람의 다해줘에 이용권을 결제할 수 있어요. 결제 후 두 계정을 바로 연결해요.</p>
            <article className="rounded-2xl border-2 border-[var(--line)] bg-white p-4">
              <h2 className="text-[1.2rem] font-black">플러스</h2>
              <p className="mt-2 font-black">월 {PLUS_PRICE.toLocaleString("ko-KR")}원</p>
              <p className="mt-1 font-medium">
                광고 없이 하루 {PLUS_DAILY_LIMIT}회, 한 달 최대 {PLUS_MONTHLY_LIMIT.toLocaleString("ko-KR")}회.
              </p>
            </article>
            <article className="rounded-2xl border-2 border-[var(--green)] bg-white p-4">
              <h2 className="text-[1.2rem] font-black text-[var(--green)]">패밀리 & 투게더</h2>
              <p className="mt-2 font-black">월 {TOGETHER_PRICE.toLocaleString("ko-KR")}원</p>
              <p className="mt-1 font-medium">
                광고 없이 두 사람 합쳐 하루 {TOGETHER_DAILY_LIMIT}회, 한 달 최대 {TOGETHER_MONTHLY_LIMIT.toLocaleString("ko-KR")}회.
                위험 문자는 서로 알려요.
              </p>
            </article>
            <TossCheckout
              orderPrefix="gift"
              successUrl={`/gift/done?recipient=${userId}`}
              failUrl="/pricing/fail"
              plans={[
                { id: "plus", amount: PLUS_PRICE, orderName: PLUS_ORDER_NAME, label: "플러스 대신 결제" },
                { id: "together", amount: TOGETHER_PRICE, orderName: TOGETHER_ORDER_NAME, label: "투게더 대신 결제" },
              ]}
            />
          </>
        ) : (
          <p className="rounded-2xl bg-white p-4 font-bold">선물 링크를 다시 확인해 주세요.</p>
        )}
        <Link href="/" className="inline-flex min-h-12 items-center font-black text-[var(--green)]">
          처음으로
        </Link>
      </main>
    </AppShell>
  );
}
