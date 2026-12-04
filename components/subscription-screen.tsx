"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { useServerPlan } from "@/components/use-server-plan";
import { isPairPlan, type PaidPlan } from "@/lib/constants";
import { useDahaeStack } from "@/lib/dahae-history";
import { getDeviceId } from "@/lib/device";
import { metalLabel, normalizePaidPlan } from "@/lib/gift-labels";
import { copyText } from "@/lib/local-store";

type Payment = {
  plan: string;
  amount: number | null;
  status: string;
  current_period_end: string | null;
  created_at: string;
  order_id: string | null;
};

type LinkRow = { invite_code: string; status: string };

function dday(until: string | null): string {
  if (!until) return "만료일 없음";
  const end = new Date(until).getTime();
  if (!Number.isFinite(end)) return "만료일 없음";
  const days = Math.ceil((end - Date.now()) / 86_400_000);
  if (days < 0) return "만료";
  if (days === 0) return "D-Day";
  return `D-${days}`;
}

export function SubscriptionScreen() {
  const router = useRouter();
  useServerPlan();
  const [ownTab, setOwnTab] = useState(false);
  const [plan, setPlan] = useState<string>("free");
  const [until, setUntil] = useState<string | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [link, setLink] = useState<LinkRow | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const fromApp = sessionStorage.getItem("dahae-from-home") === "1";
    sessionStorage.removeItem("dahae-from-home");
    if (!fromApp && window.history.length <= 1) setOwnTab(true);
  }, []);
  useDahaeStack(ownTab ? ["tab"] : [], () => {
    router.replace("/");
  });

  const load = useCallback(async () => {
    const deviceId = getDeviceId();
    const [sub, family] = await Promise.all([
      fetch(`/api/subscription?deviceId=${encodeURIComponent(deviceId)}`).then((response) => response.json()),
      fetch(`/api/family?deviceId=${encodeURIComponent(deviceId)}`).then((response) => response.json()),
    ]);
    setPlan(typeof sub.plan === "string" ? sub.plan : "free");
    setUntil(typeof sub.until === "string" ? sub.until : null);
    setPayments(Array.isArray(sub.payments) ? sub.payments : []);
    setLink(family.link ?? null);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function cancel() {
    setNote("");
    const response = await fetch("/api/subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: getDeviceId(), action: "cancel" }),
    });
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    setNote(response.ok ? "이번 이용 기간이 끝나면 종료됩니다." : data?.error || "해지하지 못했어요.");
    if (response.ok) await load();
  }

  async function createCode() {
    setNote("");
    const response = await fetch("/api/family", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", deviceId: getDeviceId() }),
    });
    const data = (await response.json().catch(() => null)) as { link?: LinkRow; error?: string } | null;
    if (!response.ok || !data?.link) {
      setNote(data?.error || "초대코드를 만들지 못했어요.");
      return;
    }
    setLink(data.link);
  }

  const paid = plan !== "free";
  const pair = isPairPlan(plan);
  const canceling = payments.some((row) => row.status === "cancel_requested" && row.current_period_end === until);

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-6">
        <h1 className="text-[26px] font-black tracking-[-0.04em] text-[#1B4332]">내 구독 관리</h1>
        <section className="rounded-[28px] bg-white p-5">
          <p className="text-[13px] font-bold text-[#6B7280]">현재 플랜</p>
          <p className="mt-1 text-[22px] font-black text-[#1F2937]">{paid && normalizePaidPlan(plan) ? metalLabel(normalizePaidPlan(plan) as PaidPlan) : paid ? plan : "무료"}</p>
          <p className="mt-2 text-[15px] font-semibold text-[#1B4332]">
            {paid && until ? `${new Date(until).toLocaleDateString("ko-KR")} 만료 · ${dday(until)}` : "이용 중인 유료 구독이 없어요."}
          </p>
          {canceling ? <p className="mt-2 text-[14px] font-bold text-[#92400E]">해지가 예약되어 있어요.</p> : null}
          {paid ? (
            <button type="button" onClick={() => void cancel()} className="mt-4 h-12 w-full rounded-full bg-[#111827] text-[15px] font-black text-white">
              구독 해지
            </button>
          ) : null}
        </section>
        {pair ? (
          <section className="rounded-[28px] bg-white p-5">
            <p className="text-[15px] font-black text-[#1F2937]">2인 초대코드</p>
            {link ? (
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-[28px] font-black tracking-[0.16em] text-[#1B4332]">{link.invite_code}</p>
                <button type="button" onClick={() => void copyText(link.invite_code)} className="h-10 rounded-full bg-[#E7F3EC] px-3 text-[14px] font-black text-[#1B4332]">
                  복사
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => void createCode()} className="mt-3 h-12 w-full rounded-full bg-[#1B4332] text-[15px] font-black text-white">
                초대코드 만들기
              </button>
            )}
          </section>
        ) : null}
        <section className="rounded-[28px] bg-white p-5">
          <p className="text-[15px] font-black text-[#1F2937]">결제 내역</p>
          {payments.length === 0 ? <p className="mt-2 text-[14px] text-[#6B7280]">결제 내역이 없어요.</p> : null}
          <ul className="mt-3 flex flex-col gap-3">
            {payments.map((row) => (
              <li key={`${row.order_id ?? row.created_at}`} className="text-[14px] leading-snug text-[#1F2937]">
                <span className="font-black">{normalizePaidPlan(row.plan) ? metalLabel(normalizePaidPlan(row.plan) as PaidPlan) : row.plan}</span>
                {typeof row.amount === "number" ? ` · ${row.amount.toLocaleString("ko-KR")}원` : ""}
                <br />
                {new Date(row.created_at).toLocaleDateString("ko-KR")} · {row.status === "cancel_requested" ? "해지 예약" : row.status}
              </li>
            ))}
          </ul>
        </section>
        {note ? <p className="text-[14px] font-bold text-[#1B4332]">{note}</p> : null}
      </main>
    </AppShell>
  );
}
