"use client";

import { ArrowUp, Camera, Image, Mic, Plus, Settings, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getCurrentPosition, requestSolve, SolveError } from "@/lib/client-api";
import { useDahaeStack } from "@/lib/dahae-history";
import { readPendingShare, sharedText } from "@/lib/share-client";
import { getDeviceId } from "@/lib/device";
import { FREE_DAILY_LIMIT, type PaidPlan } from "@/lib/constants";
import { ONETA_COMPARE, PLAN_CARDS, plansForAge } from "@/lib/plan-catalog";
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
import { ONETA_LOCK } from "@/lib/precise-quota";
import { SHOW_TEST_AD, UNLIMITED_TEST_MODE } from "@/lib/test-mode";
import { InterstitialAdModal } from "@/components/ads/InterstitialAdModal";
import { MinorConsent } from "@/components/minor-consent";
import { STUDY_RETRY } from "@/lib/study-answer";
import { isStudyQuestion, readUserProfile, restoreUserProfile, syncUserProfile, type UserProfile } from "@/lib/user-profile";
import { ProblemPhoto } from "@/components/problem-photo";
import { StudyBody } from "@/components/study-body";
import { WrongNotesSheet } from "@/components/wrong-notes-sheet";
import { studyShareBlurb } from "@/lib/study-share-text";
import { buildWrongNote, pushWrongNote, rememberWrongNote, shrinkNotePhoto, subscribeWrongNotes, syncWrongNotes, wrongNoteCount } from "@/lib/wrong-notes";
import { jpegFromSource } from "@/lib/image";
import { presentStudy, speakMath } from "@/lib/math-text";

const ORB_HINT = "무엇이든 물어보거나\n보여주세요";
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
  lane?: "product" | "study" | "living" | "general";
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
    speech: lane === "study" ? spoken : undefined,
  };
}

