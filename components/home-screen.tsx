"use client";

import { Camera, ChevronRight, Gift, Mic, Search, Ticket, Utensils, Volume2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AdviceChat } from "@/components/advice-chat";
import { AppShell } from "@/components/app-shell";
import { TabBar } from "@/components/tab-bar";
import { AdBanner as AdBannerSlot } from "@/components/ad-banner";
import { InterstitialAdModal } from "@/components/ads/InterstitialAdModal";
import { RewardedAdModal } from "@/components/ads/RewardedAdModal";
import { InAppCameraModal, type CapturedPhoto } from "@/components/InAppCameraModal";
import { QuotaModal } from "@/components/billing-modals";
import { ListenStage } from "@/components/listen-stage";
import { ResultPanel } from "@/components/result-panel";
import { RollingHint } from "@/components/rolling-hint";
import { useServerPlan } from "@/components/use-server-plan";
import { clearBegPhoto, rememberBegPhoto } from "@/lib/beg-photo";
import { useDahaeStack } from "@/lib/dahae-history";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import { WELCOME_LINE, WELCOME_SPEECH } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { loadKakao, shareKakaoFeed } from "@/lib/kakao";
import { emptyPlanSnapshot, planSnapshot, subscribePlan } from "@/lib/local-store";
import { isAdFreeExempt } from "@/lib/ad-free";
import { adFreeLeft, noteAdFreeSpend, refreshAccount, restoreAdFreeSpend } from "@/lib/remain";
import { readPendingShare, sharedText } from "@/lib/share-client";
import { playListenEnd, playListenStart } from "@/lib/cues";
import { canListen, createRecognition, speak, speechErrorMessage, stopSpeaking, type SpeechRec } from "@/lib/speech";
import type { Intent, SolveResult } from "@/lib/types";

type Status = "idle" | "listening" | "loading";

type SubmitInput = {
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  hintIntent?: Intent;
  withLocation?: boolean;
};

const CARD_SHADOW = "0 14px 32px -18px rgba(31,41,55,0.28), 0 2px 8px rgba(31,41,55,0.04)";
const PRESS = "ring-1 ring-inset ring-white/30 transition-all duration-150 active:scale-[0.96]";
const BEAD =
  "grid place-items-center rounded-full bg-white/15 shadow-[inset_0_2px_4px_rgba(255,255,255,0.55),inset_0_-5px_8px_rgba(0,0,0,0.28)] ring-1 ring-inset ring-white/35 backdrop-blur-md";
const CAPSULE = "w-full overflow-hidden rounded-full bg-white/15 px-2.5 py-1 text-center text-[0.68rem] font-semibold backdrop-blur-sm";
const VOICE_EXAMPLES = [
  "예) 이상한 문자 왔는데 사기일까?",
  "예) 내 보험금 청구할 수 있는지 알려줘",
  "예) 혜택 좋은 신용카드 추천해 줘",
  "예) 자동차보험 만기인데 어디가 쌀까?",
  "예) 정수기 렌탈 약정 끝났는데 바꿔볼까?",
  "예) 눈 건조한데 인공눈물·영양제 추천해 줘",
] as const;
const PHOTO_EXAMPLES = [
  "예) 냉장고 재료 요리 추천",
  "예) 병원 영수증 찍고 실비 청구 확인",
  "예) 보험 증권 찍고 내 보장 점검하기",
  "예) 영양제·점안액 찍고 최저가 비교",
  "예) 자동차보험 안내문 찍고 보험료 비교",
  "예) 마트 상품 찍고 쿠팡 가격 바로 비교",
] as const;
const GLOSS =
  "shadow-[inset_0_2px_6px_rgba(255,255,255,0.45),inset_0_-8px_16px_rgba(0,0,0,0.45),0_20px_35px_-10px_rgba(15,23,42,0.45)]";

type PartnerNotice = { id: string; title: string; body: string };

