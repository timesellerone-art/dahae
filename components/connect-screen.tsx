"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/account-provider";
import { AppShell } from "@/components/app-shell";
import { getDeviceId } from "@/lib/device";
import { setActivePlan } from "@/lib/local-store";

export function ConnectScreen() {
  const params = useParams<{ code: string }>();
  const code = String(params.code ?? "").toUpperCase();
  const { account, ready, requestAccount } = useAccount();
  const [message, setMessage] = useState("계정을 연결하고 있어요");

  useEffect(() => {
    if (!ready || !/^[A-Z0-9]{6}$/.test(code)) return;
    if (!account) {
      requestAccount({ kind: "join", code, returnTo: `/connect/${code}` });
      setMessage("연결하려면 한 번만 로그인해 주세요.");
      return;
    }
    let active = true;
    void (async () => {
      const response = await fetch("/api/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, deviceId: getDeviceId() }),
      });
      const data = (await response.json()) as {
        error?: string;
        plan?: string;
        currentPeriodEnd?: string | null;
        link?: { status?: string };
      };
      if (!active) return;
      if (!response.ok) {
        setMessage(data.error || "연결하지 못했어요.");
        return;
      }
      if ((data.plan === "plus" || data.plan === "together") && data.currentPeriodEnd) {
        setActivePlan(data.plan, data.currentPeriodEnd);
      }
      if (data.link?.status === "active") {
        setMessage(data.plan === "together" ? "두 계정을 연결했어요. 투게더로 함께 쓸 수 있어요." : "두 계정을 연결했어요.");
        return;
      }
      setMessage("링크를 확인했어요. 다른 분이 같은 링크를 열면 두 계정이 연결돼요.");
    })();
    return () => {
      active = false;
    };
  }, [account, code, ready, requestAccount]);

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-6">
        <h1 className="text-[1.5rem] font-black text-[var(--green)]">계정 연결</h1>
        <p className="font-bold">{/^[A-Z0-9]{6}$/.test(code) ? message : "연결 코드를 다시 확인해 주세요."}</p>
        <Link href="/" className="inline-flex min-h-12 items-center font-black text-[var(--green)]">
          처음으로
        </Link>
      </main>
    </AppShell>
  );
}
