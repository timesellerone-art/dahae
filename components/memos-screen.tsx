"use client";

import { Mic, StickyNote } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ListenStage } from "@/components/listen-stage";
import { TabBar } from "@/components/tab-bar";
import { useDahaeStack } from "@/lib/dahae-history";
import { getDeviceId } from "@/lib/device";
import { playListenEnd, playListenStart } from "@/lib/cues";
import {
  deleteLocalMemo,
  emptyMemoSnapshot,
  memoSnapshot,
  saveLocalMemo,
  subscribeMemos,
  type LocalMemo,
} from "@/lib/local-store";
import { canListen, createRecognition, speechErrorMessage, type SpeechRec } from "@/lib/speech";
import { getSupabase } from "@/lib/supabase";

type Row = LocalMemo;

const SOFT = "0 14px 32px -18px rgba(31,41,55,0.28), 0 2px 8px rgba(31,41,55,0.04)";
const VOICE_BUTTON =
  "flex h-[56px] w-full items-center justify-center gap-2 rounded-[22px] bg-[radial-gradient(circle_at_30%_20%,#3B7A5E_0%,#1B4332_58%,#0D241A_100%)] text-[16px] font-black text-white shadow-[inset_0_2px_6px_rgba(255,255,255,0.45),inset_0_-8px_16px_rgba(0,0,0,0.35),0_16px_28px_-10px_rgba(27,67,50,0.45)] transition-all duration-150 active:scale-[0.96]";