export function HomeScreen() {
  useServerPlan();
  const planRaw = useSyncExternalStore(subscribePlan, planSnapshot, emptyPlanSnapshot);
  const plan = JSON.parse(planRaw) as { active: boolean };
  const [status, setStatus] = useState<Status>("idle");
  const [liveText, setLiveText] = useState("");
  const [result, setResult] = useState<SolveResult | null>(null);
  const [error, setError] = useState("");
  const [textOpen, setTextOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!textOpen) return;
    composerRef.current?.scrollIntoView({ block: "end" });
  }, [textOpen]);
  const [helper, setHelper] = useState("");
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [offerGift, setOfferGift] = useState(false);
  const [canReward, setCanReward] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [notices, setNotices] = useState<PartnerNotice[]>([]);
  const [begOpen, setBegOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<"ask" | "beg" | null>(null);
  const [listenCue, setListenCue] = useState("지금 말씀해 주세요");
  const [lastQuery, setLastQuery] = useState<SubmitInput | null>(null);
  const recognitionRef = useRef<SpeechRec | null>(null);
  const hintRef = useRef<Intent | undefined>(undefined);
  const decorateRef = useRef<((spoken: string) => string) | undefined>(undefined);
  const photoTextRef = useRef<string | undefined>(undefined);
  const photoHintRef = useRef<Intent | undefined>(undefined);
  const inflight = useRef(false);
  const listenSession = useRef(0);
  const endCueArmed = useRef(false);
  const submitRef = useRef<(input: SubmitInput) => Promise<void>>(async () => {});
  const interstitialOpenRef = useRef(false);
  const heldResultRef = useRef<SolveResult | null>(null);
  const [interstitialOpen, setInterstitialOpen] = useState(false);
  const [shareToast, setShareToast] = useState("");
  const [exitHint, setExitHint] = useState("");
  const shareToastTimer = useRef(0);

  function showAnswer(answer: SolveResult) {
    if (interstitialOpenRef.current) {
      heldResultRef.current = answer;
      return;
    }
    setResult(answer);
    setStatus("idle");
    speak(answer.summarySpeech);
  }

  function closeInterstitial() {
    interstitialOpenRef.current = false;
    setInterstitialOpen(false);
    const held = heldResultRef.current;
    heldResultRef.current = null;
    if (!held) return;
    setResult(held);
    setStatus("idle");
    speak(held.summarySpeech);
  }

  async function submit(input: SubmitInput) {
    if (inflight.current) return;
    inflight.current = true;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    stopSpeaking();
    setError("");
    setHelper("");
    setResult(null);
    heldResultRef.current = null;
    const inputExempt = isAdFreeExempt({ hint: input.hintIntent, text: input.text });
    const outOfFree = !plan.active && adFreeLeft() <= 0;
    const spent = !plan.active && !inputExempt && !outOfFree;
    if (spent) noteAdFreeSpend();
    interstitialOpenRef.current = false;
    setInterstitialOpen(false);
    setStatus("loading");
    setLastQuery(input);
    if (input.imageBase64) rememberBegPhoto(input.imageBase64, input.imageMimeType || "image/jpeg");
    else clearBegPhoto();
    try {
      let lat: number | undefined;
      let lng: number | undefined;
      const wantsPlace = Boolean(input.withLocation) || /약국|병원|응급실/.test(input.text || "");
      if (wantsPlace && !input.imageBase64) {
        try {
          const position = await getCurrentPosition();
          lat = position.lat;
          lng = position.lng;
        } catch {
          lat = undefined;
        }
      }
      const answer = await requestSolve({
        text: input.text,
        imageBase64: input.imageBase64,
        imageMimeType: input.imageMimeType,
        lat,
        lng,
        hintIntent: input.hintIntent,
      });
      const resultExempt = isAdFreeExempt({
        hint: input.hintIntent,
        text: input.text,
        intent: answer.intent,
      });
      if (spent && resultExempt) restoreAdFreeSpend();
      if (outOfFree && !resultExempt) {
        interstitialOpenRef.current = true;
        setInterstitialOpen(true);
      }
      showAnswer(answer);
    } catch (caught) {
      if (spent) restoreAdFreeSpend();
      interstitialOpenRef.current = false;
      setInterstitialOpen(false);
      heldResultRef.current = null;
      setStatus("idle");
      setError(caught instanceof Error ? caught.message : "지금 답변을 만들지 못했어요.");
      const gift = caught instanceof SolveError && caught.code === "QUOTA" && caught.offerGift === true;
      setOfferGift(gift);
      setCanReward(caught instanceof SolveError && caught.canReward === true);
      if (gift) setQuotaOpen(true);
    } finally {
      inflight.current = false;
      setStatus("idle");
      void refreshAccount();
    }
  }

  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    void loadKakao().catch(() => {});
    const boot = window.setTimeout(() => {
      void (async () => {
        const shared = await readPendingShare();
        if (!shared) return;
        const text = sharedText(shared);
        if (!text && !shared.imageBase64) return;
        await submitRef.current({
          text: text || "공유된 사진을 쉽게 풀어 줘",
          imageBase64: shared.imageBase64,
          imageMimeType: shared.imageMimeType,
          hintIntent: shared.text?.trim() || shared.url?.trim() ? "SCAM_CHECK" : undefined,
        });
      })();
      void (async () => {
        const response = await fetch(`/api/alerts?deviceId=${encodeURIComponent(getDeviceId())}`);
        if (!response.ok) return;
        const data = (await response.json()) as { alerts?: PartnerNotice[] };
        if (!data.alerts?.length) return;
        setNotices(data.alerts);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification("다해줘", { body: data.alerts[0]?.body });
        }
      })();
    }, 0);
    return () => {
      window.clearTimeout(boot);
      recognitionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  function finishListenCue() {
    if (!endCueArmed.current) return;
    endCueArmed.current = false;
    playListenEnd();
  }

  function startListening(hint?: Intent, options?: { cue?: string; decorate?: (spoken: string) => string }) {
    if (status === "listening" && recognitionRef.current) return;
    setError("");
    setResult(null);
    hintRef.current = hint;
    decorateRef.current = options?.decorate;
    setListenCue(options?.cue || "지금 말씀해 주세요");
    const recognition = createRecognition();
    if (!recognition || !canListen()) {
      setTextOpen(true);
      setHelper(options?.cue || "이 브라우저는 음성 인식을 지원하지 않아요. 글로 적어 주세요.");
      return;
    }
    const session = listenSession.current + 1;
    listenSession.current = session;
    endCueArmed.current = false;
    recognitionRef.current?.abort();
    recognitionRef.current = recognition;
    setLiveText("");
    setStatus("listening");
    recognition.onresult = (event) => {
      if (session !== listenSession.current) return;
      let finalText = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index]?.[0]?.transcript ?? "";
        if (event.results[index]?.isFinal) finalText += piece;
        else interim += piece;
      }
      setLiveText(finalText || interim);
      if (finalText.trim()) {
        const spoken = finalText.trim();
        const text = decorateRef.current ? decorateRef.current(spoken) : spoken;
        void submit({ text, hintIntent: hintRef.current });
      }
    };
    recognition.onerror = (event) => {
      if (session !== listenSession.current) return;
      setStatus("idle");
      setError(speechErrorMessage(event.error));
      if (event.error === "not-allowed" || event.error === "audio-capture") setTextOpen(true);
    };
    recognition.onend = () => {
      if (session !== listenSession.current) return;
      finishListenCue();
      setStatus((current) => (current === "listening" ? "idle" : current));
    };
    try {
      recognition.start();
      endCueArmed.current = true;
      playListenStart();
    } catch {
      setStatus("idle");
      setError("음성 인식을 시작하지 못했어요. 다시 눌러 주세요.");
    }
  }

  function stopListening() {
    finishListenCue();
    recognitionRef.current?.stop();
    setStatus("idle");
  }

  function openCamera(mode: "ask" | "beg") {
    setBegOpen(false);
    photoTextRef.current = mode === "beg" ? "이 상품 사진이야. 사달라고 조르기" : undefined;
    photoHintRef.current = mode === "beg" ? "SOCIAL_REQUEST" : undefined;
    setCameraMode(mode);
  }

  function closeCamera() {
    photoTextRef.current = undefined;
    photoHintRef.current = undefined;
    setCameraMode(null);
  }

  function onCaptured(photo: CapturedPhoto) {
    const text = photoTextRef.current;
    const hintIntent = photoHintRef.current;
    photoTextRef.current = undefined;
    photoHintRef.current = undefined;
    setCameraMode(null);
    void submit({ text, imageBase64: photo.base64, imageMimeType: photo.mimeType, hintIntent });
  }

  function begFood() {
    setBegOpen(false);
    void shareKakaoFeed({
      itemName: "맛있는 거",
      type: "food",
      message: "맛있는 거랑 기프티콘 하나만 부탁해요.",
    }).then((channel) => {
      if (channel === "copy") showShareToast();
    });
  }

  function showShareToast() {
    setShareToast("조르기 카드와 메시지가 복사되었어요! 카카오톡 대화창에 붙여넣기 하세요");
    window.clearTimeout(shareToastTimer.current);
    shareToastTimer.current = window.setTimeout(() => setShareToast(""), 3400);
  }

  function begPass() {
    setBegOpen(false);
    setQuotaOpen(false);
    void shareKakaoFeed({
      itemName: "다해줘 이용권",
      type: "pass",
      message: "가족·친구에게 다해줘 이용권을 부탁해요.",
    }).then((channel) => {
      if (channel === "copy") showShareToast();
    });
  }

  const backLayers: string[] = [];
  if (result && status !== "listening") backLayers.push("result");
  if (status === "listening") backLayers.push("listen");
  if (textOpen && status === "idle" && !result) backLayers.push("text");
  if (begOpen) backLayers.push("beg");
  if (cameraMode) backLayers.push("camera");
  useDahaeStack(
    backLayers,
    (id) => {
      if (id === "camera") closeCamera();
      else if (id === "beg") setBegOpen(false);
      else if (id === "text") {
        setTextOpen(false);
        setHelper("");
        decorateRef.current = undefined;
        hintRef.current = undefined;
      } else if (id === "listen") stopListening();
      else if (id === "result") setResult(null);
    },
    () => {
      setExitHint("뒤로 가기를 한 번 더 누르면 종료됩니다");
      window.clearTimeout(shareToastTimer.current);
      shareToastTimer.current = window.setTimeout(() => setExitHint(""), 2500);
    },
  );

  const showGreeting = status === "idle" && !result;

  return (
    <AppShell
      accessory={
        showGreeting ? (
          <div className="flex items-center gap-2 px-0.5">
            <p className="min-w-0 flex-1 truncate text-[17px] font-bold tracking-[-0.03em] text-[#1F2937]">{WELCOME_LINE}</p>
            <button
              type="button"
              aria-label="소리로 듣기"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#E7F3EC] text-[#1B4332]"
              onClick={() => speak(WELCOME_SPEECH)}
            >
              <Volume2 size={18} strokeWidth={2.4} />
            </button>
          </div>
        ) : null
      }
    >
      {cameraMode ? <InAppCameraModal onClose={closeCamera} onCapture={onCaptured} /> : null}
      <div className="flex h-0 min-h-0 flex-1 basis-0 flex-col">
      {notices[0] ? (
        <div role="alert" className="mx-5 mt-2 rounded-2xl bg-[#fff1f2] px-4 py-3 font-bold text-[var(--danger)]">
          <p>{notices[0].title}</p>
          <p className="mt-1 font-medium">{notices[0].body}</p>
        </div>
      ) : null}
      {result ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <ResultPanel
          result={result}
          onClose={() => setResult(null)}
          onListenAgain={() => {
            setResult(null);
            startListening(lastQuery?.hintIntent);
          }}
          onSearchNearby={() =>
            void submit({
              text: lastQuery?.text || "지금 문 연 약국 찾아줘",
              hintIntent: lastQuery?.hintIntent || "PHARMACY_SEARCH",
              withLocation: true,
            })
          }
          onOpenCamera={() => openCamera("ask")}
        />
        </div>
      ) : status === "loading" ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-6 text-center" role="status">
          <span className="listening-dot inline-block h-6 w-6 rounded-full bg-[#1B4332]" />
          <p className="text-[1.45rem] font-black">살펴보고 있어요</p>
          <p className="font-medium">잠시만 기다려 주세요</p>
        </div>
      ) : status === "listening" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <ListenStage text={liveText} placeholder={listenCue} onStop={stopListening} />
        </div>
      ) : (
        <main className="flex min-h-0 flex-1 basis-0 flex-col gap-3 overflow-y-auto px-[20px] pt-1 pb-1">
          {error ? (
            <div role="alert" className="mb-2 rounded-2xl bg-[#fff1f2] px-4 py-3 font-bold text-[var(--danger)]">
              <p>{error}</p>
              {offerGift ? (
                <button type="button" className="mt-2 min-h-11 underline" onClick={() => setQuotaOpen(true)}>
                  이용권 안내 다시 보기
                </button>
              ) : null}
            </div>
          ) : null}
          {helper && !textOpen ? (
            <p role="status" className="mb-2 rounded-2xl bg-white px-4 py-3 font-bold text-[#1B4332]" style={{ boxShadow: CARD_SHADOW }}>
              {helper}
            </p>
          ) : null}
          {textOpen ? (
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => startListening()}
                className={`${PRESS} flex h-full min-h-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[22px] px-2 py-2 text-white bg-[radial-gradient(circle_at_30%_25%,#3B7A5E_0%,#1B4332_55%,#0D241A_100%)]`}
              >
                <span className={`${BEAD} h-9 w-9`}>
                  <Mic size={18} className="text-white" strokeWidth={2.3} aria-hidden />
                </span>
                <span className="text-center text-[14px] leading-tight font-black tracking-[-0.04em]">말로 묻기</span>
              </button>
              <button
                type="button"
                onClick={() => openCamera("ask")}
                className={`${PRESS} ${GLOSS} flex h-full min-h-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[22px] bg-[radial-gradient(circle_at_25%_20%,#475569_0%,#1E293B_60%,#0F172A_100%)] px-2 py-2 text-white`}
              >
                <span className={`${BEAD} h-9 w-9`}>
                  <Camera size={17} className="text-white" strokeWidth={2.3} aria-hidden />
                </span>
                <span className="text-center text-[14px] leading-tight font-black tracking-[-0.04em]">
                  사진 찍어
                  <br />
                  묻기
                </span>
              </button>
            </div>
          ) : (
          <div className="grid h-full min-h-[210px] flex-1 grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => startListening()}
                className={`${PRESS} relative flex h-full min-h-[210px] flex-col items-center justify-between overflow-hidden rounded-[32px] px-3 pt-5 pb-3.5 text-white bg-[radial-gradient(circle_at_30%_25%,#3B7A5E_0%,#1B4332_55%,#0D241A_100%)] shadow-[inset_0_2px_6px_rgba(255,255,255,0.45),inset_0_-8px_16px_rgba(0,0,0,0.45),0_20px_35px_-10px_rgba(27,67,50,0.5)]`}
              >
                <span aria-hidden className="pointer-events-none absolute inset-x-6 top-2 h-8 rounded-full bg-white/25 blur-md" />
                <span className={`${BEAD} relative h-[56px] w-[56px]`}>
                  <Mic size={28} className="text-white" strokeWidth={2.3} aria-hidden />
                </span>
                <span className="relative text-center text-[clamp(16px,1rem,18px)] leading-tight font-black tracking-[-0.04em]">말로 묻기</span>
                <span className={`${CAPSULE} relative flex min-h-[2.35rem] items-center justify-center leading-tight`}>
                  <RollingHint hints={VOICE_EXAMPLES} wrap />
                </span>
              </button>
              <button
                type="button"
                onClick={() => openCamera("ask")}
                className={`${PRESS} ${GLOSS} relative flex h-full min-h-[210px] flex-col items-center justify-between overflow-hidden rounded-[32px] bg-[radial-gradient(circle_at_25%_20%,#475569_0%,#1E293B_60%,#0F172A_100%)] px-3 pt-5 pb-3.5 text-white`}
              >
                <span aria-hidden className="pointer-events-none absolute inset-x-6 top-2 h-8 rounded-full bg-white/20 blur-md" />
                <span className={`${BEAD} relative h-[56px] w-[56px]`}>
                  <Camera size={26} className="text-white" strokeWidth={2.3} aria-hidden />
                </span>
                <span className="relative text-center text-[clamp(16px,1rem,18px)] leading-tight font-black tracking-[-0.04em]">
                  <span className="block whitespace-nowrap">사진 찍어</span>
                  묻기
                </span>
                <span className={`${CAPSULE} relative flex min-h-[2.35rem] items-center justify-center leading-tight`}>
                  <RollingHint hints={PHOTO_EXAMPLES} wrap />
                </span>
              </button>
            </div>
          )}
          <div className="flex shrink-0 flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setBegOpen(true)}
              className={`${PRESS} flex h-auto min-h-[88px] w-full items-center gap-3 rounded-[24px] bg-[radial-gradient(circle_at_25%_20%,#FCD34D_0%,#F59E0B_55%,#B45309_100%)] px-4 py-3 text-left text-[#3F2A12] shadow-[inset_0_2px_6px_rgba(255,255,255,0.65),inset_0_-8px_16px_rgba(120,53,15,0.32),0_20px_35px_-10px_rgba(180,83,9,0.42)]`}
            >
              <span className={`${BEAD} h-[48px] w-[48px] shrink-0 bg-white/35`}>
                <Gift size={22} className="text-white drop-shadow-[0_1px_1px_rgba(92,42,8,0.55)]" strokeWidth={2.3} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-tight font-black tracking-[-0.03em] break-keep">가족·친구에게 조르기</span>
                <span className="mt-1 block text-[12px] leading-snug font-bold break-keep text-[#4A2C0A]">상품·맛집·이용권 카톡으로 바로 조르기</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-[#6B3E0C]" aria-hidden />
            </button>
          {textOpen ? (
            <form
              ref={composerRef}
              className="flex shrink-0 flex-col gap-3 rounded-[24px] bg-white p-3"
              style={{ boxShadow: CARD_SHADOW }}
              onSubmit={(event) => {
                event.preventDefault();
                const spoken = draft.trim();
                if (!spoken) return;
                const text = decorateRef.current ? decorateRef.current(spoken) : spoken;
                const hintIntent = hintRef.current;
                decorateRef.current = undefined;
                hintRef.current = undefined;
                void submit({ text, hintIntent });
              }}
            >
              {helper ? <p className="px-2 font-bold">{helper}</p> : null}
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="여기에 적거나 붙여넣으세요"
                className="min-h-[96px] w-full resize-none bg-transparent px-2 py-2 outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTextOpen(false);
                    setHelper("");
                    decorateRef.current = undefined;
                    hintRef.current = undefined;
                  }}
                  className="min-h-12 flex-1 rounded-2xl bg-[#F3F4F2] font-bold text-[#1F2937]"
                >
                  닫기
                </button>
                <button type="submit" disabled={!draft.trim()} className="min-h-12 flex-[1.4] rounded-2xl bg-[#1B4332] font-black text-white disabled:opacity-40">
                  물어보기
                </button>
              </div>
            </form>
          ) : (
              <button
                type="button"
                onClick={() => {
                  setTextOpen(true);
                  setHelper("");
                  decorateRef.current = undefined;
                  hintRef.current = undefined;
                }}
                className="flex h-auto min-h-11 w-full items-center gap-2.5 rounded-full bg-white px-4 py-2 text-left"
                style={{ boxShadow: CARD_SHADOW }}
              >
                <Search size={18} className="shrink-0 text-[#1B4332]" aria-hidden />
                <span className="text-[15px] leading-tight font-semibold break-keep text-[#6B7280]">직접 글씨 입력</span>
              </button>
            )}
          </div>
        </main>
      )}
      </div>
      {plan.active || result || status !== "idle" ? null : (
        <div className="px-5 pb-2">
          <AdBannerSlot />
        </div>
      )}
      <AdviceChat visible={status === "idle" && !result && !cameraMode && !textOpen} />
      <TabBar />
      {begOpen ? (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="beg-title"
          onClick={() => setBegOpen(false)}
        >
          <div
            className="flex w-full max-w-lg flex-col gap-2.5 rounded-[28px] bg-[#F7F8F6] p-4"
            style={{ boxShadow: "0 24px 60px -24px rgba(31,41,55,0.5)" }}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="beg-title" className="px-1 pt-1 text-[1.28rem] font-black tracking-[-0.03em] text-[#1F2937]">
              가족·친구에게 조르기
            </h2>
            <p className="px-1 pb-1 text-[0.9rem] font-medium text-[#6B7280]">무엇을 부탁할까요?</p>
            {(
              [
                ["photo", "사진 찍어 상품 조르기", Camera, "bg-[#E7F3EC] text-[#1B4332]"],
                ["place", "맛있는 거·기프티콘 조르기", Utensils, "bg-[#FFF1D6] text-[#8A6420]"],
                ["pass", "카카오톡으로 조르기 카드 보내기", Ticket, "bg-[#F6E7C4] text-[#8A6420]"],
              ] as const
            ).map(([id, label, Icon, tint], index) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === "photo") openCamera("beg");
                  if (id === "place") begFood();
                  if (id === "pass") begPass();
                }}
                className="flex items-center gap-3 rounded-[20px] bg-white px-4 py-3.5 text-left"
                style={{ boxShadow: CARD_SHADOW }}
              >
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${tint}`}>
                  <Icon size={18} strokeWidth={2.3} aria-hidden />
                </span>
                <span className="text-[0.95rem] leading-tight font-black tracking-tight">
                  {["①", "②", "③"][index]} {label}
                </span>
              </button>
            ))}
            <button type="button" onClick={() => setBegOpen(false)} className="min-h-11 font-bold text-[#1B4332]">
              닫기
            </button>
          </div>
        </div>
      ) : null}
      <QuotaModal
        open={quotaOpen}
        canReward={canReward}
        onClose={() => setQuotaOpen(false)}
        onReward={() => {
          setQuotaOpen(false);
          setRewardOpen(true);
        }}
        onSharePass={begPass}
      />
      {exitHint ? (
        <p
          role="status"
          className="fixed top-[calc(env(safe-area-inset-top)+6.4rem)] left-1/2 z-[90] w-[min(22rem,calc(100%-2.5rem))] -translate-x-1/2 rounded-2xl bg-[#1F2937] px-4 py-3 text-center text-[14px] leading-snug font-bold text-white shadow-[0_16px_36px_-16px_rgba(31,41,55,0.7)]"
        >
          {exitHint}
        </p>
      ) : null}
      {shareToast ? (
        <p
          role="status"
          className="fixed bottom-[5.6rem] left-1/2 z-[90] w-[min(22rem,calc(100%-2.5rem))] -translate-x-1/2 rounded-2xl bg-[#1F2937] px-4 py-3 text-center text-[14px] leading-snug font-bold text-white shadow-[0_16px_36px_-16px_rgba(31,41,55,0.7)]"
        >
          {shareToast}
        </p>
      ) : null}
      {interstitialOpen ? <InterstitialAdModal onClose={closeInterstitial} /> : null}
      {rewardOpen ? (
        <RewardedAdModal
          onClose={() => setRewardOpen(false)}
          onGranted={(message) => {
            setHelper(message);
            setError("");
            setQuotaOpen(false);
            void refreshAccount();
          }}
        />
      ) : null}
    </AppShell>
  );
}
