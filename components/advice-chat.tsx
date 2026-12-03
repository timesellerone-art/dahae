"use client";

import { Camera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import type { AdviceLocation, ChatTurn } from "@/lib/types";

const SUGGESTIONS = [
  "📍 지금 문 연 근처 약국 알려줘",
  "🚗 내 주변 공영주차장·충전소 찾아줘",
  "💰 나에게 맞는 정부 지원금 찾아줘",
  "🛡️ 실손·자동차보험료 비교해줘",
];

type Bubble = {
  role: "user" | "assistant";
  text: string;
  partners?: boolean;
  quickReplies?: string[];
};

function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <p className="whitespace-pre-wrap">
      {parts.map((part, index) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={`${part}-${index}`} className="font-black">{part.slice(2, -2)}</strong>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        ),
      )}
    </p>
  );
}

const PARTNERS_COPY = "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";
const PARTNERS_LINE = /쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?/g;
const COUPANG_URL = /https?:\/\/(?:[\w.-]+\.)?(?:coupang\.com|link\.coupang\.com)\b/i;

function adviceReply(result: {
  displayBody: string;
  summarySpeech: string;
  actions: { type: string; payload: string }[];
  quickReplies?: string[];
}): Bubble {
  const raw = result.displayBody || result.summarySpeech;
  const card = result.actions.some((action) => action.type === "COUPANG_SEARCH" && COUPANG_URL.test(action.payload));
  const text = raw.replace(PARTNERS_LINE, "").replace(/\n{3,}/g, "\n\n").trim();
  const quickReplies = (result.quickReplies ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 5);
  return {
    role: "assistant",
    text: text || "어떤 점을 더 알려주시면 이어서 찾아볼게요.",
    partners: card || COUPANG_URL.test(text),
    quickReplies,
  };
}

type Shot = { base64: string; mimeType: string };