function parseMemos(raw: string): Row[] {
  try {
    const parsed = JSON.parse(raw) as Row[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function MemosScreen() {
  const router = useRouter();
  const rawMemos = useSyncExternalStore(subscribeMemos, memoSnapshot, emptyMemoSnapshot);
  const local = useMemo(() => parseMemos(rawMemos), [rawMemos]);
  const [remote, setRemote] = useState<Row[]>([]);
  const [listening, setListening] = useState(false);
  const [live, setLive] = useState("");
  const [note, setNote] = useState("");
  const [composer, setComposer] = useState(false);
  const [draft, setDraft] = useState("");
  const recRef = useRef<SpeechRec | null>(null);
  const saved = useRef(false);
  const [ownTab, setOwnTab] = useState(false);

  useEffect(() => {
    const fromApp = sessionStorage.getItem("dahae-from-home") === "1";
    sessionStorage.removeItem("dahae-from-home");
    if (!fromApp && window.history.length <= 1) setOwnTab(true);
  }, []);

  const backLayers: string[] = [];
  if (ownTab) backLayers.push("tab");
  if (listening) backLayers.push("listen");
  if (composer && !listening) backLayers.push("write");
  useDahaeStack(backLayers, (id) => {
    if (id === "listen") {
      if (recRef.current) recRef.current.stop();
      else setListening(false);
      return;
    }
    if (id === "write") {
      setComposer(false);
      return;
    }
    router.replace("/");
  });

  useEffect(() => {
    let active = true;
    const deviceId = getDeviceId();
    void (async () => {
      const merged: Row[] = [];
      try {
        const response = await fetch(`/api/memos?deviceId=${deviceId}`);
        const data = (await response.json()) as {
          memos?: { id: string; title: string | null; body: string; created_at: string }[];
        };
        for (const memo of data.memos ?? []) {
          merged.push({
            id: memo.id,
            title: memo.title || "메모",
            body: memo.body,
            createdAt: memo.created_at,
          });
        }
      } catch {
        // 기기 메모만 보여 준다.
      }
      const client = getSupabase();
      if (client) {
        const { data } = await client
          .from("memos")
          .select("id, title, body, created_at")
          .eq("device_id", deviceId)
          .order("created_at", { ascending: false });
        for (const memo of data ?? []) {
          merged.push({
            id: memo.id,
            title: memo.title || "메모",
            body: memo.body,
            createdAt: memo.created_at,
          });
        }
      }
      if (active) setRemote(merged);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => recRef.current?.abort();
  }, []);

  const memos = useMemo(() => {
    const merged = new Map<string, Row>();
    for (const memo of remote) merged.set(memo.id, memo);
    for (const memo of local) merged.set(memo.id, memo);
    return [...merged.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [local, remote]);

  async function storeMemo(text: string) {
    const memo = saveLocalMemo(text);
    setNote("메모함에 남겼어요.");
    setComposer(false);
    setDraft("");
    try {
      await fetch("/api/memos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: memo.id,
          deviceId: getDeviceId(),
          title: memo.title,
          body: memo.body,
        }),
      });
    } catch {
      // 기기 저장은 이미 끝났으므로 네트워크 실패는 무시한다.
    }
  }

  function startVoice() {
    const rec = createRecognition();
    if (!rec || !canListen()) {
      setComposer(true);
      setNote("");
      return;
    }
    saved.current = false;
    setNote("");
    setLive("");
    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const text = last?.[0]?.transcript?.trim() ?? "";
      setLive(text);
      if (last?.isFinal && text && !saved.current) {
        saved.current = true;
        void storeMemo(text);
      }
    };
    rec.onerror = (event) => setNote(speechErrorMessage(event.error));
    rec.onend = () => {
      setListening(false);
      playListenEnd();
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
      playListenStart();
    } catch {
      setListening(false);
      setNote("음성 인식을 시작하지 못했어요. 다시 눌러 주세요.");
    }
  }

  async function remove(id: string) {
    deleteLocalMemo(id);
    setRemote((current) => current.filter((memo) => memo.id !== id));
    await fetch(`/api/memos?deviceId=${getDeviceId()}&id=${id}`, { method: "DELETE" });
  }

  return (
    <AppShell>
      {listening ? (
        <ListenStage text={live} placeholder="기억할 내용을 말씀해 주세요" onStop={() => recRef.current?.stop()} />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-4">
          <div>
            <h1 className="text-[26px] font-black tracking-[-0.04em] text-[#1B4332]">메모</h1>
            <p className="mt-1 text-[15px] font-medium text-[#6B7280]">
              이 기기에 저장돼요.
              <br />
              맡길 때는 지워 주세요.
            </p>
          </div>
          {note ? (
            <p className="rounded-2xl bg-white px-4 py-3 text-[15px] font-bold text-[#1B4332]" style={{ boxShadow: SOFT }}>
              {note}
            </p>
          ) : null}
          {composer ? (
            <form
              className="flex flex-col gap-3 rounded-[24px] bg-white p-3"
              style={{ boxShadow: SOFT }}
              onSubmit={(event) => {
                event.preventDefault();
                const text = draft.trim();
                if (!text) return;
                void storeMemo(text);
              }}
            >
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="여기에 메모를 적으세요"
                className="min-h-28 w-full resize-none bg-transparent px-2 py-2 outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setComposer(false)}
                  className="min-h-12 flex-1 rounded-2xl bg-[#F3F4F2] font-bold text-[#1F2937]"
                >
                  닫기
                </button>
                <button type="submit" disabled={!draft.trim()} className="min-h-12 flex-[1.4] rounded-2xl bg-[#1B4332] font-black text-white disabled:opacity-40">
                  저장
                </button>
              </div>
            </form>
          ) : null}
          {memos.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-2 pb-6 text-center">
              <span className="grid h-[84px] w-[84px] place-items-center rounded-full bg-[#E7F3EC] text-[#1B4332] shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_16px_28px_-16px_rgba(27,67,50,0.45)]">
                <StickyNote size={34} strokeWidth={2.1} aria-hidden />
              </span>
              <p className="mt-4 text-[20px] font-black tracking-[-0.03em] text-[#1F2937]">아직 메모가 없어요</p>
              <p className="mt-1.5 max-w-[16rem] text-[15px] leading-snug font-medium text-[#6B7280]">
                기억해 두고 싶은 말을 남기면 이 기기에 모여요.
              </p>
              <button type="button" onClick={startVoice} className={`${VOICE_BUTTON} mt-6`}>
                <Mic size={20} strokeWidth={2.4} aria-hidden />
                말로 메모 남기기
              </button>
            </div>
          ) : (
            <>
              <button type="button" onClick={startVoice} className={VOICE_BUTTON}>
                <Mic size={20} strokeWidth={2.4} aria-hidden />
                말로 메모 남기기
              </button>
              {memos.map((memo) => (
                <article key={memo.id} className="rounded-[24px] bg-white p-4" style={{ boxShadow: SOFT }}>
                  <p className="text-[13px] font-semibold text-[#9CA3AF]">
                    {new Date(memo.createdAt).toLocaleDateString("ko-KR", { month: "long", day: "numeric" })}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-[16px] font-bold text-[#1F2937]">{memo.body}</p>
                  <button type="button" onClick={() => void remove(memo.id)} className="mt-3 min-h-11 font-black text-[var(--danger)]">
                    지우기
                  </button>
                </article>
              ))}
            </>
          )}
        </main>
      )}
      <TabBar />
    </AppShell>
  );
}
