"use client";

import {
  Bell,
  Car,
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  RotateCcw,
  ShoppingBag,
  Users,
  Volume2,
} from "lucide-react";
import { useRef, useState } from "react";
import { affiliateOffer, isCpaCategory, isShoppingCategory, PHARMACY_MAP_URL, productSearchQuery } from "@/lib/affiliate";
import { coupangPartnersUrl } from "@/lib/coupang";
import { runAction } from "@/lib/run-action";
import { speak } from "@/lib/speech";
import { SOLVE_CATEGORIES, type ActionMode, type ActionType, type SolveAction, type SolveCategory, type SolveResult } from "@/lib/types";

const ICONS: Record<ActionType, typeof Phone> = {
  PHONE_CALL: Phone,
  MAP_DIRECTION: MapPin,
  KAKAO_SHARE: MessageCircle,
  ITEM_BEG_SHARE: MessageCircle,
  COPY_TEXT: Copy,
  SAVE_MEMO: Copy,
  COUPANG_SEARCH: ShoppingBag,
  SET_ALARM: Bell,
  NOTIFY_PARTNER: Users,
  TAXI_CALL: Car,
};

function footnote(result: SolveResult): string | null {
  if (result.intent === "SCAM_CHECK") return "돈, 비밀번호, 인증번호는 확인 전에 보내지 마세요.";
  if (result.intent === "PHARMACY_SEARCH" || result.intent === "IMAGE_EXPLAIN") {
    return "건강과 결제 안내는 참고용이에요. 약사, 의사, 고지서 원문을 먼저 확인해 주세요.";
  }
  return null;
}

function finalCategoryOf(result: SolveResult): SolveCategory {
  if (result.category && (SOLVE_CATEGORIES as readonly string[]).includes(result.category)) return result.category;
  return "general";
}

function modeOf(result: SolveResult): ActionMode {
  const mode = result.actionMode;
  if (
    mode === "need_photo" ||
    mode === "blurry_photo" ||
    mode === "draft_copy" ||
    mode === "doc_analyzed" ||
    mode === "product_analyzed" ||
    mode === "simple_qa"
  ) {
    return mode;
  }
  return "simple_qa";
}