export function AdviceChat({ visible }: { visible: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [shot, setShot] = useState<Shot | null>(null);
  const [place, setPlace] = useState<AdviceLocation | null>(null);
  const [profile, setProfile] = useState<Record<string, string>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const locating = useRef<Promise<AdviceLocation | null> | null>(null);

  function locate(): Promise<AdviceLocation | null> {
    if (!locating.current) {
      locating.current = getCurrentPosition()
        .then(async (coords) => {
          const response = await fetch(`/api/geo?lat=${coords.lat}&lng=${coords.lng}`);
          const data = (await response.json()) as Partial<AdviceLocation>;
          const next = {
            lat: coords.lat,
            lng: coords.lng,
            sido: data.sido,
            sigungu: data.sigungu,
            label: data.label,
          };
          setPlace(next);
          return next;
        })
        .catch(() => null);
    }
    return locating.current;
  }

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy, open]);

  useEffect(() => {
    if (!open) return;
    void locate();
  }, [open]);

  function onFile(file: File | undefined) {
    if (!file) return;
    if (!/image\/(jpeg|png|webp)/.test(file.type) || file.size > 4_500_000) {
      setMessages((current) => [...current, { role: "assistant", text: "jpeg, png, webp 사진 한 장만 부탁드려요. 너무 크면 한 번만 더 찍어 주실래요?" }]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      const base64 = raw.split(",")[1] ?? "";
      if (base64) setShot({ base64, mimeType: file.type });
    };
    reader.readAsDataURL(file);
  }

  async function send(raw: string) {
    const spoken = raw.trim();
    const image = shot;
    if ((!spoken && !image) || busy) return;
    const history: ChatTurn[] = messages.slice(-6).map((message) => ({ role: message.role, text: message.text }));
    const shown = spoken || "이 사진 좀 봐줘";
    setMessages((current) => [...current, { role: "user", text: image ? `${shown}\n(사진을 첨부했어요)` : shown }]);
    setDraft("");
    setShot(null);
    setBusy(true);
    try {
      const location = place ?? (await locate()) ?? undefined;
      const result = await requestSolve({
        text: spoken,
        imageBase64: image?.base64,
        imageMimeType: image?.mimeType,
        history,
        timeoutMs: 45000,
        advice: true,
        location,
        userProfile: profile,
      });
      if (result.updatedProfile) setProfile((current) => ({ ...current, ...result.updatedProfile }));
      setMessages((current) => [...current, adviceReply(result)]);
    } catch (error) {
      const quota = error instanceof SolveError && error.code === "QUOTA" ? error.message : "";
      setMessages((current) => [
        ...current,
        { role: "assistant", text: quota || "말씀을 잠깐 놓쳤어요. 지역이나 찾고 싶은 이름을 한 번만 더 적어 주실래요?" },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {visible && !open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            void locate();
          }}
          aria-label="AI 생활 상담"
          className="fixed z-40 flex h-16 w-16 items-center justify-center whitespace-nowrap rounded-full bg-[#1B4332] text-[14px] font-black text-white shadow-[0_12px_28px_-12px_rgba(27,67,50,0.8)]"
          style={{ right: 16, bottom: "calc(62px + env(safe-area-inset-bottom) + 12px)" }}
        >
          💬 AI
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
            <div>
              <h2 id="advice-title" className="text-[18px] font-black tracking-[-0.03em] text-[#1F2937]">
                AI 생활 상담
              </h2>
              {place?.label ? <p className="mt-1 text-[13px] font-bold text-[#1B4332]">📍 {place.label}</p> : null}
            </div>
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
              messages.map((message, index) => {
                const chips = message.role === "assistant" && index === messages.length - 1 && !busy ? message.quickReplies ?? [] : [];
                return (
                  <div key={`${message.role}-${index}`} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
                    <div className={message.role === "user" ? "flex max-w-[85%] flex-col items-end gap-2" : "flex max-w-[92%] flex-col items-start gap-2"}>
                      <div
                        className={
                          message.role === "user"
                            ? "rounded-2xl bg-[#1B4332] px-4 py-3 text-[15px] leading-snug font-bold text-white"
                            : "rounded-2xl bg-white px-4 py-3 text-[15px] leading-snug font-medium text-[#1F2937]"
                        }
                      >
                        {message.role === "assistant" ? <RichText text={message.text} /> : <p className="whitespace-pre-wrap">{message.text}</p>}
                        {message.partners ? <p className="mt-2 text-[12px] leading-snug font-medium text-[#6B7280]">{PARTNERS_COPY}</p> : null}
                      </div>
                      {chips.length ? (
                        <div className="flex flex-wrap gap-2">
                          {chips.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => void send(chip)}
                              className="rounded-full border border-[#1B4332] bg-white px-3 py-2 text-left text-[14px] leading-snug font-bold text-[#1B4332]"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
            {busy ? <p className="px-1 text-[14px] font-bold text-[#1B4332]">찾아보고 있어요</p> : null}
          </div>
          {shot ? <p className="px-4 pb-2 text-[13px] font-bold text-[#1B4332]">사진이 첨부됐어요. 질문과 함께 보내 주세요.</p> : null}
          <form
            className="flex items-end gap-2 border-t border-[#E5E7EB] bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft);
            }}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => {
                onFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              aria-label="카메라 사진"
              onClick={() => fileRef.current?.click()}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#1F2937] shadow-[0_8px_18px_-10px_rgba(31,41,55,0.55)]"
            >
              <Camera aria-hidden size={26} strokeWidth={2.2} />
            </button>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={1}
              placeholder={shot ? "사진에 대해 물어보세요" : "이어서 물어보세요"}
              className="max-h-28 min-h-12 flex-1 resize-none bg-transparent px-2 py-3 text-[16px] outline-none"
            />
            <button type="submit" disabled={busy || (!draft.trim() && !shot)} className="h-12 shrink-0 rounded-2xl bg-[#1B4332] px-4 text-[15px] font-black text-white disabled:opacity-40">
              보내기
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
}