function shopFor(spoken: string, image: Shot | null, reply: Bubble): Shop | undefined {
  if (reply.lane !== "product") return undefined;
  if (/정답 및 출제 의도|전 선지 정밀|풀이 요점/.test(reply.text)) return undefined;
  const coupang = reply.actionCard?.category === "coupang" ? reply.actionCard : undefined;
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
    const plan = PLAN_CARDS.find((item) => item.id === pending.planId);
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
  const [heard, setHeard] = useState("");
  const [voiceNote, setVoiceNote] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [savedProfile, setSavedProfile] = useState<UserProfile | null>(null);
  const pendingProfileSend = useRef<{ raw: string; image?: Shot | null } | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const silenceTimer = useRef(0);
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
      setSelectedPlan(savedProfile?.ageGroup === "10대" ? list[0] : (list.find((plan) => plan.id === "together") ?? list[0]));
    }
  }, [planOpen, savedProfile]);

  async function begPass(planId: PaidPlan = selectedPlan.id) {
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
    const text = `ORBA ${metalLabel(planId)} 이용권을 부탁해요.`;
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
        await navigator.share({ title: "ORBA 이용권", text, url });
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
    if (pending) void send(pending.raw, pending.image);
  }

  function paidPlan() {
    const current = JSON.parse(planRaw) as { plan?: string; active?: boolean };
    return Boolean(current.active && current.plan && current.plan !== "free");
  }

  async function packPhoto(file: File): Promise<Shot> {
    const bitmap = await createImageBitmap(file);
    try {
      return await jpegFromSource(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  }

  async function onFile(file: File | undefined) {
    setCameraOpen(false);
    if (!file) return;
    if ((file.type && !file.type.startsWith("image/")) || file.size > 12_000_000) {
      setMessages((current) => [...current, { role: "assistant", text: "jpeg, png, webp 사진 한 장만 부탁드려요. 너무 크면 한 번만 더 찍어 주실래요?" }]);
      return;
    }
    setScanning(true);
    setVoiceNote("");
    try {
      const photo = await packPhoto(file);
      const typed = draft.trim();
      await send(typed || PHOTO_PROMPT, photo);
    } catch {
      setMessages((current) => [...current, { role: "assistant", text: "사진을 읽지 못했어요. 한 번만 더 찍어 주실래요?" }]);
    } finally {
      setScanning(false);
    }
  }

  function resetChat() {
    recRef.current?.abort();
    recRef.current = null;
    setHearing(false);
    setHeard("");
    setVoiceNote("");
    setScanning(false);
    window.clearTimeout(silenceTimer.current);
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setMessages([]);
    setDraft("");
    setShot(null);
    setBusy(false);
  }

  function releaseMic() {
    window.clearTimeout(silenceTimer.current);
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
    let blocked = false;
    const finish = () => {
      window.clearTimeout(silenceTimer.current);
      if (recRef.current !== recognition) return;
      try {
        recognition.stop();
      } catch {
        recognition.abort();
      }
    };
    recRef.current = recognition;
    setVoiceNote("");
    setHeard("");
    setHearing(true);
    recognition.onresult = (event) => {
      let finalText = "";
      let interim = "";
      let sawFinal = false;
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index]?.[0]?.transcript ?? "";
        if (event.results[index]?.isFinal) {
          finalText += piece;
          sawFinal = true;
        } else interim += piece;
      }
      spoken = `${finalText}${interim}`.trim();
      setHeard(spoken);
      window.clearTimeout(silenceTimer.current);
      if (sawFinal) finish();
      else silenceTimer.current = window.setTimeout(finish, 800);
    };
    recognition.onerror = (event) => {
      blocked = true;
      window.clearTimeout(silenceTimer.current);
      if (recRef.current === recognition) recRef.current = null;
      setHearing(false);
      setHeard("");
      const denied = event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture";
      setVoiceNote(denied ? "음성 권한을 허용해 주세요" : speechErrorMessage(event.error));
    };
    recognition.onend = () => {
      window.clearTimeout(silenceTimer.current);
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
    if (!readUserProfile()) {
      pendingProfileSend.current = { raw: spoken, image };
      setProfileOpen(true);
      return;
    }
    if (!UNLIMITED_TEST_MODE && !paidPlan() && adFreeLeft() <= 0) {
      if (spoken) setDraft(spoken);
      setPlanOpen(true);
      return;
    }
    const showAd = SHOW_TEST_AD || !paidPlan();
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
      const location = placeRef.current ?? (await locate()) ?? undefined;
      const result = await requestSolve({
        text: spoken,
        imageBase64: image?.base64,
        imageMimeType: image?.mimeType,
        history,
        timeoutMs: isStudyQuestion(spoken) || image ? 150000 : 45000,
        advice: true,
        location,
        userProfile: readUserProfile() ?? undefined,
      });
      if (result.requires_oneta_pass) {
        queueAssistant({ role: "assistant", text: ONETA_LOCK, onetaLock: true, lane: "study" });
        return;
      }
      if (!UNLIMITED_TEST_MODE && !paidPlan()) {
        const next = Math.max(0, adFreeLeft() - 1);
        applyFreeRemaining(next);
        setDots(next);
      }
      const reply = adviceReply(result);
      const photoTurn = Boolean(image?.base64) || spoken.includes("이 사진이 무엇인지") || spoken.includes("사진을 첨부");
      if ((photoTurn || isStudyQuestion(spoken)) && /지역이나 찾고 싶은 이름/.test(reply.text)) {
        reply.text = STUDY_RETRY;
        reply.lane = "study";
        reply.quickReplies = [];
        reply.actionCard = undefined;
        reply.shop = undefined;
      }
      if (reply.lane === "study" && image) reply.photo = image;
      reply.shop = reply.lane === "study" ? undefined : shopFor(spoken, image, reply);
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
      const studyTurn = Boolean(image?.base64) || isStudyQuestion(spoken) || spoken.includes("이 사진이 무엇인지") || spoken.includes("사진을 첨부");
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
        await navigator.share({ title: "ORBA 1타 AI 정밀 풀이", text: preview || "1타 강사 정밀 풀이", url });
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
  const guide = statusText || (draft ? "" : ORB_HINT);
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
          aria-label="ORBA"
        >
          <header className="flex h-[48px] shrink-0 items-center justify-between px-4">
            <span className="inline-block bg-gradient-to-r from-white via-white/90 to-[#7CE0C3] bg-clip-text text-[15px] font-medium tracking-[0.28em] text-transparent">
              ORBA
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
              <form
                className="relative h-[280px] w-[280px] shrink-0"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(draft);
                }}
              >
                <div aria-hidden className={`dahae-orb-halo pointer-events-none absolute -inset-10 rounded-full ${hearing || scanning ? "animate-orb-active" : busy ? "dahae-orb-fast" : ""}`} />
                <div aria-hidden className={`dahae-orb pointer-events-none absolute inset-0 rounded-full ${hearing || scanning ? "animate-orb-active" : busy ? "dahae-orb-fast" : ""}`} />
                <div className="pointer-events-none absolute inset-x-0 top-0 bottom-16 z-10 flex items-center justify-center pb-12">
                  {guide ? (
                    <p
                      className={
                        statusText
                          ? "px-6 text-center text-xl leading-snug font-semibold tracking-tight break-keep whitespace-pre-line text-white drop-shadow-[0_2px_12px_rgba(4,12,10,0.85)] sm:text-2xl"
                          : "px-6 text-center text-lg leading-relaxed font-medium tracking-tight break-keep whitespace-pre-line text-white drop-shadow-[0_2px_12px_rgba(4,12,10,0.85)] sm:text-xl"
                      }
                    >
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
                  <div className="absolute bottom-[4.6rem] left-1/2 z-20 flex -translate-x-1/2 items-center gap-5 rounded-full border border-[#7CE0C3]/20 bg-[#081312]/80 px-6 py-3 shadow-[inset_0_1px_0_rgba(124,224,195,0.22),0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
                    <button
                      type="button"
                      aria-label="카메라 촬영"
                      onClick={() => {
                        setCameraOpen(false);
                        cameraRef.current?.click();
                      }}
                      className={`text-[#7CE0C3] drop-shadow-[0_0_8px_rgba(124,224,195,0.45)] transition-transform duration-150 hover:scale-110 active:scale-110 ${flat}`}
                    >
                      <Camera aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                    </button>
                    <span aria-hidden className="h-4 w-[1px] bg-gradient-to-b from-transparent via-[#7CE0C3]/30 to-transparent" />
                    <button
                      type="button"
                      aria-label="앨범 선택"
                      onClick={() => {
                        setCameraOpen(false);
                        albumRef.current?.click();
                      }}
                      className={`text-slate-300/90 transition-all duration-150 hover:scale-110 hover:text-white active:scale-110 ${flat}`}
                    >
                      <Image aria-hidden className="h-5 w-5" strokeWidth={1.75} />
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
              {latest?.onetaLock ? (
                <div className="mt-10 w-full max-w-[420px] rounded-3xl border border-[#2DD4BF]/40 bg-[#0B1218] px-5 py-5 shadow-[0_18px_48px_rgba(0,0,0,0.45)]">
                  <p className="text-[15px] leading-relaxed font-medium break-keep text-[#F3F4F6]">{ONETA_LOCK}</p>
                  <button
                    type="button"
                    onClick={() => {
                      const plan = PLAN_CARDS.find((item) => item.id === "oneta_pass");
                      if (!plan) return;
                      setSelectedPlan(plan);
                      payPlan(plan);
                    }}
                    className="mt-4 w-full rounded-full bg-[#2DD4BF] py-3 text-[15px] font-semibold text-[#07090E]"
                  >
                    1타 스터디 패스 구독하기 (월 39,900원)
                  </button>
                  <button
                    type="button"
                    onClick={() => void begPass("oneta_pass")}
                    className="mt-2 w-full rounded-full bg-[rgba(226,232,240,0.08)] py-3 text-[15px] font-medium text-[#E2E8F0]"
                  >
                    부모님·친구에게 이용권 조르기
                  </button>
                  {lockNote ? <p className="mt-2 text-center text-[12px] break-all text-[#9CA3AF]">{lockNote}</p> : null}
                </div>
              ) : latest ? (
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
                      <p className="mt-4 text-[14px] leading-snug text-[#F3F4F6]">1타 강사 정밀 풀이는 1타 스터디 패스에서 이어져요.</p>
                      <button type="button" onClick={() => void begPass("oneta_pass")} className="mt-2 text-[15px] font-medium text-[#2DD4BF]">
                        1타 스터디 패스 조르기
                      </button>
                    </div>
                  ) : null}
                  {latest.lane === "product" && latest.shop ? (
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
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          {profileOpen ? (
            <ProfileSheet
              initial={readUserProfile()}
              required={!readUserProfile()}
              onSave={commitProfile}
              onClose={() => setProfileOpen(false)}
            />
          ) : null}
          <WrongNotesSheet open={notesOpen} onClose={() => setNotesOpen(false)} />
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
                {savedProfile?.ageGroup === "10대" ? (
                  <p className="mt-3 text-[13px] leading-snug text-[#F5D061]">{ONETA_COMPARE}</p>
                ) : null}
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
