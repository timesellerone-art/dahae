"use client";

import { ArrowUp, Camera, Mic, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import { PLUS_PRICE, TOGETHER_PRICE } from "@/lib/constants";
import { placeLabel, spokenArea } from "@/lib/geo";
import { emptyRemainSnapshot, refreshAccount, remainSnapshot, subscribeRemain } from "@/lib/remain";
import { canListen, createRecognition, speechErrorMessage, type SpeechRec } from "@/lib/speech";
import type { AdviceActionCard, AdviceLocation, ChatTurn } from "@/lib/types";

type Bubble = {
  role: "user" | "assistant";
  text: string;
  quickReplies?: string[];
  actionCard?: AdviceActionCard;
};

const DISCLOSURE_LINE = /쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?|일정액의 수수료를 제공받을 수 있습니다\.?/g;

function plainAnswer(text: string) {
  return text.replace(/\*\*/g, "").replace(DISCLOSURE_LINE, "").replace(/\n{3,}/g, "\n\n").trim();
}

function adviceReply(result: {
  displayBody: string;
  summarySpeech: string;
  quickReplies?: string[];
  actionCard?: AdviceActionCard;
}): Bubble {
  const text = plainAnswer(result.displayBody || result.summarySpeech);
  const quickReplies = (result.quickReplies ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 3);
  const card = result.actionCard && /^https:\/\//i.test(result.actionCard.url) ? result.actionCard : undefined;
  return {
    role: "assistant",
    text: text || "어떤 점을 더 알려주시면 이어서 찾아볼게요.",
    quickReplies,
    actionCard: card,
  };
}

type Shot = { base64: string; mimeType: string };

const price = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;

export function AdviceChat({ visible }: { visible: boolean }) {
  const remain = useSyncExternalStore(subscribeRemain, remainSnapshot, emptyRemainSnapshot);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [shot, setShot] = useState<Shot | null>(null);
  const [place, setPlace] = useState<AdviceLocation | null>(null);
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [planOpen, setPlanOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState(false);
  const [regionDraft, setRegionDraft] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const locating = useRef<Promise<AdviceLocation | null> | null>(null);
  const manual = useRef(false);
  const placeRef = useRef<AdviceLocation | null>(null);
  placeRef.current = place;

  function locate(): Promise<AdviceLocation | null> {
    if (manual.current && placeRef.current) return Promise.resolve(placeRef.current);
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
          if (!manual.current) setPlace(next);
          return manual.current && placeRef.current ? placeRef.current : next;
        })
        .catch(() => null);
    }
    return locating.current;
  }

  useEffect(() => {
    if (!open) return;
    void refreshAccount();
    window.history.pushState({ ...(window.history.state ?? {}), dahaeAdvice: true, dahaeGuard: true }, "");
    const onPop = () => setOpen(false);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  useEffect(() => {
    return () => recRef.current?.abort();
  }, []);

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

  function resetChat() {
    recRef.current?.abort();
    recRef.current = null;
    setMessages([]);
    setDraft("");
    setShot(null);
    setProfile({});
    setBusy(false);
  }

  async function commitRegion() {
    const raw = regionDraft.trim();
    setEditingPlace(false);
    if (!raw) return;
    const named = spokenArea(raw);
    const query = [named?.sido, named?.sigungu].filter(Boolean).join(" ") || raw;
    let lat = placeRef.current?.lat;
    let lng = placeRef.current?.lng;
    let sido = named?.sido || "";
    let sigungu = named?.sigungu || raw;
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&countrycodes=kr&limit=1&accept-language=ko`,
      );
      const data = (await response.json()) as { lat?: string; lon?: string; display_name?: string }[];
      const hit = data[0];
      const nextLat = Number(hit?.lat);
      const nextLng = Number(hit?.lon);
      if (Number.isFinite(nextLat) && Number.isFinite(nextLng)) {
        lat = nextLat;
        lng = nextLng;
        const parts = (hit?.display_name ?? "").split(",").map((part) => part.trim());
        sigungu = named?.sigungu || parts.find((part) => /(시|군|구)$/.test(part)) || sigungu;
        sido = named?.sido || parts.find((part) => /(도|특별시|광역시|특별자치시|특별자치도)$/.test(part)) || sido;
      }
    } catch {
      // 좌표를 못 받아도 적은 지역 이름은 남긴다.
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    manual.current = true;
    setPlace({ lat: lat as number, lng: lng as number, sido, sigungu, label: placeLabel(sido, sigungu) });
  }

  function listen() {
    if (recRef.current) {
      recRef.current.stop();
      recRef.current = null;
      return;
    }
    const recognition = createRecognition();
    if (!recognition || !canListen()) {
      setMessages((current) => [...current, { role: "assistant", text: "이 브라우저는 음성 인식을 지원하지 않아요. 글로 적어 주세요." }]);
      return;
    }
    recRef.current = recognition;
    recognition.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index]?.[0]?.transcript ?? "";
        if (event.results[index]?.isFinal) finalText += piece;
        else interim += piece;
      }
      setDraft((finalText || interim).trim());
    };
    recognition.onerror = (event) => {
      recRef.current = null;
      setMessages((current) => [...current, { role: "assistant", text: speechErrorMessage(event.error) }]);
    };
    recognition.onend = () => {
      recRef.current = null;
    };
    try {
      recognition.start();
    } catch {
      recRef.current = null;
      setMessages((current) => [...current, { role: "assistant", text: "음성 인식을 시작하지 못했어요. 다시 눌러 주세요." }]);
    }
  }

  async function send(raw: string) {
    const spoken = raw.trim();
    const image = shot;
    if ((!spoken && !image) || busy) return;
    recRef.current?.stop();
    const history: ChatTurn[] = messages.slice(-6).map((message) => ({ role: message.role, text: message.text }));
    const shown = spoken || "이 사진 좀 봐줘";
    setMessages((current) => [...current, { role: "user", text: image ? `${shown}\n(사진을 첨부했어요)` : shown }]);
    setDraft("");
    setShot(null);
    setBusy(true);
    try {
      const location = placeRef.current ?? (await locate()) ?? undefined;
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

  const latest = [...messages].reverse().find((message) => message.role === "assistant");
  const chips = latest && !busy ? (latest.quickReplies ?? []).slice(0, 3) : [];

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
          className="fixed inset-0 z-[80] flex flex-col bg-[#07090E] pt-[env(safe-area-inset-top)] text-[#F3F4F6]"
          style={{ colorScheme: "dark" }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="advice-title"
        >
          <header className="flex h-[48px] shrink-0 items-center justify-between px-4">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 id="advice-title" className="shrink-0 text-[16px] font-semibold tracking-[-0.03em] text-[#F3F4F6]">
                다해줘
              </h2>
              {editingPlace ? (
                <input
                  autoFocus
                  value={regionDraft}
                  onChange={(event) => setRegionDraft(event.target.value)}
                  onBlur={() => void commitRegion()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void commitRegion();
                    }
                  }}
                  aria-label="지역 변경"
                  placeholder="지역"
                  className="w-28 bg-transparent text-[12px] text-[#9CA3AF] outline-none placeholder:text-[#9CA3AF]"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRegionDraft(place?.label ?? "");
                    setEditingPlace(true);
                  }}
                  className="truncate text-[12px] font-medium text-[#9CA3AF]"
                >
                  {place?.label || "지역 설정"}
                </button>
              )}
            </div>
            <div className="flex shrink-0 items-center">
              <button type="button" onClick={() => setPlanOpen(true)} className="text-[12px] font-medium text-[#9CA3AF]">
                {remain}
              </button>
              <button type="button" aria-label="대화 초기화" onClick={resetChat} className="ml-3 text-[#F3F4F6]">
                <Plus aria-hidden size={18} strokeWidth={1.5} />
              </button>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col items-center justify-center px-6 py-8">
              <form
                className="relative h-[280px] w-[280px] shrink-0"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(draft);
                }}
              >
                <div aria-hidden className={`dahae-orb-halo pointer-events-none absolute -inset-10 rounded-full ${busy ? "dahae-orb-fast" : ""}`} />
                <div aria-hidden className={`dahae-orb pointer-events-none absolute inset-0 rounded-full ${busy ? "dahae-orb-fast" : ""}`} />
                <textarea
                  ref={draftRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={3}
                  aria-label="무엇이든 물어보거나 보여주세요"
                  placeholder="무엇이든 물어보거나 보여주세요"
                  className="absolute inset-x-8 top-[24%] z-10 h-[88px] resize-none bg-transparent text-center text-[15px] leading-snug text-white/70 outline-none placeholder:text-white/55"
                />
                <div className="absolute inset-x-0 bottom-8 z-10 flex items-center justify-center gap-8">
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
                  <button type="button" aria-label="카메라 사진" onClick={() => fileRef.current?.click()} className="text-[#F3F4F6]">
                    <Camera aria-hidden size={22} strokeWidth={1.5} />
                  </button>
                  <button type="button" aria-label="음성으로 묻기" onClick={listen} className="text-[#F3F4F6]">
                    <Mic aria-hidden size={22} strokeWidth={1.5} />
                  </button>
                  <button type="submit" aria-label="보내기" disabled={busy || (!draft.trim() && !shot)} className="text-[#F3F4F6] disabled:opacity-35">
                    <ArrowUp aria-hidden size={22} strokeWidth={1.5} />
                  </button>
                </div>
              </form>
              {shot ? <p className="mt-4 text-[12px] text-[#9CA3AF]">사진이 첨부됐어요</p> : null}
              {latest ? (
                <div className="mt-10 w-full max-w-[420px]">
                  <p className="whitespace-pre-wrap text-[16px] leading-[1.65] font-medium text-[#F3F4F6]">{latest.text}</p>
                  {chips.length ? (
                    <div className="mt-5 flex flex-wrap gap-2">
                      {chips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => void send(chip)}
                          className="rounded-full bg-[rgba(243,244,246,0.08)] px-3 py-1 text-[13px] font-medium text-[rgba(243,244,246,0.8)]"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {latest.actionCard ? (
                    <div className="mt-5">
                      <a href={latest.actionCard.url} target="_blank" rel="noopener noreferrer" className="text-[15px] font-medium text-[#2DD4BF]">
                        → {latest.actionCard.ctaLabel || latest.actionCard.title}
                      </a>
                      <p className="mt-1 text-[12px] leading-snug text-[#9CA3AF]">{latest.actionCard.disclosureText}</p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          {planOpen ? (
            <div className="fixed inset-0 z-[90] flex items-end bg-black/50" onClick={() => setPlanOpen(false)}>
              <div
                className="flex w-full flex-col bg-[#07090E] px-6 pt-8 pb-[max(28px,env(safe-area-inset-bottom))]"
                onClick={(event) => event.stopPropagation()}
              >
                <Link href="/pricing" className="py-3 text-[18px] font-semibold text-[#2DD4BF]" onClick={() => setPlanOpen(false)}>
                  {price(PLUS_PRICE)} 플러스
                </Link>
                <Link href="/pricing" className="py-3 text-[18px] font-semibold text-[#10B981]" onClick={() => setPlanOpen(false)}>
                  {price(TOGETHER_PRICE)} 투게더 무제한
                </Link>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
