"use client";

import { ArrowUp, Camera, Mic, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import { useDahaeStack } from "@/lib/dahae-history";
import { readPendingShare, sharedText } from "@/lib/share-client";
import { getDeviceId } from "@/lib/device";
import { PLUS_MONTHLY_LIMIT, PLUS_ORDER_NAME, PLUS_PRICE, TOGETHER_MONTHLY_LIMIT, TOGETHER_ORDER_NAME, TOGETHER_PRICE, UNLIMITED_ORDER_NAME, UNLIMITED_PRICE } from "@/lib/constants";
import { coupangPartnersUrl } from "@/lib/coupang";
import { placeLabel, spokenArea } from "@/lib/geo";
import { loadKakao, shareKakaoFeed } from "@/lib/kakao";
import { emptyRemainSnapshot, refreshAccount, remainSnapshot, subscribeRemain } from "@/lib/remain";
import { speechErrorMessage, type SpeechRec } from "@/lib/speech";
import type { AdviceActionCard, AdviceLocation, ChatTurn } from "@/lib/types";
import { TossCheckout, type CheckoutPlan } from "@/components/toss-checkout";

const ORB_HINT = "무엇이든 물어보거나\n보여주세요";
const COUPANG_DISCLOSURE = "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";

const SUBSCRIPTIONS: CheckoutPlan[] = [
  { id: "plus", amount: PLUS_PRICE, orderName: PLUS_ORDER_NAME, label: "플러스" },
  { id: "together", amount: TOGETHER_PRICE, orderName: TOGETHER_ORDER_NAME, label: "투게더" },
  { id: "unlimited", amount: UNLIMITED_PRICE, orderName: UNLIMITED_ORDER_NAME, label: "투게더 무제한" },
];

const PLAN_DETAIL: Record<CheckoutPlan["id"], string> = {
  plus: `1인 · 월 ${PLUS_MONTHLY_LIMIT.toLocaleString("ko-KR")}회 · 광고 제거`,
  together: `2인 · 월 ${TOGETHER_MONTHLY_LIMIT.toLocaleString("ko-KR")}회 · 광고 제거`,
  unlimited: "2인 · 횟수 제한 없는 완전 무제한 · 광고 제거",
};

type Shot = { base64: string; mimeType: string };

type Shop = { query: string; url: string; disclosureText: string; photo?: Shot };

type Bubble = {
  role: "user" | "assistant";
  text: string;
  quickReplies?: string[];
  actionCard?: AdviceActionCard;
  shop?: Shop;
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

function shopFor(spoken: string, image: Shot | null, reply: Bubble): Shop | undefined {
  const asked = /구매|최저가|사\s*줘|조르|쇼핑|장바구니/.test(spoken);
  const medical = /약|효능|처방|각인|응급실|약국/.test(reply.text);
  const coupang = reply.actionCard?.category === "coupang" ? reply.actionCard : undefined;
  const productPhoto = Boolean(image) && !medical;
  if (!coupang && !asked && !productPhoto) return undefined;
  const query = (coupang?.query || spoken).trim() || "상품";
  return {
    query,
    url: coupang?.url || coupangPartnersUrl(query),
    disclosureText: coupang?.disclosureText || COUPANG_DISCLOSURE,
    photo: image ?? undefined,
  };
}

export function AdviceChat() {
  const remain = useSyncExternalStore(subscribeRemain, remainSnapshot, emptyRemainSnapshot);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [shot, setShot] = useState<Shot | null>(null);
  const [place, setPlace] = useState<AdviceLocation | null>(null);
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [planOpen, setPlanOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<CheckoutPlan>(SUBSCRIPTIONS[0]);
  const payRef = useRef<(plan: CheckoutPlan) => Promise<void>>(async () => {});
  const bindPay = useCallback((pay: (plan: CheckoutPlan) => Promise<void>) => {
    payRef.current = pay;
  }, []);
  const [exitHint, setExitHint] = useState("");
  const [notice, setNotice] = useState("");
  const [hearing, setHearing] = useState(false);
  const [heard, setHeard] = useState("");
  const [voiceNote, setVoiceNote] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState(false);
  const [regionDraft, setRegionDraft] = useState("");
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const locating = useRef<Promise<AdviceLocation | null> | null>(null);
  const manual = useRef(false);
  const placeRef = useRef<AdviceLocation | null>(null);
  const exitTimer = useRef(0);
  const sendRef = useRef<(raw: string, imageOverride?: Shot | null) => Promise<void>>(async () => {});
  placeRef.current = place;
  useDahaeStack([], () => {}, () => {
    setExitHint("뒤로 가기를 한 번 더 누르면 종료됩니다");
    window.clearTimeout(exitTimer.current);
    exitTimer.current = window.setTimeout(() => setExitHint(""), 2500);
  });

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
    void locate();
    void refreshAccount();
    void loadKakao().catch(() => {});
    const boot = window.setTimeout(() => {
      void (async () => {
        const shared = await readPendingShare();
        if (!shared) return;
        const text = sharedText(shared);
        if (!text && !shared.imageBase64) return;
        const image = shared.imageBase64
          ? { base64: shared.imageBase64, mimeType: shared.imageMimeType || "image/jpeg" }
          : null;
        await sendRef.current(text || "공유된 사진을 쉽게 풀어 줘", image);
      })();
      void (async () => {
        const response = await fetch(`/api/alerts?deviceId=${encodeURIComponent(getDeviceId())}`);
        if (!response.ok) return;
        const data = (await response.json()) as { alerts?: { title?: string; body?: string }[] };
        const first = data.alerts?.[0];
        if (!first) return;
        setNotice([first.title, first.body].filter(Boolean).join(" "));
      })();
    }, 0);
    return () => {
      window.clearTimeout(boot);
      recRef.current?.abort();
      window.clearTimeout(exitTimer.current);
    };
  }, []);

  useEffect(() => {
    if (remain === "광고 보고 무제한") setPlanOpen(true);
  }, [remain]);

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
    setHearing(false);
    setHeard("");
    setVoiceNote("");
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

  function releaseMic() {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.stop();
    } catch {
      try {
        rec.abort();
      } catch {
        // 이미 끝난 인식은 그대로 둔다.
      }
    }
  }

  function listen() {
    setCameraOpen(false);
    if (recRef.current) {
      releaseMic();
      setHearing(false);
      return;
    }
    const host = window as Window & {
      SpeechRecognition?: new () => SpeechRec;
      webkitSpeechRecognition?: new () => SpeechRec;
    };
    const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
    if (!Ctor) {
      setHearing(false);
      setVoiceNote("음성 권한을 허용해 주세요");
      return;
    }
    const recognition = new Ctor();
    recognition.lang = "ko-KR";
    recognition.interimResults = true;
    recognition.continuous = false;
    let spoken = "";
    let blocked = false;
    recRef.current = recognition;
    setVoiceNote("");
    setHeard("");
    setHearing(true);
    recognition.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index]?.[0]?.transcript ?? "";
        if (event.results[index]?.isFinal) finalText += piece;
        else interim += piece;
      }
      spoken = (finalText || interim).trim();
      setHeard(spoken);
    };
    recognition.onerror = (event) => {
      blocked = true;
      if (recRef.current === recognition) recRef.current = null;
      setHearing(false);
      setHeard("");
      const denied = event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture";
      setVoiceNote(denied ? "음성 권한을 허용해 주세요" : speechErrorMessage(event.error));
    };
    recognition.onend = () => {
      if (recRef.current === recognition) recRef.current = null;
      setHearing(false);
      const text = spoken.trim();
      setHeard("");
      if (!blocked && text) void send(text);
    };
    try {
      recognition.start();
    } catch {
      recRef.current = null;
      setHearing(false);
      setVoiceNote("음성 권한을 허용해 주세요");
    }
  }

  async function send(raw: string, imageOverride?: Shot | null) {
    const spoken = raw.trim();
    const image = imageOverride === undefined ? shot : imageOverride;
    if ((!spoken && !image) || busy) return;
    releaseMic();
    setHearing(false);
    setHeard("");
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
      const reply = adviceReply(result);
      reply.shop = shopFor(spoken, image, reply);
      setMessages((current) => [...current, reply]);
    } catch (error) {
      const quota = error instanceof SolveError && error.code === "QUOTA" ? error.message : "";
      if (quota) setPlanOpen(true);
      setMessages((current) => [
        ...current,
        { role: "assistant", text: quota || "말씀을 잠깐 놓쳤어요. 지역이나 찾고 싶은 이름을 한 번만 더 적어 주실래요?" },
      ]);
    } finally {
      setBusy(false);
    }
  }

  sendRef.current = send;

  const latest = [...messages].reverse().find((message) => message.role === "assistant");
  const chips = latest && !busy ? (latest.quickReplies ?? []).slice(0, 3) : [];
  const guide = voiceNote || (hearing ? heard || "듣고 있어요..." : draft ? "" : ORB_HINT);
  const flat = "border-none bg-transparent shadow-none ring-0 outline-none focus:border-none focus:bg-transparent focus:shadow-none focus:ring-0 focus:outline-none focus-visible:outline-none";

  return (
    <>
        <main
          className="orba-hud fixed inset-0 z-[80] flex flex-col bg-[#07090E] pt-[env(safe-area-inset-top)] text-[#F3F4F6]"
          style={{ colorScheme: "dark", height: "var(--dahae-h, 100lvh)" }}
          aria-labelledby="advice-title"
        >
          <header className="flex h-[48px] shrink-0 items-center justify-between px-4">
            <div className="flex shrink-0 items-center gap-2">
              <span
                aria-hidden
                className="h-5 w-5 shrink-0 rounded-full bg-[radial-gradient(circle_at_32%_28%,#ffffff_0%,rgba(255,255,255,0)_28%),radial-gradient(circle_at_50%_54%,#99f6e4_0%,#2dd4bf_36%,#10b981_72%,transparent_82%)] shadow-[0_0_10px_2px_rgba(45,212,191,0.55)]"
              />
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
                  className={`w-28 text-[13px] font-medium text-[#2DD4BF] placeholder:text-[#2DD4BF]/70 ${flat}`}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRegionDraft(place?.label ?? "");
                    setEditingPlace(true);
                  }}
                  className={`whitespace-nowrap text-[13px] font-medium text-[#2DD4BF] ${flat}`}
                >
                  {place?.label || "지역 설정"}
                </button>
              )}
            </div>
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                className={`rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-white/90 outline-none focus:outline-none focus-visible:outline-none ring-0 focus:ring-0 shadow-none`}
              >
                {remain}
              </button>
              <button
                type="button"
                aria-label="대화 초기화"
                onClick={resetChat}
                className="ml-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white outline-none shadow-none ring-0 focus:outline-none focus-visible:outline-none focus:ring-0"
              >
                <Plus aria-hidden size={16} strokeWidth={2} />
              </button>
            </div>
          </header>
          {notice ? <p className="px-4 pb-1 text-[12px] leading-snug text-[#9CA3AF]">{notice}</p> : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col items-center justify-center px-6 py-8">
              <form
                className="relative h-[280px] w-[280px] shrink-0"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(draft);
                }}
              >
                <div aria-hidden className={`dahae-orb-halo pointer-events-none absolute -inset-10 rounded-full ${hearing ? "animate-orb-active" : busy ? "dahae-orb-fast" : ""}`} />
                <div aria-hidden className={`dahae-orb pointer-events-none absolute inset-0 rounded-full ${hearing ? "animate-orb-active" : busy ? "dahae-orb-fast" : ""}`} />
                <div className="pointer-events-none absolute inset-x-3 top-[16%] z-10 flex flex-col items-center">
                  <h1 id="advice-title" className="pl-[0.25em] text-base font-semibold tracking-[0.25em] text-white/95 drop-shadow-[0_2px_10px_rgba(4,12,10,0.75)]">
                    ORBA
                  </h1>
                  {guide ? (
                    <p className="mt-2 text-center text-[15px] leading-snug font-medium tracking-tight whitespace-pre-line break-keep text-white drop-shadow-[0_2px_12px_rgba(4,12,10,0.75)]">
                      {guide}
                    </p>
                  ) : null}
                </div>
                <textarea
                  ref={draftRef}
                  value={hearing ? "" : draft}
                  onChange={(event) => {
                    setVoiceNote("");
                    setDraft(event.target.value);
                  }}
                  rows={2}
                  aria-label="무엇이든 물어보거나 보여주세요"
                  placeholder=""
                  readOnly={hearing}
                  className={`absolute inset-x-3 top-[46%] z-10 h-[64px] resize-none text-center text-[15px] leading-snug font-medium tracking-tight whitespace-pre-line break-keep text-white drop-shadow-[0_2px_12px_rgba(4,12,10,0.75)] ${flat}`}
                />
                {cameraOpen ? (
                  <div className="absolute bottom-[4.6rem] left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-full bg-[rgba(7,9,14,0.72)] px-1.5 py-1 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => {
                        setCameraOpen(false);
                        cameraRef.current?.click();
                      }}
                      className={`rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap text-white ${flat}`}
                    >
                      📸 카메라 촬영
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraOpen(false);
                        albumRef.current?.click();
                      }}
                      className={`rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap text-white ${flat}`}
                    >
                      🖼️ 앨범 선택
                    </button>
                  </div>
                ) : null}
                <div className="absolute inset-x-0 bottom-7 z-10 flex items-center justify-center gap-5">
                  <input
                    ref={cameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(event) => {
                      onFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <input
                    ref={albumRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      onFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    aria-label="카메라 사진"
                    onClick={() => {
                      if (window.matchMedia("(pointer: coarse)").matches) {
                        setCameraOpen((open) => !open);
                        return;
                      }
                      setCameraOpen(false);
                      albumRef.current?.click();
                    }}
                    className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-105 ${flat}`}
                  >
                    <span className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(7,9,14,0.7)_0%,rgba(7,9,14,0.25)_55%,transparent_75%)] blur-[3px]" />
                    <Camera aria-hidden className="relative z-10 h-5 w-5 text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]" strokeWidth={2} />
                  </button>
                  <button type="button" aria-label="음성으로 묻기" onClick={listen} className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-105 ${hearing ? "animate-pulse" : ""} ${flat}`}>
                    <span className={`pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(7,9,14,0.7)_0%,rgba(7,9,14,0.25)_55%,transparent_75%)] blur-[3px] ${hearing ? "shadow-[0_0_18px_4px_rgba(103,232,249,0.8)]" : ""}`} />
                    <Mic aria-hidden className="relative z-10 h-5 w-5 text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]" strokeWidth={2} />
                  </button>
                  <button type="submit" aria-label="보내기" disabled={busy || (!draft.trim() && !shot)} className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-105 disabled:opacity-100 ${flat}`}>
                    <span className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(7,9,14,0.7)_0%,rgba(7,9,14,0.25)_55%,transparent_75%)] blur-[3px]" />
                    <ArrowUp aria-hidden className="relative z-10 h-5 w-5 text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]" strokeWidth={2} />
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
                  {latest.shop ? (
                    <div className="mt-5">
                      <a href={latest.shop.url} target="_blank" rel="noopener noreferrer" className="text-[15px] font-medium text-[#2DD4BF]">
                        → 쿠팡 최저가 보기
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          void shareKakaoFeed({
                            itemName: latest.shop?.query || "상품",
                            type: "item",
                            message: latest.shop?.query || "상품",
                            photo: latest.shop?.photo,
                          })
                        }
                        className="mt-2 block text-[15px] font-medium text-[#F3F4F6]"
                      >
                        💛 카카오톡 조르기
                      </button>
                      <p className="mt-2 text-[12px] leading-snug text-[#9CA3AF]">{latest.shop.disclosureText}</p>
                    </div>
                  ) : latest.actionCard ? (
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
                className="dahae-sheet flex max-h-[88%] w-full flex-col overflow-y-auto bg-[rgba(7,9,14,0.78)] px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] backdrop-blur-xl"
                onClick={(event) => event.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="plan-sheet-title"
              >
                <div className="flex items-center justify-between">
                  <h3 id="plan-sheet-title" className="text-[16px] font-semibold tracking-tight text-[#F3F4F6]">
                    ORBA
                  </h3>
                  <button type="button" aria-label="닫기" onClick={() => setPlanOpen(false)} className="text-[#9CA3AF]">
                    <X aria-hidden size={18} strokeWidth={1.5} />
                  </button>
                </div>
                <div className="mt-4 flex flex-col gap-2">
                  {SUBSCRIPTIONS.map((plan) => {
                    const picked = selectedPlan.id === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlan(plan)}
                        className={`rounded-2xl px-4 py-3 text-left ${picked ? "bg-[rgba(45,212,191,0.16)]" : "bg-[rgba(243,244,246,0.06)]"}`}
                      >
                        <p className="text-[15px] font-semibold text-[#F3F4F6]">{plan.label}</p>
                        <p className="mt-1 text-[18px] font-semibold text-[#2DD4BF]">월 {plan.amount.toLocaleString("ko-KR")}원</p>
                        <p className="mt-1 text-[12px] text-[#9CA3AF]">{PLAN_DETAIL[plan.id]}</p>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void payRef.current(selectedPlan)}
                  className="mt-4 rounded-full bg-[#2DD4BF] py-3 text-[16px] font-semibold text-[#07090E]"
                >
                  구독 결제하기
                </button>
                <TossCheckout
                  orderPrefix=""
                  successUrl="/pricing/success"
                  failUrl="/pricing/fail"
                  plans={SUBSCRIPTIONS}
                  buttonless
                  onPayRef={bindPay}
                />
              </div>
            </div>
          ) : null}
          {exitHint ? <p className="pb-[max(12px,env(safe-area-inset-bottom))] text-center text-[12px] text-[#9CA3AF]">{exitHint}</p> : null}
        </main>
    </>
  );
}
