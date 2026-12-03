"use client";

import { useEffect, useRef, useState } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import type { ChatTurn, PublicItem } from "@/lib/types";

const SUGGESTIONS = [
  "지금 문 연 근처 약국·응급실 알려줘",
  "오늘 장바구니 농수산물·생필품 시세 비교해줘",
  "주변 공영주차장이랑 전기차 충전소 찾아줘",
  "내 맞춤 정부 지원금이나 비급여 병원비·보험료 비교해줘",
];

type Bubble = {
  role: "user" | "assistant";
  text: string;
  items?: PublicItem[];
};

export function AdviceChat({ visible }: { visible: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy, open]);

  async function send(raw: string) {
    const spoken = raw.trim();
    if (!spoken || busy) return;
    const history: ChatTurn[] = messages.slice(-6).map((message) => ({ role: message.role, text: message.text }));
    setMessages((current) => [...current, { role: "user", text: spoken }]);
    setDraft("");
    setBusy(true);
    try {
      const coords = await getCurrentPosition().catch(() => null);
      const result = await requestSolve({
        text: spoken,
        lat: coords?.lat,
        lng: coords?.lng,
        history,
        timeoutMs: 20000,
      });
      const reply = [result.displayTitle, result.displayBody].filter(Boolean).join("\n");
      setMessages((current) => [...current, { role: "assistant", text: reply || result.summarySpeech, items: result.items }]);
    } catch (error) {
      const message = error instanceof SolveError ? error.message : "지금 답변을 가져오지 못했어요. 잠시 후 다시 보내 주세요.";
      setMessages((current) => [...current, { role: "assistant", text: message }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {visible && !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed z-40 flex h-14 items-center rounded-full bg-[#1B4332] px-4 text-[15px] font-black text-white shadow-[0_12px_28px_-12px_rgba(27,67,50,0.8)]"
          style={{ right: 16, bottom: "calc(62px + env(safe-area-inset-bottom) + 12px)" }}
        >
          💬 AI 상담
        </button>
      ) : null}
      {open ? (
        <section
          className="fixed inset-0 z-[80] flex flex-col bg-[#F7F8F6]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="advice-title"
        >
          <header className="flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3">
            <h2 id="advice-title" className="text-[18px] font-black tracking-[-0.03em] text-[#1F2937]">
              AI 생활 상담
            </h2>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-2 text-[15px] font-bold text-[#1B4332]">
              닫기
            </button>
          </header>
          <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3">
            {messages.length === 0 ? (
              <div className="flex flex-col gap-2">
                <p className="px-1 text-[14px] font-medium text-[#6B7280]">이렇게 물어볼 수 있어요.</p>
                {SUGGESTIONS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void send(prompt)}
                    className="rounded-2xl bg-white px-4 py-3 text-left text-[15px] leading-snug font-bold text-[#1F2937]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            ) : (
              messages.map((message, index) => (
                <div key={`${message.role}-${index}`} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <div
                    className={
                      message.role === "user"
                        ? "max-w-[85%] rounded-2xl bg-[#1B4332] px-4 py-3 text-[15px] leading-snug font-bold text-white"
                        : "flex max-w-[92%] flex-col gap-2 rounded-2xl bg-white px-4 py-3 text-[15px] leading-snug font-medium text-[#1F2937]"
                    }
                  >
                    <p className="whitespace-pre-wrap">{message.text}</p>
                    {message.items?.length ? (
                      <ul className="flex flex-col gap-2">
                        {message.items.slice(0, 6).map((item) => (
                          <li key={`${item.name}-${item.address ?? ""}`} className="rounded-xl bg-[#F7F8F6] px-3 py-2">
                            <p className="font-black text-[#1F2937]">
                              {item.name}
                              {item.badge ? <span className="ml-2 rounded-full bg-[#E7F3EC] px-2 py-0.5 text-[12px] text-[#1B4332]">{item.badge}</span> : null}
                            </p>
                            {item.detail ? <p className="mt-1 text-[13px] text-[#4B5563]">{item.detail}</p> : null}
                            {item.address ? <p className="mt-1 text-[13px] text-[#6B7280]">{item.address}</p> : null}
                            <p className="mt-1 flex gap-3 text-[13px] font-bold text-[#1B4332]">
                              {item.phone ? <a href={`tel:${item.phone}`}>전화걸기</a> : null}
                              {item.mapUrl ? (
                                <a href={item.mapUrl} target="_blank" rel="noreferrer">
                                  길찾기
                                </a>
                              ) : null}
                              {item.detailUrl ? (
                                <a href={item.detailUrl} target="_blank" rel="noreferrer">
                                  상세보기
                                </a>
                              ) : null}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            {busy ? <p className="px-1 text-[14px] font-bold text-[#1B4332]">찾아보고 있어요</p> : null}
          </div>
          <form
            className="flex items-end gap-2 border-t border-[#E5E7EB] bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft);
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={1}
              placeholder="이어서 물어보세요"
              className="max-h-28 min-h-12 flex-1 resize-none bg-transparent px-2 py-3 text-[16px] outline-none"
            />
            <button type="submit" disabled={busy || !draft.trim()} className="h-12 shrink-0 rounded-2xl bg-[#1B4332] px-4 text-[15px] font-black text-white disabled:opacity-40">
              보내기
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
}
