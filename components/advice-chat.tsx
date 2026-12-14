"use client";

import { Plus, Settings, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import { useDahaeStack } from "@/lib/dahae-history";
import { readPendingShare, sharedText } from "@/lib/share-client";
import { getDeviceId } from "@/lib/device";
import { FREE_DAILY_LIMIT, type PaidPlan } from "@/lib/constants";
import { PLAN_CARDS, plansForAge } from "@/lib/plan-catalog";
import { shareAdviceResult } from "@/lib/kakao";
import { emptyPlanSnapshot, planSnapshot, subscribePlan } from "@/lib/local-store";
import { metalLabel } from "@/lib/gift-labels";
import { adFreeLeft, applyFreeRemaining, emptyRemainSnapshot, hydrateRemain, refreshAccount, remainSnapshot, subscribeRemain } from "@/lib/remain";
import { speechErrorMessage, type SpeechRec } from "@/lib/speech";
import type { AuthPending } from "@/lib/account";
import type { AdviceActionCard, AdviceLocation, ChatTurn } from "@/lib/types";
import { useAccount, useAuthResume } from "@/components/account-provider";
import { ProfileSheet } from "@/components/profile-sheet";
import { TossCheckout, type CheckoutPlan } from "@/components/toss-checkout";
import { ENABLE_INTERSTITIAL_AD, UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import { InterstitialAdModal } from "@/components/ads/InterstitialAdModal";
import { MinorConsent } from "@/components/minor-consent";
import { readUserProfile, restoreUserProfile, syncUserProfile, type UserProfile } from "@/lib/user-profile";
import { InAppCameraModal } from "@/components/InAppCameraModal";
import { AFFILIATE_DISCLOSURE, AI_REPORT_NOTE } from "@/lib/affiliate";
import { ResultActions } from "@/components/result-actions";

const PHOTO_PROMPT = "이 사진이 무엇인지 핵심만 바로 설명해주고, 상품이면 최저가와 구매 정보를 알려줘";

let listenCtx: AudioContext | null = null;

function listenContext(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!listenCtx || listenCtx.state === "closed") listenCtx = new Ctor();
  if (listenCtx.state === "suspended") void listenCtx.resume();
  return listenCtx;
}

function playListenCue(kind: "start" | "stop") {
  const ctx = listenContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = kind === "start" ? [523.25, 783.99] : [392, 261.63];
  notes.forEach((freq, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = now + index * 0.08;
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.16, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.12);
  });
}
const RISK_CLAUSE = /독소|위약금|손해배상|자동\s*갱신|원상\s*복구|면책|감액|실손\s*중복|실손의료비|좁은\s*담보|휴업|폐업|불리/;
const PLAN_FACE: Record<PaidPlan, { idle: string; active: string; price: string }> = {
  plus: {
    idle: "border-[1.5px] border-[#CD7F32]/65 bg-[#12161F]/90",
    active: "border-2 border-[#D98A3C] shadow-[0_0_20px_rgba(205,127,50,0.3)] bg-[#191718]",
    price: "text-[#E2A165]",
  },
  together: {
    idle: "border-[1.5px] border-[#CBD5E1]/70 bg-[#12161F]/90",
    active: "border-2 border-[#E2E8F0] shadow-[0_0_22px_rgba(203,213,225,0.3)] bg-[#161B24]",
    price: "text-[#E2E8F0]",
  },
  together_unlimited: {
    idle: "border-[1.5px] border-[#F5D061]/75 bg-[#131918]/95",
    active: "border-2 border-[#FDE047] shadow-[0_0_26px_rgba(245,208,97,0.35)] bg-[#1A1C16]",
    price: "text-[#F5D061]",
  },
};

type Shot = { base64: string; mimeType: string };
type Outbox = { photos: Shot[]; pdfBase64?: string };

type Shop = { query: string; photo?: Shot };

type Bubble = {
  role: "user" | "assistant";
  text: string;
  quickReplies?: string[];
  followUps?: string[];
  suggestDocument?: boolean;
  actionCard?: AdviceActionCard;
  shop?: Shop;
  lane?: "product" | "living" | "general";
  actionType?: "shopping" | "place" | "video" | "none";
  actionKeyword?: string;
  actionQuery?: string;
  secondaryType?: "shopping" | "place" | "none" | null;
  secondaryQuery?: string;
  affiliate?: { label: string; href: string; disclosure?: string; official?: boolean };
  affiliateOffers?: { label: string; href: string; disclosure?: string; official?: boolean }[];
  lockedPreview?: boolean;
  riskCount?: number;
  draftBasis?: string;
  draftDocument?: boolean;
  speech?: string;
  photo?: Shot;
  noteSaved?: boolean;
};

const DISCLOSURE_LINE = /일정액의 수수료를 제공받을 수 있습니다\.?/g;
const FILE_FOLLOW_UP = /사진|촬영|첨부|pdf|올려/i;

function wantsUploadedFile(text: string): boolean {
  return FILE_FOLLOW_UP.test(text);
}

function previewParts(text: string): { open: string; locked: string } {
  const marker = text.search(/\n\s*2[).]/);
  if (marker > 40) return { open: text.slice(0, marker).trim(), locked: text.slice(marker).trim() };
  return { open: text.slice(0, 320).trim(), locked: text.slice(320).trim() };
}

