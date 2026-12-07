"use client";

import { Plus, Settings, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import { useDahaeStack } from "@/lib/dahae-history";
import { readPendingShare, sharedText } from "@/lib/share-client";
import { getDeviceId } from "@/lib/device";
import { FREE_DAILY_LIMIT, type PaidPlan } from "@/lib/constants";
import { PLAN_CARDS, plansForAge } from "@/lib/plan-catalog";
import { STUDY_PACKS, studyPackById } from "@/lib/study-packs";
import { coupangPartnersUrl } from "@/lib/coupang";
import { loadKakao, shareKakaoFeed } from "@/lib/kakao";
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
import { STUDY_RETRY } from "@/lib/study-answer";
import { isStudyQuestion, readUserProfile, restoreUserProfile, syncUserProfile, type UserProfile } from "@/lib/user-profile";
import { ProblemPhoto } from "@/components/problem-photo";
import { StudyBody } from "@/components/study-body";
import { WrongNotesSheet } from "@/components/wrong-notes-sheet";
import { studyShareBlurb } from "@/lib/study-share-text";
import { buildWrongNote, pushWrongNote, rememberWrongNote, shrinkNotePhoto, subscribeWrongNotes, syncWrongNotes, wrongNoteCount } from "@/lib/wrong-notes";
import { InAppCameraModal } from "@/components/InAppCameraModal";
import { presentStudy, speakMath } from "@/lib/math-text";

const PHOTO_PROMPT = "이 사진이 무엇인지 핵심만 바로 설명해주고, 상품이면 최저가와 구매 정보를 알려줘";
const COUPANG_DISCLOSURE = "쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";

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
  oneta_pass: {
    idle: "border-[1.5px] border-[#7CE0C3]/70 bg-[#10211C]/95",
    active: "border-2 border-[#2DD4BF] shadow-[0_0_26px_rgba(45,212,191,0.35)] bg-[#10211C]",
    price: "text-[#7CE0C3]",
  },
};

type Shot = { base64: string; mimeType: string };

type Shop = { query: string; url: string; disclosureText: string; photo?: Shot };

type Bubble = {
  role: "user" | "assistant";
  text: string;
  quickReplies?: string[];
  actionCard?: AdviceActionCard;
  shop?: Shop;
  onetaLock?: boolean;
  examOffer?: boolean;
  lane?: "product" | "study" | "living" | "general";
  coupangKeyword?: string;
  actionType?: "shopping" | "place" | "video" | "none";
  actionKeyword?: string;
  actionQuery?: string;
  secondaryType?: "shopping" | "place" | "none" | null;
  secondaryQuery?: string;
  speech?: string;
  photo?: Shot;
  noteSaved?: boolean;
};

const DISCLOSURE_LINE = /쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?|일정액의 수수료를 제공받을 수 있습니다\.?/g;

function plainAnswer(text: string) {
  return text.replace(/\*\*/g, "").replace(DISCLOSURE_LINE, "").replace(/\n{3,}/g, "\n\n").trim();
}

