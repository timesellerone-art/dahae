"use client";

import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAccount, useAuthResume } from "@/components/account-provider";
import type { AuthPending } from "@/lib/account";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { useServerPlan } from "@/components/use-server-plan";
import { TabBar } from "@/components/tab-bar";
import { useDahaeStack } from "@/lib/dahae-history";
import { isPairPlan } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { copyText, emptyPlanSnapshot, planSnapshot, subscribePlan } from "@/lib/local-store";
import { shareKakaoText } from "@/lib/kakao";

type LinkRow = {
  invite_code: string;
  status: string;
  member_device_id?: string | null;
  owner_device_id?: string;
};

const SOFT = "0 14px 32px -18px rgba(31,41,55,0.28), 0 2px 8px rgba(31,41,55,0.04)";
const GREEN_BUTTON =
  "flex h-[56px] w-full items-center justify-center gap-2 rounded-[22px] bg-[radial-gradient(circle_at_30%_20%,#3B7A5E_0%,#1B4332_58%,#0D241A_100%)] text-[16px] font-black text-white shadow-[inset_0_2px_6px_rgba(255,255,255,0.45),inset_0_-8px_16px_rgba(0,0,0,0.35),0_16px_28px_-10px_rgba(27,67,50,0.45)] transition-all duration-150 active:scale-[0.96]";

export function FamilyScreen() {
  const router = useRouter();
  useServerPlan();
  const { requestAccount } = useAccount();
  const [link, setLink] = useState<LinkRow | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef(0);
  const [ownTab, setOwnTab] = useState(false);
  const planRaw = useSyncExternalStore(subscribePlan, planSnapshot, emptyPlanSnapshot);
  const currentPlan = JSON.parse(planRaw) as { plan?: string; active?: boolean };
  const canInvite = Boolean(currentPlan.active && isPairPlan(currentPlan.plan));

  useEffect(() => {
    const fromApp = sessionStorage.getItem("dahae-from-home") === "1";
    sessionStorage.removeItem("dahae-from-home");
    if (!fromApp && window.history.length <= 1) setOwnTab(true);
  }, []);
  useDahaeStack(ownTab ? ["tab"] : [], () => {
    router.replace("/");
  });

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/family?deviceId=${getDeviceId()}`);
        const data = (await response.json()) as { link: LinkRow | null };
        if (active) setLink(data.link);
      } catch {
        if (active) setMessage("연결 정보를 불러오지 못했어요.");
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(copiedTimer.current);
    };
  }, []);

  async function createCode() {
    setMessage("");
    const response = await fetch("/api/family", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", deviceId: getDeviceId() }),
    });
    const data = (await response.json()) as { link?: LinkRow; error?: string };
    if (!response.ok || !data.link) {
      setMessage(data.error || "코드를 만들지 못했어요.");
      return;
    }
    setLink(data.link);
  }

  async function submitJoin(inviteCode: string) {
    setMessage("");
    const response = await fetch("/api/family", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "join", deviceId: getDeviceId(), code: inviteCode }),
    });
    const data = (await response.json()) as { link?: LinkRow; error?: string };
    if (!response.ok || !data.link) {
      setMessage(data.error || "연결하지 못했어요.");
      return;
    }
    setLink(data.link);
    setMessage("연결했어요. 결과는 버튼을 눌렀을 때만 보내요.");
  }

  const resumeJoin = useCallback((pending: AuthPending) => {
    if (pending.kind !== "join" || pending.returnTo !== "/family") return;
    setCode(pending.code);
    void submitJoin(pending.code);
  }, []);
  useAuthResume(resumeJoin);

  function join() {
    if (!requestAccount({ kind: "join", code, returnTo: "/family" })) return;
    void submitJoin(code);
  }

  function copyCode() {
    if (!link) return;
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 1600);
    void copyText(link.invite_code);
  }

  function shareCode() {
    if (!link) return;
    void shareKakaoText(
      `ORBA 함께 쓰기 코드예요. 코드 ${link.invite_code}`,
      `${window.location.origin}/connect/${link.invite_code}`,
    );
  }

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-4">
        <div>
          <h1 className="text-[26px] font-black tracking-[-0.04em] text-[#1B4332]">함께 쓰기</h1>
          <p className="mt-1 text-[15px] font-medium text-[#6B7280]">
            코드를 나누면 서로 연결돼요.
            <br />
            내용은 버튼을 눌렀을 때만 보내요.
          </p>
        </div>
        {link ? (
          <section className="rounded-[28px] bg-white p-5" style={{ boxShadow: SOFT }}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-[#6B7280]">내 코드</p>
                <p className="mt-1 text-[32px] leading-none font-black tracking-[0.18em] whitespace-nowrap text-[#1B4332]">{link.invite_code}</p>
              </div>
              <button
                type="button"
                onClick={() => void copyCode()}
                className="mt-1 inline-flex h-10 shrink-0 items-center rounded-full bg-[#E7F3EC] px-3.5 text-[14px] font-black text-[#1B4332] transition-all duration-150 active:scale-[0.96]"
              >
                {copied ? "복사됨!" : "복사"}
              </button>
            </div>
            <p className="mt-3 text-[14px] font-bold text-[#1F2937]">
              {link.status === "active" ? "연결됨" : "상대가 코드를 입력하면 연결돼요"}
            </p>
            <button type="button" onClick={shareCode} className={`${GREEN_BUTTON} mt-4`}>
              <MessageCircle size={18} strokeWidth={2.4} aria-hidden />
              카카오톡으로 연결 코드 보내기
            </button>
          </section>
        ) : canInvite ? (
          <button type="button" onClick={() => void createCode()} className={GREEN_BUTTON}>
            코드 만들기
          </button>
        ) : (
          <p className="rounded-[28px] bg-white px-5 py-4 text-[15px] font-bold text-[#1F2937]" style={{ boxShadow: SOFT }}>
            초대코드는 투게더 또는 투게더 무제한 구독 후 만들 수 있어요.
          </p>
        )}
        <section className="rounded-[28px] bg-white p-5" style={{ boxShadow: SOFT }}>
          <label className="text-[15px] font-black text-[#1F2937]" htmlFor="invite-code">
            받은 코드
          </label>
          <input
            id="invite-code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength={6}
            className="mt-3 min-h-14 w-full rounded-2xl bg-[#F7F8F6] px-4 text-[22px] font-black tracking-[0.22em] text-[#1B4332] outline-none ring-1 ring-[#1B4332]/20"
            placeholder="6자리"
          />
          <button type="button" onClick={() => void join()} className={`${GREEN_BUTTON} mt-3`}>
            코드로 연결
          </button>
        </section>
        {message ? (
          <p className="rounded-2xl bg-white px-4 py-3 text-[15px] font-bold text-[#1B4332]" style={{ boxShadow: SOFT }}>
            {message}
          </p>
        ) : null}
      </main>
      <TabBar />
    </AppShell>
  );
}