function plainAnswer(text: string) {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\*\*/g, "")
    .replace(DISCLOSURE_LINE, "")
    .replace(/(^|\n)\s*1\s*순위\s*[:：][^\n]*/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function dropFalseLink(text: string): string {
  return text
    .replace(/[^\n.!?。]*((아래|하단|밑).{0,20}(링크|카드|버튼|제휴)|제휴\s*링크)[^\n.!?。]*[.!?。]?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function adviceReply(result: {
  displayBody: string;
  summarySpeech: string;
  ttsSummary?: string;
  quickReplies?: string[];
  followUps?: string[];
  suggestDocument?: boolean;
  actionCard?: AdviceActionCard;
  lane?: Bubble["lane"];
  action_type?: "shopping" | "place" | "video" | "none" | null;
  action_keyword?: string;
  action_query?: string;
  secondary_action_type?: "shopping" | "place" | "none" | null;
  secondary_action_query?: string | null;
  affiliateOffer?: { label: string; href: string; disclosure?: string; official?: boolean } | null;
  affiliateOffers?: { label: string; href: string; disclosure?: string; official?: boolean }[];
  lockedPreview?: boolean;
  riskCount?: number;
  draftBasis?: string;
  draftDocument?: boolean;
}): Bubble {
  const lane = result.lane ?? "general";
  const text = plainAnswer(result.displayBody || result.summarySpeech || "");
  const followUps = (result.followUps?.length ? result.followUps : result.quickReplies ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 3);
  const spoken = (result.ttsSummary || result.summarySpeech || "").replace(/[$\\^_{}#*`~|]/g, " ").replace(/\s+/g, " ").trim();
  return {
    role: "assistant",
    text: text || "어떤 점을 더 알려주시면 이어서 찾아볼게요.",
    quickReplies: followUps,
    followUps,
    suggestDocument: Boolean(result.suggestDocument),
    lane,
    actionType: result.action_type || undefined,
    actionKeyword: (result.action_type === "place" ? result.action_keyword : result.action_keyword || result.action_query)?.trim() || undefined,
    actionQuery: (result.action_type === "place" ? result.action_query : result.action_query || result.action_keyword)?.trim() || undefined,
    secondaryType: result.secondary_action_type === "shopping" || result.secondary_action_type === "place" ? result.secondary_action_type : undefined,
    secondaryQuery: result.secondary_action_query?.trim() || undefined,
    affiliate: result.affiliateOffer?.href && /^https:\/\//i.test(result.affiliateOffer.href) ? result.affiliateOffer : undefined,
    affiliateOffers: (result.affiliateOffers ?? []).filter((item) => item.href && /^https:\/\//i.test(item.href)).slice(0, 2),
    lockedPreview: Boolean(result.lockedPreview),
    riskCount: result.riskCount,
    draftBasis: result.draftBasis,
    draftDocument: Boolean(result.draftDocument),
    speech: spoken,
  };
}

function shopFor(image: Shot | null, reply: Bubble): Shop | undefined {
  if (reply.actionType !== "shopping") return undefined;
  const query = (reply.actionKeyword || "").trim();
  if (!query) return undefined;
  return { query, photo: image ?? undefined };
}

export function AdviceChat() {
  const remain = useSyncExternalStore(subscribeRemain, remainSnapshot, emptyRemainSnapshot);
  const planRaw = useSyncExternalStore(subscribePlan, planSnapshot, emptyPlanSnapshot);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [textOnlyQuestion, setTextOnlyQuestion] = useState(false);
  const [streamOpen, setStreamOpen] = useState(false);
  const [liveText, setLiveText] = useState("");
  const [followUpLabel, setFollowUpLabel] = useState("");
  const resultScrollRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const queuedSend = useRef<{ raw: string; outbox?: Outbox | null; followUp?: boolean } | null>(null);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [place, setPlace] = useState<AdviceLocation | null>(null);
  const [dots, setDots] = useState(FREE_DAILY_LIMIT);
  const [planOpen, setPlanOpen] = useState(false);
  const [upgradeNote, setUpgradeNote] = useState("");
  const [selectedPlan, setSelectedPlan] = useState<CheckoutPlan>(PLAN_CARDS[1]);
  const [begNote, setBegNote] = useState("");
  const [lockNote, setLockNote] = useState("");
  const [adOpen, setAdOpen] = useState(false);
  const [adultOk, setAdultOk] = useState(false);
  const [payNote, setPayNote] = useState("");
  const [shareNote, setShareNote] = useState("");
  const adBlocking = useRef(false);
  const pendingReply = useRef<Bubble | null>(null);
  const planAfterAd = useRef(false);
  const { account, requestAccount } = useAccount();
  const payRef = useRef<(plan: CheckoutPlan) => Promise<void>>(async () => {});
  const resumePay = useCallback((pending: AuthPending) => {
    if (pending.kind !== "pay" || pending.returnTo !== "/") return;
    const monthly = PLAN_CARDS.find((item) => item.id === pending.planId);
    const plan = monthly
      ? { id: monthly.id, amount: monthly.amount, orderName: monthly.orderName, label: monthly.label }
      : null;
    if (plan) void payRef.current(plan);
  }, []);
  useAuthResume(resumePay);
  function payPlan(plan: CheckoutPlan) {
    if (!adultOk) {
      setPayNote("미성년자 결제 안내에 동의해 주세요.");
      return;
    }
    setPayNote("");
    if (!requestAccount({ kind: "pay", planId: plan.id, returnTo: "/" })) return;
    void payRef.current(plan);
  }
  function queueAssistant(bubble: Bubble) {
    if (adBlocking.current) {
      pendingReply.current = bubble;
      return;
    }
    setMessages((current) => [...current, bubble]);
  }
  function closeAd() {
    adBlocking.current = false;
    setAdOpen(false);
    const ready = pendingReply.current;
    pendingReply.current = null;
    if (ready) setMessages((current) => [...current, ready]);
    if (planAfterAd.current) {
      planAfterAd.current = false;
      setPlanOpen(true);
    }
  }
  const bindPay = useCallback((pay: (plan: CheckoutPlan) => Promise<void>) => {
    payRef.current = pay;
  }, []);
  const [exitHint, setExitHint] = useState("");
  const [notice, setNotice] = useState("");
  const [scanning, setScanning] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [voicing, setVoicing] = useState(false);
  const [heard, setHeard] = useState("");
  const [voiceNote, setVoiceNote] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [savedProfile, setSavedProfile] = useState<UserProfile | null>(null);
  const pendingProfileSend = useRef<{ raw: string; outbox?: Outbox | null } | null>(null);
  const orbPress = useRef({ timer: 0, start: 0, long: false, handled: false });
  const recRef = useRef<SpeechRec | null>(null);
  const hearingLive = useRef(false);
  const silenceTimer = useRef(0);
  const voiceTimer = useRef(0);
  const locating = useRef<Promise<AdviceLocation | null> | null>(null);
  const placeRef = useRef<AdviceLocation | null>(null);
  const exitTimer = useRef(0);
  const sendRef = useRef<(raw: string, attachment?: Outbox | null) => Promise<void>>(async () => {});
  placeRef.current = place;
  const hasAssistant = messages.some((item) => item.role === "assistant");
  const showingResult = hasAssistant || streamOpen || (textOnlyQuestion && busy);
  useDahaeStack(cameraOpen ? ["camera"] : showingResult ? ["result"] : [], (id) => {
    if (id === "camera") setCameraOpen(false);
    if (id === "result") resetChat();
  }, () => {
    setExitHint("뒤로 가기를 한 번 더 누르면 종료됩니다");
    window.clearTimeout(exitTimer.current);
    exitTimer.current = window.setTimeout(() => setExitHint(""), 2500);
  });

  useEffect(() => {
    if (!cameraOpen) return;
    const current = (window.history.state ?? {}) as Record<string, unknown>;
    if (current.view === "camera") return;
    window.history.pushState({ ...current, view: "camera" }, "");
  }, [cameraOpen]);

  function locate(): Promise<AdviceLocation | null> {
    if (placeRef.current) return Promise.resolve(placeRef.current);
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
    hydrateRemain();
    setDots(adFreeLeft());
    void restoreUserProfile().then((saved) => {
      setSavedProfile(saved);
      if (!saved) setProfileOpen(true);
    });
    void locate();
    void refreshAccount();
    const boot = window.setTimeout(() => {
      void (async () => {
        const shared = await readPendingShare();
        if (!shared) return;
        const text = sharedText(shared);
        if (!text && !shared.imageBase64) return;
        const image = shared.imageBase64
          ? { base64: shared.imageBase64, mimeType: shared.imageMimeType || "image/jpeg" }
          : null;
        await sendRef.current(text || "공유된 사진을 쉽게 풀어 줘", image ? { photos: [image] } : null);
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
      window.clearTimeout(silenceTimer.current);
      window.clearTimeout(voiceTimer.current);
      window.clearTimeout(exitTimer.current);
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    const stop = subscribeRemain(() => setDots(adFreeLeft()));
    return () => {
      stop();
    };
  }, []);

  useEffect(() => {
    if (!showingResult) return;
    const current = (window.history.state ?? {}) as { view?: string };
    if (current.view === "result") return;
    window.history.pushState({ ...current, view: "result" }, "");
  }, [showingResult]);

  useEffect(() => {
    if (planOpen) {
      const list = plansForAge(savedProfile?.ageGroup);
      setSelectedPlan(list.find((plan) => plan.id === "together") ?? list[0]);
    }
  }, [planOpen, savedProfile]);

  async function begPass(planId: string = selectedPlan.id) {
    setBegNote("");
    setLockNote("");
    const response = await fetch("/api/gift-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: getDeviceId(), plan: planId }),
    });
    const data = (await response.json().catch(() => null)) as {
      id?: string;
      error?: string;
      supabase?: { message?: string; details?: string; hint?: string; code?: string } | null;
    } | null;
    if (!response.ok || !data?.id) {
      const supabase = data?.supabase;
      const detail = [data?.error, supabase?.message, supabase?.details, supabase?.hint, supabase?.code]
        .filter((part, index, list) => Boolean(part) && list.indexOf(part) === index)
        .join(" · ");
      const note = detail || `링크를 만들지 못했어요. (${response.status})`;
      setBegNote(note);
      setLockNote(note);
      return;
    }
    const url = `${window.location.origin}/gift/${data.id}`;
    const text = `OBRA ${metalLabel(planId as PaidPlan)} 이용권을 부탁해요.`;
    try {
      await navigator.clipboard.writeText(url);
      setBegNote("링크를 복사했어요.");
      setLockNote("링크를 복사했어요.");
    } catch {
      setBegNote(url);
      setLockNote(url);
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "OBRA 이용권", text, url });
      } catch {
        // 공유 시트를 닫아도 복사된 링크는 남긴다.
      }
    }
  }

  function commitProfile(next: UserProfile) {
    setSavedProfile(next);
    setProfileOpen(false);
    void syncUserProfile(next);
    const pending = pendingProfileSend.current;
    pendingProfileSend.current = null;
    if (pending) void send(pending.raw, pending.outbox);
  }

  function paidPlan() {
    const current = JSON.parse(planRaw) as { plan?: string; active?: boolean };
    return Boolean(current.active && current.plan && current.plan !== "free");
  }

  async function shareResult(answer: string, links: string[]) {
    try {
      const mode = await shareAdviceResult(answer, links);
      setShareNote(mode === "copy" ? "핵심 요약과 링크를 복사했어요." : "");
    } catch {
      setShareNote("이 브라우저에서는 공유 창을 열지 못했어요. 링크를 길게 눌러 복사해 주세요.");
    }
  }

  function openTogether() {
    const together = PLAN_CARDS.find((plan) => plan.id === "together") ?? PLAN_CARDS[1];
    setSelectedPlan(together);
    setUpgradeNote("투게더 9,900원, 투게더 무제한 14,500원으로 가족과 결과를 같이 볼 수 있어요.");
    setPlanOpen(true);
  }

  function openUpgrade() {
    setUpgradeNote("상세 조항, 절감액, 대응 문구는 플러스 5,900원과 투게더 9,900원에서 열립니다.");
    setPlanOpen(true);
  }

  function beginHearing() {
    if (hearingLive.current) return;
    hearingLive.current = true;
    setHearing(true);
    playListenCue("start");
  }

  function endHearing() {
    if (!hearingLive.current) {
      setHearing(false);
      return;
    }
    hearingLive.current = false;
    setHearing(false);
    playListenCue("stop");
  }

  function resetChat() {
    recRef.current?.abort();
    recRef.current = null;
    setVoicing(false);
    setHeard("");
    setVoiceNote("");
    setScanning(false);
    window.clearTimeout(silenceTimer.current);
    window.clearTimeout(voiceTimer.current);
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    endHearing();
    setMessages([]);
    setDraft("");
    setShareNote("");
    setTextOnlyQuestion(false);
    setFollowUpLabel("");
    busyRef.current = false;
    queuedSend.current = null;
    setBusy(false);
  }

  function leaveResult() {
    const state = window.history.state as { view?: string } | null;
    if (state?.view === "result") {
      window.history.back();
      return;
    }
    resetChat();
  }

  function releaseMic() {
    window.clearTimeout(silenceTimer.current);
    window.clearTimeout(voiceTimer.current);
    setVoicing(false);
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
      endHearing();
      return;
    }
    const host = window as Window & {
      SpeechRecognition?: new () => SpeechRec;
      webkitSpeechRecognition?: new () => SpeechRec;
    };
    const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
    if (!Ctor) {
      setHearing(false);
      setVoiceNote("이 브라우저에서는 음성 입력을 지원하지 않아요.");
      return;
    }
    const recognition = new Ctor();
    recognition.lang = "ko-KR";
    recognition.interimResults = true;
    recognition.continuous = true;
    let spoken = "";
    let carried = "";
    let blocked = false;
    let closing = false;
    let sent = false;
    const finish = () => {
      closing = true;
      window.clearTimeout(silenceTimer.current);
      if (recRef.current !== recognition) return;
      try {
        recognition.stop();
      } catch {
        recognition.abort();
      }
    };
    const markVoice = () => {
      setVoicing(true);
      window.clearTimeout(voiceTimer.current);
      voiceTimer.current = window.setTimeout(() => setVoicing(false), 350);
    };
    const armSilence = () => {
      window.clearTimeout(silenceTimer.current);
      silenceTimer.current = window.setTimeout(finish, 3000);
    };
    recRef.current = recognition;
    setVoiceNote("");
    setHeard("");
    recognition.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index]?.[0]?.transcript ?? "";
        if (event.results[index]?.isFinal) finalText += piece;
        else interim += piece;
      }
      const live = `${finalText}${interim}`.trim();
      spoken = `${carried} ${live}`.replace(/\s+/g, " ").trim();
      setHeard(spoken);
      if (interim.trim()) markVoice();
      if (spoken) armSilence();
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      if (event.error === "no-speech" && spoken.trim()) return;
      blocked = true;
      closing = true;
      window.clearTimeout(silenceTimer.current);
      window.clearTimeout(voiceTimer.current);
      if (recRef.current === recognition) recRef.current = null;
      endHearing();
      setVoicing(false);
      setHeard("");
      const denied = event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture";
      setVoiceNote(denied ? "음성 권한을 허용해 주세요" : speechErrorMessage(event.error));
    };
    const deliver = () => {
      if (sent) return;
      sent = true;
      window.clearTimeout(silenceTimer.current);
      window.clearTimeout(voiceTimer.current);
      if (recRef.current === recognition) recRef.current = null;
      endHearing();
      setVoicing(false);
      const text = spoken.trim();
      setHeard("");
      if (!blocked && text) void send(text);
    };
    recognition.onend = () => {
      if (!closing && !blocked && recRef.current === recognition && spoken.trim()) {
        carried = spoken;
        window.setTimeout(() => {
          if (closing || blocked || recRef.current !== recognition) return;
          try {
            recognition.start();
          } catch {
            closing = true;
            deliver();
          }
        }, 160);
        return;
      }
      deliver();
    };
    try {
      recognition.start();
      beginHearing();
    } catch {
      recRef.current = null;
      setHearing(false);
      setVoiceNote("음성 권한을 허용해 주세요");
    }
  }

  function openCamera() {
    releaseMic();
    endHearing();
    setVoicing(false);
    setCameraOpen(true);
  }

  function closeCamera() {
    const state = window.history.state as { view?: string } | null;
    if (state?.view === "camera") {
      window.history.back();
      return;
    }
    setCameraOpen(false);
  }

  function clearOrbPress() {
    window.clearTimeout(orbPress.current.timer);
    orbPress.current.timer = 0;
  }

  function onOrbPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    listenContext();
    event.currentTarget.setPointerCapture(event.pointerId);
    orbPress.current.start = performance.now();
    orbPress.current.long = false;
    orbPress.current.handled = false;
    clearOrbPress();
    orbPress.current.timer = window.setTimeout(() => {
      orbPress.current.long = true;
      orbPress.current.handled = true;
      listen();
    }, 400);
  }

  function onOrbPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const elapsed = performance.now() - orbPress.current.start;
    const wasLong = orbPress.current.long;
    clearOrbPress();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    orbPress.current.handled = true;
    if (!wasLong && elapsed < 350) openCamera();
  }

  function onOrbPointerCancel() {
    clearOrbPress();
  }

  function onOrbClick(event: MouseEvent<HTMLButtonElement>) {
    if (orbPress.current.handled || orbPress.current.long) {
      event.preventDefault();
      orbPress.current.handled = false;
      orbPress.current.long = false;
      return;
    }
    openCamera();
  }

  async function send(raw: string, attachment?: Outbox | null, followUp = false) {
    const spoken = raw.trim();
    const photos = (attachment?.photos ?? []).slice(0, 5);
    const pdfBase64 = attachment?.pdfBase64;
    const image = photos[0] ?? null;
    if (!spoken && !image && !pdfBase64) return;
    if (busyRef.current) {
      if (image || pdfBase64) queuedSend.current = { raw: spoken, outbox: attachment, followUp };
      return;
    }
    if (!readUserProfile()) {
      pendingProfileSend.current = { raw: spoken, outbox: attachment };
      setFollowUpLabel("");
      setProfileOpen(true);
      return;
    }
    if (!UNLIMITED_TEST_MODE && !paidPlan() && adFreeLeft() <= 0) {
      if (spoken) setDraft(spoken);
      setFollowUpLabel("");
      setPlanOpen(true);
      return;
    }
    const showAd = ENABLE_INTERSTITIAL_AD;
    if (showAd) {
      adBlocking.current = true;
      pendingReply.current = null;
      setAdOpen(true);
    }
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    releaseMic();
    endHearing();
    setHeard("");
    const shown = spoken || (pdfBase64 ? "이 PDF 좀 봐줘" : "이 사진 좀 봐줘");
    const attached = pdfBase64 ? "(PDF를 첨부했어요)" : photos.length > 1 ? `(사진 ${photos.length}장을 첨부했어요)` : image ? "(사진을 첨부했어요)" : "";
    const history: ChatTurn[] = messages.slice(-12).map((message) => ({ role: message.role, text: message.text }));
    setMessages((current) => [...current, { role: "user", text: attached ? `${shown}\n${attached}` : shown }]);
    setDraft("");
    setTextOnlyQuestion(!image && !pdfBase64);
    setFollowUpLabel(followUp ? shown : "");
    busyRef.current = true;
    setBusy(true);
    setStreamOpen(true);
    setLiveText("");
    try {
      const gps = await getCurrentPosition().catch(() => null);
      const result = await requestSolve({
        text: spoken,
        imageBase64: image?.base64,
        imageMimeType: image?.mimeType,
        images: photos.map((photo) => photo.base64),
        pdfBase64,
        history,
        timeoutMs: image || pdfBase64 ? 90000 : 45000,
        advice: true,
        lat: gps?.lat ?? null,
        lng: gps?.lng ?? null,
        location: gps ? { lat: gps.lat, lng: gps.lng } : undefined,
        userProfile: readUserProfile() ?? undefined,
        onDelta: (text) => setLiveText(text),
      });
      if (!UNLIMITED_TEST_MODE && !paidPlan()) {
        const next = Math.max(0, adFreeLeft() - 1);
        applyFreeRemaining(next);
        setDots(next);
      }
      const reply = adviceReply(result);
      reply.lane = "general";
      reply.shop = shopFor(image, reply);
      if (!reply.shop && !reply.actionCard) {
        reply.text = dropFalseLink(reply.text) || "이번 질문만 기준으로 답했어요.";
      }
      queueAssistant(reply);
    } catch (error) {
      const coded = error instanceof SolveError && (error.code === "QUOTA" || error.code === "PLAN" || error.code === "UPGRADE_REQUIRED");
      const told = error instanceof SolveError ? error.message : "";
      console.error("solve failed", error);
      if (!UNLIMITED_TEST_MODE && coded) {
        if (error instanceof SolveError && error.code === "UPGRADE_REQUIRED") setUpgradeNote(told);
        if (adBlocking.current) planAfterAd.current = true;
        else setPlanOpen(true);
      }
      queueAssistant({
        role: "assistant",
        text: told || "말씀을 잠깐 놓쳤어요. 한 번만 더 말씀해 주실래요?",
        lane: "general",
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
      setStreamOpen(false);
      setLiveText("");
      setFollowUpLabel("");
      const next = queuedSend.current;
      queuedSend.current = null;
      if (next) void send(next.raw, next.outbox, Boolean(next.followUp));
    }
  }

  sendRef.current = send;

  const latest = [...messages].reverse().find((message) => message.role === "assistant");
  const preview = !streamOpen && latest?.lockedPreview ? previewParts(latest.text) : null;
  const bodyText = streamOpen ? liveText : latest?.text ?? "";
  const actionsReady = !streamOpen;

  const chips = (latest?.followUps?.length ? latest.followUps : latest?.quickReplies ?? []).slice(0, 3);
  const askedText = (() => {
    if (!latest) return "";
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i] !== latest) continue;
      for (let j = i - 1; j >= 0; j -= 1) {
        if (messages[j].role === "user") return messages[j].text;
      }
      break;
    }
    return "";
  })();
  const actionSource = latest?.text ? `${askedText}\n${preview ? preview.open : latest.text}`.trim() : "";
  const draftSource = (latest?.draftBasis || askedText).trim();
  const statusText = voiceNote || (hearing ? heard || "듣고 있어요..." : scanning ? "사진을 분석하고 있어요..." : busy ? "답변을 준비하고 있어요..." : "");
  const plan = JSON.parse(planRaw) as { plan?: string; active?: boolean };
  const paid = Boolean(plan.active && plan.plan && plan.plan !== "free") || remain === "무제한" || remain.startsWith("오늘");
  const freeLeft = Math.max(0, Math.min(FREE_DAILY_LIMIT, dots));
  const flat = "border-none bg-transparent shadow-none ring-0 outline-none focus:border-none focus:bg-transparent focus:shadow-none focus:ring-0 focus:outline-none focus-visible:outline-none";

  function handleToggleSpeak() {
    const spoken = latest?.speech || latest?.text;
    if (typeof window === "undefined" || !spoken) return;
    if (!window.speechSynthesis) {
      setVoiceNote("이 브라우저에서는 음성 읽기를 지원하지 않아요.");
      return;
    }
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = spoken.replace(/https?:\/\/\S+/g, "").replace(/[*#>`_~|]/g, " ").replace(/\s+/g, " ").trim();
    if (!cleanText) return;
    try {
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = "ko-KR";
      utterance.rate = 1.05;
      const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().includes("ko"));
      if (voice) utterance.voice = voice;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
      setVoiceNote("이 브라우저에서는 음성 읽기를 지원하지 않아요.");
    }
  }

  return (
    <>
        <main
          className="orba-hud fixed inset-0 z-[80] flex max-w-[100vw] touch-pan-y flex-col overflow-x-hidden bg-[#07090E] pt-[env(safe-area-inset-top)] text-[#F3F4F6]"
          style={{ colorScheme: "dark", height: "var(--dahae-h, 100lvh)" }}
          aria-label="OBRA"
        >
          <header className="sticky top-0 z-40 flex h-[48px] shrink-0 items-center justify-between bg-[#07090E] px-4">
            <span className="inline-block bg-gradient-to-r from-white via-white/90 to-[#7CE0C3] bg-clip-text text-[15px] font-medium tracking-[0.28em] text-transparent">
              OBRA
            </span>
            <div className="relative flex shrink-0 items-center">
              <button type="button" onClick={() => { setUpgradeNote(""); setPlanOpen(true); }} aria-label="구독 결제" className={`flex items-center gap-1.5 ${flat}`}>
                {paid ? (
                  <span className="h-2.5 w-2.5 rounded-full border border-[#7CE0C3]" />
                ) : (
                  Array.from({ length: freeLeft }, (_, index) => (
                    <span key={index} className="h-1.5 w-1.5 rounded-full bg-[#7CE0C3] shadow-[0_0_6px_rgba(124,224,195,0.85)]" />
                  ))
                )}
              </button>
              <button
                type="button"
                aria-label="구독 요금제"
                onClick={() => { setUpgradeNote(""); setPlanOpen(true); }}
                className={`ml-3 text-white/45 transition-colors hover:text-white ${flat}`}
              >
                <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                aria-label="설정"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className={`ml-3 text-white/45 ${flat}`}
              >
                <Settings aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              </button>
              {menuOpen ? (
                <div className="absolute top-9 right-0 z-[95] w-fit rounded-2xl border border-white/10 bg-[#12161F]/95 shadow-xl backdrop-blur">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setProfileOpen(true);
                    }}
                    className="w-fit rounded-xl px-3.5 py-2 text-left text-[13px] font-medium whitespace-nowrap text-[#E5E7EB]"
                  >
                    내 정보
                  </button>
                  <a
                    href="/subscription"
                    className="block w-fit rounded-xl px-3.5 py-2 text-left text-[13px] font-medium whitespace-nowrap text-[#E5E7EB]"
                  >
                    내 구독 관리
                  </a>
                </div>
              ) : null}
            </div>
          </header>
          {notice ? <p className="px-4 pb-1 text-[12px] leading-snug text-[#9CA3AF]">{notice}</p> : null}
          <div ref={resultScrollRef} className="min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto">
            {!showingResult ? (
            <div className="flex min-h-full flex-col items-center justify-center px-6 py-8">
              <button
                type="button"
                aria-label="탭하여 촬영 및 사진·PDF 첨부, 길게 눌러 말하기"
                onPointerDown={onOrbPointerDown}
                onPointerUp={onOrbPointerUp}
                onPointerCancel={onOrbPointerCancel}
                onClick={onOrbClick}
                onContextMenu={(event) => event.preventDefault()}
                className={`relative flex h-[280px] w-[280px] shrink-0 touch-none items-center justify-center rounded-full ${flat}`}
              >
                <span aria-hidden className={`dahae-orb-halo pointer-events-none absolute -inset-10 rounded-full ${scanning ? "animate-orb-active" : busy ? "dahae-orb-fast" : ""}`} />
                <span aria-hidden className={`dahae-orb pointer-events-none absolute inset-0 rounded-full ${scanning ? "animate-orb-active" : busy ? "dahae-orb-fast" : ""}`} />
                {voicing ? <span aria-hidden className="obra-gloss pointer-events-none absolute inset-0 rounded-full" /> : null}
                <span className="pointer-events-none relative z-10 inline-block pl-[0.28em] drop-shadow-[0_1px_1px_rgba(6,28,24,0.45)]">
                  <span className="inline-block select-none bg-[linear-gradient(90deg,#ffffff_0%,#ffffff_52%,#d7e6e0_74%,#9CE2CC_100%)] bg-clip-text text-[22px] font-medium tracking-[0.28em] text-transparent">
                    OBRA
                  </span>
                </span>
              </button>
              {hearing ? (
                <>
                  {voicing ? <div className="obra-sheen mt-6" aria-hidden /> : null}
                  <p className={`${voicing ? "mt-3" : "mt-5"} max-w-sm text-center text-sm text-white/75`}>{heard || "듣고 있어요"}</p>
                </>
              ) : (
                <p className="mt-5 text-center text-xs text-white/40">{statusText || "탭하여 촬영 및 사진·PDF 첨부 · 꾹 눌러 말하기"}</p>
              )}
              <p className="mt-2 max-w-full px-4 text-center text-[11px] leading-snug break-keep text-[#9CA3AF]">분석 후 원본 즉시 파기 · 개인정보 비저장</p>
            </div>
            ) : (
            <div className="mx-auto flex w-full max-w-[420px] flex-col px-6 pt-4 pb-10">
              <button type="button" onClick={leaveResult} className={`w-fit text-left text-[15px] font-medium text-[#F3F4F6] ${flat}`}>
                ← 새 질문 / 처음으로
              </button>
              {busy && followUpLabel && !liveText ? (
                <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[rgba(45,212,191,0.12)] px-4 py-3 text-[14px] font-medium text-[#2DD4BF]" role="status">
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2DD4BF] opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#2DD4BF]" />
                  </span>
                  AI가 후속 답변을 준비하고 있습니다...
                </div>
              ) : null}
              <div className="mt-4 w-full">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] leading-snug break-keep text-[#9CA3AF]">분석 후 원본 즉시 파기 · 개인정보 비저장</p>
                      {preview ? (
                        <>
                          <p className="mt-3 whitespace-pre-line text-[16px] leading-[1.65] font-medium break-keep text-[#F3F4F6]">{preview.open}</p>
                          <p className="mt-3 text-[14px] leading-snug font-medium break-keep text-[#F5D061]">
                            총 {latest?.riskCount ?? 0}건의 주의·독소조항 및 절감 포인트 발견
                          </p>
                          {preview.locked ? (
                            <p className="mt-3 max-w-full whitespace-pre-line text-[16px] leading-[1.65] font-medium break-words text-[#F3F4F6] blur-sm select-none">{preview.locked}</p>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPlan(PLAN_CARDS[0]);
                              openUpgrade();
                            }}
                            className="mt-3 w-full rounded-full bg-[#2DD4BF] px-4 py-3 text-[15px] font-semibold text-[#07090E]"
                          >
                            플러스·투게더로 상세 잠금 해제
                          </button>
                        </>
                      ) : bodyText ? (
                        <p className="mt-3 whitespace-pre-line text-[16px] leading-[1.65] font-medium break-keep text-[#F3F4F6]">{bodyText}</p>
                      ) : (
                        <p className="mt-3 text-[16px] leading-[1.65] font-medium break-keep text-[#9CA3AF]">답변을 준비하고 있습니다...</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSpeak}
                      disabled={streamOpen}
                      aria-label={isSpeaking ? "음성 읽기 중지" : "결과 음성으로 듣기"}
                      className={`mt-1 shrink-0 ${flat}`}
                    >
                      <Volume2
                        aria-hidden
                        className={`h-4 w-4 transition-colors ${isSpeaking ? "animate-pulse text-[#7CE0C3] drop-shadow-[0_0_8px_rgba(124,224,195,0.75)]" : "text-white/50 hover:text-[#7CE0C3]"}`}
                      />
                    </button>
                  </div>
                  {actionsReady && (actionSource || draftSource) ? <ResultActions source={actionSource} draftSource={draftSource} contractDocument={Boolean(latest?.draftDocument)} /> : null}
                  {actionsReady && chips.length ? (
                    <div className="mt-5 flex flex-wrap gap-2">
                      {chips.map((chip) => {
                        const loadingChip = followUpLabel === chip;
                        const attachChip = wantsUploadedFile(chip);
                        return (
                          <button
                            key={chip}
                            type="button"
                            disabled={(busy || Boolean(followUpLabel)) && !attachChip}
                            onClick={() => {
                              if (attachChip) {
                                openCamera();
                                return;
                              }
                              if (busyRef.current) return;
                              setFollowUpLabel(chip);
                              resultScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                              void send(chip, null, true);
                            }}
                            className={`rounded-full px-3 py-1 text-left text-[13px] font-medium disabled:opacity-60 ${loadingChip ? "bg-[rgba(45,212,191,0.16)] text-[#2DD4BF]" : "bg-[rgba(243,244,246,0.08)] text-[rgba(243,244,246,0.8)]"}`}
                          >
                            {loadingChip ? (
                              <span className="inline-flex items-center gap-2">
                                <span className="inline-flex items-center gap-1" aria-hidden>
                                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.2s]" />
                                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.1s]" />
                                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current" />
                                </span>
                                답변을 준비하고 있습니다...
                              </span>
                            ) : (
                              chip
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {actionsReady && (textOnlyQuestion || latest?.suggestDocument || /신청서|고지서|계약서|보험증권|약관|영수증/.test(latest?.text || "")) ? (
                    <button
                      type="button"
                      onClick={openCamera}
                      className="mt-4 w-full rounded-2xl bg-[rgba(45,212,191,0.12)] px-4 py-3 text-left text-[15px] font-medium break-keep text-[#2DD4BF]"
                    >
                      📷 관련 서류 촬영 / 파일 첨부하기
                    </button>
                  ) : null}
                  {actionsReady ? (() => {
                    const offers = (latest?.affiliateOffers?.length ? latest.affiliateOffers : latest?.affiliate ? [latest.affiliate] : []).slice(0, 2);
                    if (!offers.length) return null;
                    return (
                      <div className="relative z-10 mt-5 w-full min-w-0 max-w-full rounded-2xl border border-white/10 bg-[#12161C] p-3">
                        {offers.map((offer, index) => (
                          <div key={`${offer.href}-${index}`} className={index ? "mt-3 border-t border-white/10 pt-3" : ""}>
                            <a href={offer.href} target="_blank" rel="noopener noreferrer" className="block text-[15px] leading-snug font-medium break-keep text-[#2DD4BF]">
                              {offer.label}
                            </a>
                            {offer.official ? null : <p className="mt-2 text-[12px] leading-snug break-keep text-[#9CA3AF]">{offer.disclosure || AFFILIATE_DISCLOSURE}</p>}
                          </div>
                        ))}
                      </div>
                    );
                  })() : null}
                  {actionsReady ? <div className="mt-5 w-full min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!latest) return;
                        const links = (latest.affiliateOffers?.length ? latest.affiliateOffers : latest.affiliate ? [latest.affiliate] : [])
                          .map((offer) => offer.href)
                          .filter((href) => /^https:\/\//i.test(href));
                        void shareResult(preview?.open || latest.text, links);
                      }}
                      className="max-w-full text-left text-[15px] font-medium break-keep text-[#F3F4F6]"
                    >
                      결과 공유하기
                    </button>
                    {shareNote ? <p className="mt-2 text-[12px] leading-snug text-[#9CA3AF]">{shareNote}</p> : null}
                  </div> : null}
                  {actionsReady && latest && RISK_CLAUSE.test(latest.text) ? (
                    <div className="mt-4 w-full min-w-0 rounded-2xl bg-[rgba(245,208,97,0.12)] px-4 py-3">
                      <p className="text-[13px] leading-snug font-medium break-keep text-[#F5D061]">가족에게 위험 조항을 같이 볼 수 있어요.</p>
                      <a href="/family" className="mt-2 block text-[14px] leading-snug font-medium break-keep text-[#F3F4F6]">
                        가족에게 위험 알림 보내기
                      </a>
                      <button type="button" onClick={openTogether} className="mt-2 block text-left text-[14px] leading-snug font-medium break-keep text-[#2DD4BF]">
                        투게더 가족 공유 시작하기
                      </button>
                    </div>
                  ) : null}
                  <p className="mt-6 text-xs text-zinc-500">{AI_REPORT_NOTE}</p>
              </div>
            </div>
            )}
          </div>
          {profileOpen ? (
            <ProfileSheet
              initial={readUserProfile()}
              required={!readUserProfile()}
              onSave={commitProfile}
              onClose={() => setProfileOpen(false)}
            />
          ) : null}
          {cameraOpen ? (
            <InAppCameraModal
              allowMulti
              onClose={closeCamera}
              onCapture={(bundle) => {
                closeCamera();
                const prompt = bundle.pdfBase64 ? "이 서류의 핵심과 주의할 조항만 짚어줘" : draft.trim() || PHOTO_PROMPT;
                void send(prompt, { photos: bundle.photos, pdfBase64: bundle.pdfBase64 });
              }}
            />
          ) : null}
      {planOpen ? (
            <div className="fixed inset-0 z-[130] flex items-end bg-black/50" onClick={() => setPlanOpen(false)}>
              <div
                className="dahae-sheet flex max-h-[88%] w-full flex-col overflow-y-auto bg-[rgba(7,9,14,0.78)] px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] backdrop-blur-xl"
                onClick={(event) => event.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="plan-sheet-title"
              >
                <div className="flex items-center justify-between">
                  <h3 id="plan-sheet-title" className="text-[16px] font-semibold tracking-tight text-[#F3F4F6]">
                    OBRA
                  </h3>
                  <button type="button" aria-label="닫기" onClick={() => setPlanOpen(false)} className="text-[#9CA3AF]">
                    <X aria-hidden size={18} strokeWidth={1.5} />
                  </button>
                </div>
                {upgradeNote ? <p className="mt-3 text-[13px] leading-snug text-[#F5D061]">{upgradeNote}</p> : null}
                <div className="mt-4 flex flex-col gap-2">
                  {plansForAge(savedProfile?.ageGroup).map((plan) => {
                    const picked = selectedPlan.id === plan.id;
                    const face = PLAN_FACE[plan.id];
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlan(plan)}
                        className={`rounded-2xl px-4 py-3 text-left ${picked ? face.active : face.idle}`}
                      >
                        <p className="text-[15px] font-semibold text-[#F3F4F6]">{plan.label}</p>
                        <p className={`mt-1 text-[18px] font-semibold ${face.price}`}>월 {plan.amount.toLocaleString("ko-KR")}원</p>
                        <p className="mt-1 text-[12px] text-[#9CA3AF]">{plan.detail}</p>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void begPass()}
                  className="mt-3 w-full rounded-full bg-[rgba(226,232,240,0.08)] py-3 text-[15px] font-medium text-[#E2E8F0]"
                >
                  친구·가족에게 사용권 조르기
                </button>
                {begNote ? <p className="mt-2 text-center text-[12px] break-all text-[#9CA3AF]">{begNote}</p> : null}
                <MinorConsent checked={adultOk} onChange={setAdultOk} light />
                {payNote ? <p className="mt-2 text-center text-[12px] text-[#F5D061]">{payNote}</p> : null}
                <button
                  type="button"
                  onClick={() => payPlan(selectedPlan)}
                  className="mt-4 rounded-full bg-[#2DD4BF] py-3 text-[16px] font-semibold text-[#07090E]"
                >
                  구독 결제하기
                </button>
              </div>
            </div>
          ) : null}
          <TossCheckout
            orderPrefix=""
            successUrl="/pricing/success"
            failUrl="/pricing/fail"
            plans={plansForAge(savedProfile?.ageGroup)}
            amount={selectedPlan.amount}
            buttonless
            hidden={!planOpen}
            onPayRef={bindPay}
          />
          {exitHint ? <p className="pb-[max(12px,env(safe-area-inset-bottom))] text-center text-[12px] text-[#9CA3AF]">{exitHint}</p> : null}
          {adOpen ? (
            <InterstitialAdModal
              onClose={closeAd}
              onUpgrade={() => {
                closeAd();
                setPlanOpen(true);
              }}
            />
          ) : null}
        </main>
    </>
  );
}