function dropFalseLink(text: string): string {
  return text
    .replace(/[^\n.!?。]*((아래|하단|밑).{0,20}(링크|카드|버튼|제휴)|제휴\s*링크|쿠팡\s*제휴)[^\n.!?。]*[.!?。]?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function adviceReply(result: {
  displayBody: string;
  summarySpeech: string;
  ttsSummary?: string;
  quickReplies?: string[];
  actionCard?: AdviceActionCard;
  lane?: Bubble["lane"];
  coupang_keyword?: string;
  action_type?: "shopping" | "place" | "video" | "none" | null;
  action_keyword?: string;
  action_query?: string;
  secondary_action_type?: "shopping" | "place" | "none" | null;
  secondary_action_query?: string | null;
}): Bubble {
  const lane = result.lane ?? "general";
  const text = lane === "study" ? presentStudy(result.displayBody || result.summarySpeech) : plainAnswer(result.displayBody || result.summarySpeech);
  const quickReplies = lane === "study" ? [] : (result.quickReplies ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 3);
  const card =
    lane === "product" && result.actionCard?.category === "coupang" && /^https:\/\//i.test(result.actionCard.url)
      ? result.actionCard
      : undefined;
  const spoken = speakMath(result.ttsSummary || result.summarySpeech || "");
  return {
    role: "assistant",
    text: text || "어떤 점을 더 알려주시면 이어서 찾아볼게요.",
    quickReplies,
    actionCard: card,
    lane,
    coupangKeyword: result.coupang_keyword?.trim() || undefined,
    actionType: result.action_type || undefined,
    actionKeyword: (result.action_type === "place" ? result.action_keyword : result.action_keyword || result.action_query)?.trim() || undefined,
    actionQuery: (result.action_type === "place" ? result.action_query : result.action_query || result.action_keyword)?.trim() || undefined,
    secondaryType: result.secondary_action_type === "shopping" || result.secondary_action_type === "place" ? result.secondary_action_type : undefined,
    secondaryQuery: result.secondary_action_query?.trim() || undefined,
    speech: lane === "study" ? spoken : undefined,
  };
}

function shopFor(image: Shot | null, reply: Bubble): Shop | undefined {
  if (reply.actionType !== "shopping") return undefined;
  if (/정답 및 출제 의도|전 선지 정밀|풀이 요점/.test(reply.text)) return undefined;
  const coupang = reply.actionCard?.category === "coupang" ? reply.actionCard : undefined;
  const query = (reply.actionKeyword || reply.coupangKeyword || coupang?.query || "").trim();
  if (!query) return undefined;
  return {
    query,
    url: coupangPartnersUrl(query),
    disclosureText: coupang?.disclosureText || COUPANG_DISCLOSURE,
    photo: image ?? undefined,
  };
}

export function AdviceChat() {
  const remain = useSyncExternalStore(subscribeRemain, remainSnapshot, emptyRemainSnapshot);
  const planRaw = useSyncExternalStore(subscribePlan, planSnapshot, emptyPlanSnapshot);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [shot, setShot] = useState<Shot | null>(null);
  const [place, setPlace] = useState<AdviceLocation | null>(null);
  const [dots, setDots] = useState(FREE_DAILY_LIMIT);
  const [planOpen, setPlanOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<CheckoutPlan>(PLAN_CARDS[1]);
  const [begNote, setBegNote] = useState("");
  const [shareNote, setShareNote] = useState("");
  const [shareBusy, setShareBusy] = useState(false);
  const [lockNote, setLockNote] = useState("");
  const [adOpen, setAdOpen] = useState(false);
  const [adultOk, setAdultOk] = useState(false);
  const [payNote, setPayNote] = useState("");
  const adBlocking = useRef(false);
  const pendingReply = useRef<Bubble | null>(null);
  const planAfterAd = useRef(false);
  const { account, requestAccount } = useAccount();
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteCount, setNoteCount] = useState(0);
  const payRef = useRef<(plan: CheckoutPlan) => Promise<void>>(async () => {});
  const resumePay = useCallback((pending: AuthPending) => {
    if (pending.kind !== "pay" || pending.returnTo !== "/") return;
    const monthly = PLAN_CARDS.find((item) => item.id === pending.planId);
    const pack = studyPackById(pending.planId);
    const plan = monthly
      ? { id: monthly.id, amount: monthly.amount, orderName: monthly.orderName, label: monthly.label }
      : pack
        ? { id: pack.id, amount: pack.amount, orderName: pack.orderName, label: pack.label }
        : null;
    if (plan) void payRef.current(plan);
  }, []);
  useAuthResume(resumePay);
  useEffect(() => {
    const read = () => setNoteCount(wrongNoteCount());
    read();
    return subscribeWrongNotes(read);
  }, []);
  useEffect(() => {
    if (!account?.userId) return;
    void syncWrongNotes();
  }, [account?.userId]);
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
    if (bubble.lane === "study") {
      window.speechSynthesis?.cancel();
      setIsSpeaking(false);
    }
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
  const pendingProfileSend = useRef<{ raw: string; image?: Shot | null; forceExam?: boolean } | null>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const [studyCredits, setStudyCredits] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void fetch(`/api/study-credits?deviceId=${encodeURIComponent(getDeviceId())}`)
      .then((response) => response.json())
      .then((data: { credits?: number }) => {
        if (active && typeof data.credits === "number") setStudyCredits(data.credits);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [profileOpen, creditOpen]);
  const orbPress = useRef({ timer: 0, start: 0, long: false, handled: false });
  const recRef = useRef<SpeechRec | null>(null);
  const silenceTimer = useRef(0);
  const voiceTimer = useRef(0);
  const locating = useRef<Promise<AdviceLocation | null> | null>(null);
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

  async function begStudy() {
    setBegNote("");
    const response = await fetch("/api/gift-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: getDeviceId(), plan: "study_1" }),
    });
    const data = (await response.json().catch(() => null)) as { id?: string; error?: string } | null;
    if (!response.ok || !data?.id) {
      setBegNote(data?.error || "링크를 만들지 못했어요.");
      return;
    }
    const url = `${window.location.origin}/gift/${data.id}`;
    const text = "OBRA 문제 풀이권을 부탁해요.";
    try {
      await navigator.clipboard.writeText(url);
      setBegNote("링크를 복사했어요.");
    } catch {
      setBegNote(url);
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "OBRA 문제 풀이권", text, url });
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
    if (pending) void send(pending.raw, pending.image, { forceExam: pending.forceExam });
  }

  function paidPlan() {
    const current = JSON.parse(planRaw) as { plan?: string; active?: boolean };
    return Boolean(current.active && current.plan && current.plan !== "free");
  }

  function resetChat() {
    recRef.current?.abort();
    recRef.current = null;
    setHearing(false);
    setVoicing(false);
    setHeard("");
    setVoiceNote("");
    setScanning(false);
    window.clearTimeout(silenceTimer.current);
    window.clearTimeout(voiceTimer.current);
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setMessages([]);
    setDraft("");
    setShot(null);
    setBusy(false);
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
    setHearing(true);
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
      setHearing(false);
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
      setHearing(false);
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
    } catch {
      recRef.current = null;
      setHearing(false);
      setVoiceNote("음성 권한을 허용해 주세요");
    }
  }

  function openCamera() {
    releaseMic();
    setHearing(false);
    setVoicing(false);
    setCameraOpen(true);
  }

  function clearOrbPress() {
    window.clearTimeout(orbPress.current.timer);
    orbPress.current.timer = 0;
  }

  function onOrbPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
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

  async function send(raw: string, imageOverride?: Shot | null, options?: { forceExam?: boolean }) {
    const spoken = raw.trim();
    const image = imageOverride === undefined ? shot : imageOverride;
    const forceExam = options?.forceExam === true;
    if ((!spoken && !image) || busy) return;
    if (!readUserProfile()) {
      pendingProfileSend.current = { raw: spoken, image, forceExam };
      setProfileOpen(true);
      return;
    }
    const studyIntent = forceExam || isStudyQuestion(spoken);
    if (!image && !studyIntent && !UNLIMITED_TEST_MODE && !paidPlan() && adFreeLeft() <= 0) {
      if (spoken) setDraft(spoken);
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
    setHearing(false);
    setHeard("");
    const shown = spoken || "이 사진 좀 봐줘";
    const history: ChatTurn[] = messages.slice(-12).map((message) => ({ role: message.role, text: message.text }));
    setMessages((current) => [...current, { role: "user", text: image ? `${shown}\n(사진을 첨부했어요)` : shown }]);
    setDraft("");
    setShot(null);
    setBusy(true);
    try {
      const gps = await getCurrentPosition().catch(() => null);
      const result = await requestSolve({
        text: spoken,
        imageBase64: image?.base64,
        imageMimeType: image?.mimeType,
        history,
        timeoutMs: forceExam || isStudyQuestion(spoken) || image ? 150000 : 45000,
        advice: true,
        lat: gps?.lat ?? null,
        lng: gps?.lng ?? null,
        location: gps ? { lat: gps.lat, lng: gps.lng } : undefined,
        userProfile: readUserProfile() ?? undefined,
        forceExam,
      });
      if (typeof result.studyCredits === "number") setStudyCredits(result.studyCredits);
      if (result.requires_study_credit) {
        setStudyCredits(0);
        setCreditOpen(true);
        return;
      }
      if (!result.preciseSolve && !UNLIMITED_TEST_MODE && !paidPlan()) {
        const next = Math.max(0, adFreeLeft() - 1);
        applyFreeRemaining(next);
        setDots(next);
      }
      const reply = adviceReply(result);
      const studyTurn = forceExam || isStudyQuestion(spoken);
      if (studyTurn && /지역이나 찾고 싶은 이름/.test(reply.text)) {
        reply.text = STUDY_RETRY;
        reply.lane = "study";
        reply.quickReplies = [];
        reply.actionCard = undefined;
        reply.shop = undefined;
      }
      if (image && (reply.lane === "study" || result.examOffer)) reply.photo = image;
      if (result.examOffer) reply.examOffer = true;
      if (reply.lane === "study" || /정답 및 출제 의도|전 선지 정밀|풀이 요점/.test(reply.text)) {
        reply.actionType = "none";
        reply.actionKeyword = "";
        reply.actionQuery = "";
        reply.secondaryType = undefined;
        reply.secondaryQuery = undefined;
        reply.shop = undefined;
      } else {
        reply.shop = shopFor(image, reply);
      }
      if (!reply.shop && !reply.actionCard) {
        reply.text = dropFalseLink(reply.text) || "이번 질문만 기준으로 답했어요.";
      }
      if (reply.lane === "study" && !reply.onetaLock && reply.text.trim() !== STUDY_RETRY && reply.text.trim().length >= 8) {
        let photo: Shot | null = null;
        if (reply.photo) {
          try {
            photo = await shrinkNotePhoto(reply.photo);
          } catch {
            photo = null;
          }
        }
        const note = buildWrongNote({ question: shown, answer: reply.text, photo });
        reply.noteSaved = rememberWrongNote(note);
        if (reply.noteSaved) void pushWrongNote(note);
      }
      queueAssistant(reply);
    } catch (error) {
      const quota = error instanceof SolveError && error.code === "QUOTA" ? error.message : "";
      const studyTurn = forceExam || isStudyQuestion(spoken);
      console.error("solve failed", error);
      if (!UNLIMITED_TEST_MODE && quota) {
        if (adBlocking.current) planAfterAd.current = true;
        else setPlanOpen(true);
      }
      queueAssistant({
        role: "assistant",
        text: quota || (studyTurn ? STUDY_RETRY : "말씀을 잠깐 놓쳤어요. 지역이나 찾고 싶은 이름을 한 번만 더 적어 주실래요?"),
        lane: studyTurn ? "study" : "general",
        photo: studyTurn && image ? image : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  sendRef.current = send;

  const latest = [...messages].reverse().find((message) => message.role === "assistant");

  async function shareStudy() {
    if (!latest || latest.lane !== "study" || latest.onetaLock || shareBusy) return;
    const index = messages.lastIndexOf(latest);
    let question = "";
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      const message = messages[cursor];
      if (message?.role === "user") {
        question = message.text;
        break;
      }
    }
    const id = crypto.randomUUID();
    const url = `${window.location.origin}/share/${id}`;
    const preview = studyShareBlurb(question, latest.text);
    setShareNote("");
    setShareBusy(true);
    const photoPromise = latest.photo ? shrinkNotePhoto(latest.photo).catch(() => null) : Promise.resolve(null);
    const pending = photoPromise.then((photo) =>
      fetch("/api/study-share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, question, answer: latest.text, photo }),
      }),
    );
    let opened = false;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "OBRA 정밀 풀이", text: preview || "정밀 풀이", url });
        opened = true;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          setShareBusy(false);
          void pending.catch(() => undefined);
          return;
        }
      }
    }
    const response = await pending.catch(() => null);
    const data = (await response?.json().catch(() => null)) as { id?: string; error?: string } | null;
    setShareBusy(false);
    if (!response?.ok || !data?.id) {
      setShareNote(data?.error || "공유 링크를 만들지 못했어요.");
      return;
    }
    if (opened) return;
    try {
      await navigator.clipboard.writeText(url);
      setShareNote("공유 링크가 복사되었습니다");
    } catch {
      setShareNote(url);
    }
  }
  const chips = latest && !busy ? (latest.quickReplies ?? []).slice(0, 3) : [];
  const statusText = voiceNote || (hearing ? heard || "듣고 있어요..." : scanning ? "사진을 분석하고 있어요..." : busy ? "답변을 준비하고 있어요..." : "");
  const plan = JSON.parse(planRaw) as { plan?: string; active?: boolean };
  const paid = Boolean(plan.active && plan.plan && plan.plan !== "free") || remain === "무제한" || remain.startsWith("오늘");
  const freeLeft = Math.max(0, Math.min(FREE_DAILY_LIMIT, dots));
  const flat = "border-none bg-transparent shadow-none ring-0 outline-none focus:border-none focus:bg-transparent focus:shadow-none focus:ring-0 focus:outline-none focus-visible:outline-none";

  function handleToggleSpeak() {
    const spoken = latest?.lane === "study" ? speakMath(latest.speech || "") : latest?.text;
    if (typeof window === "undefined" || !window.speechSynthesis || !spoken) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = spoken.replace(/https?:\/\/\S+/g, "").replace(/[*#>`_~|]/g, " ").replace(/\s+/g, " ").trim();
    if (!cleanText) return;
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = "ko-KR";
    utterance.rate = 1.05;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().includes("ko"));
    if (voice) utterance.voice = voice;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <>
        <main
          className="orba-hud fixed inset-0 z-[80] flex flex-col bg-[#07090E] pt-[env(safe-area-inset-top)] text-[#F3F4F6]"
          style={{ colorScheme: "dark", height: "var(--dahae-h, 100lvh)" }}
          aria-label="OBRA"
        >
          <header className="flex h-[48px] shrink-0 items-center justify-between px-4">
            <span className="inline-block bg-gradient-to-r from-white via-white/90 to-[#7CE0C3] bg-clip-text text-[15px] font-medium tracking-[0.28em] text-transparent">
              OBRA
            </span>
            <div className="relative flex shrink-0 items-center">
              <button type="button" onClick={() => setPlanOpen(true)} aria-label="구독 결제" className={`flex items-center gap-1.5 ${flat}`}>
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
                onClick={() => setPlanOpen(true)}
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
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setNotesOpen(true);
                    }}
                    className="w-fit rounded-xl px-3.5 py-2 text-left text-[13px] font-medium whitespace-nowrap text-[#E5E7EB]"
                  >
                    📚 내 오답노트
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
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col items-center justify-center px-6 py-8">
              <button
                type="button"
                aria-label="탭하여 촬영, 길게 눌러 말하기"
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
                <p className="mt-5 text-center text-xs text-white/40">{statusText || "탭하여 촬영 · 꾹 눌러 말하기"}</p>
              )}
              {shot ? <p className="mt-4 text-[12px] text-[#9CA3AF]">사진이 첨부됐어요</p> : null}
              {latest ? (
                <div className="mt-10 w-full max-w-[420px]">
                  <div className="flex items-start gap-3">
                    {latest.lane === "study" ? (
                      <div className="min-w-0 flex-1">
                        {latest.noteSaved ? <p className="mb-3 inline-flex rounded-full bg-[#10211C] px-2.5 py-1 text-[12px] font-medium text-[#7CE0C3]">✓ 오답노트에 자동 저장됨</p> : null}
                        {latest.photo ? <ProblemPhoto photo={latest.photo} /> : null}
                        <StudyBody text={latest.text} />
                      </div>
                    ) : (
                      <p className="min-w-0 flex-1 whitespace-pre-wrap text-[16px] leading-[1.65] font-medium text-[#F3F4F6]">{latest.text}</p>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleSpeak}
                      aria-label={isSpeaking ? "음성 읽기 중지" : "결과 음성으로 듣기"}
                      className={`mt-1 shrink-0 ${flat}`}
                    >
                      <Volume2
                        aria-hidden
                        className={`h-4 w-4 transition-colors ${isSpeaking ? "animate-pulse text-[#7CE0C3] drop-shadow-[0_0_8px_rgba(124,224,195,0.75)]" : "text-white/50 hover:text-[#7CE0C3]"}`}
                      />
                    </button>
                  </div>
                  {latest.examOffer && latest.photo ? (
                    <button
                      type="button"
                      onClick={() => void send(PHOTO_PROMPT, latest.photo, { forceExam: true })}
                      className="mt-3 block text-left text-[11px] font-medium text-white/35"
                    >
                      혹시 시험 문제인가요? 정밀 풀이로 보기
                    </button>
                  ) : null}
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
                  {latest.lane === "study" ? (
                    <div className="mt-5">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void shareStudy()}
                          disabled={shareBusy}
                          className="rounded-full bg-[rgba(226,232,240,0.08)] px-2 py-3 text-[13px] font-medium text-[#E2E8F0] disabled:opacity-60"
                        >
                          풀이 공유하기
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotesOpen(true)}
                          className="rounded-full bg-[rgba(226,232,240,0.08)] px-2 py-3 text-[13px] font-medium text-[#E2E8F0]"
                        >
                          📚 내 오답노트 ({noteCount})
                        </button>
                      </div>
                      {shareNote ? <p className="mt-2 text-center text-[13px] break-all text-[#7CE0C3]">{shareNote}</p> : null}
                      <button type="button" onClick={() => void begStudy()} className="mt-4 text-[13px] font-medium text-white/45">
                        친구·부모님께 풀이권 조르기
                      </button>
                    </div>
                  ) : null}
                  {latest.actionType === "shopping" && latest.shop ? (
                    <div className="mt-5">
                      <a href={latest.shop.url} target="_blank" rel="noopener noreferrer" className="text-[15px] font-medium text-[#2DD4BF]">
                        → {latest.shop.query} 쿠팡 최저가 보기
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
                  ) : null}
                  {latest.actionType === "place" && latest.actionKeyword && latest.actionQuery && latest.actionQuery !== latest.actionKeyword ? (
                    <div className="mt-5">
                      <a
                        href={`https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent(latest.actionQuery)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[15px] font-medium text-[#2DD4BF]"
                      >
                        📍 {latest.actionKeyword} 네이버 지도로 보기
                      </a>
                    </div>
                  ) : null}
                  {latest.actionType === "video" && (latest.actionQuery || latest.actionKeyword) ? (
                    <div className="mt-5">
                      <a
                        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(latest.actionQuery || latest.actionKeyword || "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[15px] font-medium text-[#2DD4BF]"
                      >
                        ▶ {latest.actionQuery || latest.actionKeyword} 영상으로 보기
                      </a>
                    </div>
                  ) : null}
                  {latest.secondaryType === "shopping" && latest.secondaryQuery ? (
                    <div className="mt-4">
                      <a href={coupangPartnersUrl(latest.secondaryQuery)} target="_blank" rel="noopener noreferrer" className="text-[15px] font-medium text-[#2DD4BF]">
                        → {latest.secondaryQuery} 쿠팡 최저가 보기
                      </a>
                      <p className="mt-2 text-[12px] leading-snug text-[#9CA3AF]">{COUPANG_DISCLOSURE}</p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          {profileOpen ? (
            <ProfileSheet
              initial={readUserProfile()}
              required={!readUserProfile()}
              credits={studyCredits}
              onSave={commitProfile}
              onClose={() => setProfileOpen(false)}
            />
          ) : null}
          <WrongNotesSheet open={notesOpen} onClose={() => setNotesOpen(false)} />
          {cameraOpen ? (
            <InAppCameraModal
              onClose={() => setCameraOpen(false)}
              onCapture={(photo) => {
                setCameraOpen(false);
                void send(draft.trim() || PHOTO_PROMPT, photo);
              }}
            />
          ) : null}
      {creditOpen ? (
        <div className="fixed inset-0 z-[95] flex items-end bg-black/50" onClick={() => setCreditOpen(false)}>
          <div
            className="flex max-h-[88%] w-full flex-col overflow-y-auto rounded-t-3xl bg-[rgba(7,9,14,0.94)] px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="credit-sheet-title"
          >
            <div className="flex items-center justify-between">
              <h3 id="credit-sheet-title" className="text-[16px] font-semibold text-[#F3F4F6]">
                문제 풀이권
              </h3>
              <button type="button" aria-label="닫기" onClick={() => setCreditOpen(false)} className="text-[#9CA3AF]">
                <X aria-hidden size={18} strokeWidth={1.5} />
              </button>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {STUDY_PACKS.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => {
                    setCreditOpen(false);
                    payPlan({ id: pack.id, amount: pack.amount, orderName: pack.orderName, label: pack.label });
                  }}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left"
                >
                  <p className="text-[15px] font-semibold text-[#F3F4F6]">
                    {pack.label}
                    {pack.badge ? <span className="ml-2 text-[11px] font-medium text-[#F5D061]">{pack.badge}</span> : null}
                  </p>
                  <p className="mt-1 text-[18px] font-semibold text-[#7CE0C3]">{pack.amount.toLocaleString("ko-KR")}원</p>
                  <p className="mt-1 text-[12px] text-[#9CA3AF]">+{pack.credits}회 · 구매일로부터 180일</p>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void begStudy()} className="mt-4 text-[14px] font-medium text-[#2DD4BF]">
              친구·부모님께 풀이권 조르기
            </button>
            {begNote ? <p className="mt-2 text-[12px] break-all text-[#9CA3AF]">{begNote}</p> : null}
          </div>
        </div>
      ) : null}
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
                    OBRA
                  </h3>
                  <button type="button" aria-label="닫기" onClick={() => setPlanOpen(false)} className="text-[#9CA3AF]">
                    <X aria-hidden size={18} strokeWidth={1.5} />
                  </button>
                </div>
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