function shownBody(result: SolveResult): string {
  return result.displayBody
    .replace(/쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isCommerceAction(action: SolveAction): boolean {
  return action.type === "COUPANG_SEARCH" || action.type === "ITEM_BEG_SHARE" || /쿠팡 최저가|사달라고 조르기/.test(action.label);
}

export function ResultPanel({
  result,
  onClose,
  onListenAgain,
  onSearchNearby,
  onOpenCamera,
}: {
  result: SolveResult;
  onClose: () => void;
  onListenAgain: () => void;
  onSearchNearby: () => void;
  onOpenCamera?: () => void;
}) {
  const [notice, setNotice] = useState("");
  const [speechToast, setSpeechToast] = useState("");
  const speechTimer = useRef(0);
  const [busy, setBusy] = useState<number | null>(null);
  const danger = result.riskLevel === "DANGER";
  const warning = result.riskLevel === "WARNING";
  const note = footnote(result);
  const mode = modeOf(result);
  const category = finalCategoryOf(result);
  const body = shownBody(result);
  const shopping = isShoppingCategory(category);
  const pharmacy = category === "pharmacy_otc";
  const isolated = category === "smishing_guard" || category === "general";
  const cameraFirst = mode === "need_photo" || mode === "blurry_photo" || body.includes("비춰 찍어") || body.includes("찍어주시면");
  const offer = isCpaCategory(category) ? affiliateOffer(category) : null;
  const showCopy =
    !cameraFirst &&
    (pharmacy || (Boolean(offer) && mode === "doc_analyzed") || (isolated && mode === "draft_copy"));
  const showCommerce = !cameraFirst && shopping;
  const showOffer = Boolean(offer) && !showCommerce && !pharmacy;
  const offerIsMain = !cameraFirst;
  const copyPayload = result.actions.find((action) => action.type === "COPY_TEXT")?.payload || body;
  const begAction = result.actions.find((action) => action.type === "ITEM_BEG_SHARE");
  const cards = result.items ?? [];
  const extras =
    cameraFirst || pharmacy || shopping || showOffer || category === "smishing_guard" || mode === "draft_copy"
      ? []
      : result.actions.filter(
          (action) =>
            !isCommerceAction(action) &&
            action.type !== "COPY_TEXT" &&
            (cards.length === 0 || (action.type !== "PHONE_CALL" && action.type !== "MAP_DIRECTION")),
        );
  const nearby =
    !cameraFirst &&
    !pharmacy &&
    !shopping &&
    !showOffer &&
    category !== "smishing_guard" &&
    !result.actions.some((action) => action.type === "PHONE_CALL") &&
    /약국|병원|응급실|위치가 필요/.test(result.displayTitle);
  const productQuery = productSearchQuery(result);
  const rawType = begAction?.payload.split("\n")[1]?.trim();
  const shareType = rawType === "food" || rawType === "pass" ? rawType : "shopping";
  const coupangPayload = coupangPartnersUrl(productQuery);
  const begPayload = `${productQuery}\n${shareType}`;
  const cameraLabel = mode === "blurry_photo" ? "📷 다시 선명하게 찍기" : "📷 서류·약관 사진 찍어서 확인하기";
  const mainClass = `flex min-h-16 items-center justify-center gap-3 rounded-2xl px-4 text-center leading-snug font-black ${
    danger ? "bg-white text-[var(--danger)]" : "bg-[var(--green)] text-white"
  }`;
  const subClass = `flex min-h-16 items-center justify-center gap-3 rounded-2xl border-2 px-4 text-center leading-snug font-black ${
    danger ? "border-white bg-white text-[var(--danger)]" : "border-[var(--charcoal)] bg-white text-[var(--charcoal)]"
  }`;
  const copyClass = pharmacy || (Boolean(offer) && mode === "doc_analyzed") ? subClass : mainClass;

  async function onAction(action: SolveAction, index: number) {
    if (busy !== null) return;
    setBusy(index);
    try {
      setNotice(await runAction(action));
    } catch {
      setNotice("지금은 실행하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      className={`flex flex-1 flex-col gap-3 px-4 pt-1 pb-2 ${danger ? "bg-[var(--danger)] text-white" : ""}`}
      aria-live="polite"
    >
      {warning ? (
        <p className="rounded-2xl bg-[#fffbeb] px-4 py-3 font-black text-[var(--warning)]">한번 더 확인해요</p>
      ) : null}
      {danger ? <p className="font-black">보내지 마세요</p> : null}
      {result.intent === "SCAM_CHECK" && result.riskLevel === "SAFE" ? (
        <p className="font-black text-[var(--green)]">위험한 표시 없음</p>
      ) : null}
      <h1 className={`text-[1.7rem] leading-tight font-black ${danger ? "text-white" : "text-[var(--green)]"}`}>
        {result.displayTitle}
      </h1>
      <p className="whitespace-pre-wrap font-medium">{body}</p>
      {result.source === "guide" ? <p className="text-[0.9rem] font-bold">간단한 안내로 답했어요.</p> : null}
      <div className="flex flex-col gap-2">
        {cameraFirst ? (
          <button type="button" onClick={() => onOpenCamera?.()} className={mainClass}>
            {cameraLabel}
          </button>
        ) : null}
        {cameraFirst && showOffer && offer ? (
          <a href={offer.href} target="_blank" rel="noopener noreferrer" className={`${subClass} bg-white`}>
            {offer.label}
          </a>
        ) : null}
        {!cameraFirst && pharmacy && cards.length === 0 ? (
          <a href={PHARMACY_MAP_URL} target="_blank" rel="noopener noreferrer" className={mainClass}>
            💊 가까운 열린 약국 찾기
          </a>
        ) : null}
        {cards.map((item) => (
          <article key={`${item.name}-${item.address ?? ""}`} className="rounded-2xl bg-white px-4 py-3 text-[#1F2937] shadow-[0_10px_24px_-18px_rgba(31,41,55,0.45)]">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-[1.05rem] leading-tight font-black">{item.name}</h2>
              {item.badge ? (
                <span className="shrink-0 rounded-full bg-[#E7F3EC] px-2.5 py-1 text-[12px] font-black text-[#1B4332]">{item.badge}</span>
              ) : null}
            </div>
            {item.detail ? <p className="mt-1 text-[14px] leading-snug font-bold">{item.detail}</p> : null}
            {item.address ? <p className="mt-1 line-clamp-2 text-[14px] leading-snug font-medium text-[#4B5563]">{item.address}</p> : null}
            <div className="mt-2 flex flex-wrap gap-2">
              {item.phone ? (
                <a href={`tel:${item.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center rounded-full bg-[#1B4332] px-3 text-[13px] font-black text-white">
                  전화걸기
                </a>
              ) : null}
              {item.mapUrl ? (
                <a href={item.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-[#1B4332] px-3 text-[13px] font-black text-[#1B4332]">
                  길찾기
                </a>
              ) : null}
              {item.detailUrl ? (
                <a href={item.detailUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-[#D1D5DB] px-3 text-[13px] font-bold text-[#374151]">
                  상세보기
                </a>
              ) : null}
            </div>
          </article>
        ))}
        {showCommerce ? (
          <>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void onAction({ type: "COUPANG_SEARCH", label: "🛒 쿠팡 최저가 바로 확인하기", payload: coupangPayload }, 1)}
              className={mainClass}
            >
              <ShoppingBag aria-hidden size={26} strokeWidth={2.4} />
              {busy === 1 ? "열고 있어요" : "🛒 쿠팡 최저가 바로 확인하기"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void onAction({ type: "ITEM_BEG_SHARE", label: "🎁 가족·친구에게 사달라고 조르기", payload: begPayload }, 2)}
              className={subClass}
            >
              {busy === 2 ? "열고 있어요" : "🎁 가족·친구에게 사달라고 조르기"}
            </button>
          </>
        ) : null}
        {!cameraFirst && showOffer && offer ? (
          <a href={offer.href} target="_blank" rel="noopener noreferrer" className={offerIsMain ? mainClass : subClass}>
            {offer.label}
          </a>
        ) : null}
        {showCopy ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void onAction({ type: "COPY_TEXT", label: "내용 복사하기", payload: copyPayload }, 0)}
            className={copyClass}
          >
            <Copy aria-hidden size={26} strokeWidth={2.4} />
            {busy === 0 ? "열고 있어요" : "내용 복사하기"}
          </button>
        ) : null}
        {extras.map((action, index) => {
          const Icon = ICONS[action.type];
          const busyIndex = 20 + index;
          return (
            <button
              key={`${action.type}-${action.label}`}
              type="button"
              disabled={busy !== null}
              onClick={() => void onAction(action, busyIndex)}
              className={subClass}
            >
              <Icon aria-hidden size={26} strokeWidth={2.4} />
              {busy === busyIndex ? "열고 있어요" : action.label}
            </button>
          );
        })}
        {showCommerce ? (
          <p className="text-center text-[0.85rem] font-medium">
            쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.
          </p>
        ) : null}
        {nearby ? (
          <button
            type="button"
            onClick={onSearchNearby}
            className="flex min-h-16 items-center justify-center gap-3 rounded-2xl border-2 border-[var(--green)] bg-white font-black text-[var(--green)]"
          >
            <MapPin aria-hidden size={26} />
            내 주변으로 다시 찾기
          </button>
        ) : null}
      </div>
      {notice ? <p className="font-black">{notice}</p> : null}
      {speechToast ? (
        <p
          role="status"
          className="fixed bottom-[5.6rem] left-1/2 z-[90] w-[min(22rem,calc(100%-2.5rem))] -translate-x-1/2 rounded-2xl bg-[#1F2937] px-4 py-3 text-center text-[14px] leading-snug font-bold text-white shadow-[0_16px_36px_-16px_rgba(31,41,55,0.7)]"
        >
          {speechToast}
        </p>
      ) : null}
      {note ? <p className={`text-[0.9rem] font-bold ${danger ? "text-white" : ""}`}>{note}</p> : null}
      <div className="mt-auto flex flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            speak(result.summarySpeech, (message) => {
              setSpeechToast(message);
              window.clearTimeout(speechTimer.current);
              speechTimer.current = window.setTimeout(() => setSpeechToast(""), 4600);
            });
          }}
          className={`flex min-h-14 items-center justify-center gap-2 rounded-2xl font-black ${danger ? "bg-white text-[var(--danger)]" : "bg-[var(--charcoal)] text-white"}`}
        >
          <Volume2 aria-hidden size={24} />
          다시 듣기
        </button>
        <button type="button" onClick={onListenAgain} className="min-h-12 font-black underline-offset-4 hover:underline">
          다시 말하기
        </button>
        <button type="button" onClick={onClose} className="inline-flex min-h-12 items-center justify-center gap-2 font-bold">
          <RotateCcw aria-hidden size={20} />
          처음으로
        </button>
      </div>
    </section>
  );
}
