"use client";

import {
  Bell,
  Camera,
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
import { affiliateOffer, normalizeCategory } from "@/lib/affiliate";
import { runAction } from "@/lib/run-action";
import { speak } from "@/lib/speech";
import type { ActionType, SolveCategory, SolveResult } from "@/lib/types";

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

function askedQuery(result: SolveResult): string {
  const extra = result as SolveResult & { userQuery?: string };
  return extra.userQuery ?? "";
}

function finalCategoryOf(result: SolveResult): SolveCategory {
  return normalizeCategory(result.category, result.displayTitle, result.displayBody, askedQuery(result));
}

function isShopping(result: SolveResult): boolean {
  return finalCategoryOf(result) === "shopping";
}

function shownBody(result: SolveResult): string {
  if (isShopping(result)) return result.displayBody;
  return result.displayBody
    .replace(/쿠팡 파트너스 활동의 일환으로[\s\S]*?수수료를 제공받습니다\.?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const ASK_MORE = /보내\s*주시면|알려\s*주시면|올려\s*주시면|찍어\s*주|사진이나 내용|보여\s*주시면/;

function isAnswerCopy(action: { type: string; label: string }): boolean {
  return action.type === "COPY_TEXT" && /^내용\s*복사(하기)?$/.test(action.label.replace(/\s+/g, " ").trim());
}

function asksForSource(result: SolveResult): boolean {
  const raw = `${result.displayTitle}\n${shownBody(result)}`;
  if (!ASK_MORE.test(raw)) return false;
  const kept = raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !ASK_MORE.test(line));
  return kept.join("").replace(/\s+/g, "").length < 40;
}

function shownActions(result: SolveResult) {
  const visible = isShopping(result)
    ? result.actions
    : result.actions.filter(
        (action) =>
          action.type !== "COUPANG_SEARCH" &&
          action.type !== "ITEM_BEG_SHARE" &&
          !/쿠팡 최저가|사달라고 조르기/.test(action.label),
      );
  if (!asksForSource(result)) return visible;
  return visible.filter((action) => !isAnswerCopy(action));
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
  const nearby =
    !result.actions.some((action) => action.type === "PHONE_CALL") &&
    /약국|병원|응급실|위치가 필요/.test(result.displayTitle);
  const note = footnote(result);
  const offer = result.riskLevel === "DANGER" ? null : affiliateOffer(finalCategoryOf(result));
  const needsSource = asksForSource(result);
  const offerButton = offer ? (
    <a
      href={offer.href}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex min-h-16 items-center justify-center rounded-2xl border-2 px-4 text-center leading-snug font-black ${
        danger ? "border-white bg-white text-[var(--danger)]" : "border-[var(--charcoal)] bg-white text-[var(--charcoal)]"
      }`}
    >
      {offer.label}
    </a>
  ) : null;

  async function onAction(index: number) {
    const action = shownActions(result)[index];
    if (!action || busy !== null) return;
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
      className={`flex flex-1 flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] ${danger ? "bg-[var(--danger)] text-white" : ""}`}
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
      <p className="whitespace-pre-wrap font-medium">{shownBody(result)}</p>
      {result.source === "guide" ? <p className="text-[0.9rem] font-bold">간단한 안내로 답했어요.</p> : null}
      <div className="flex flex-col gap-3">
        {needsSource ? offerButton : null}
        {needsSource && onOpenCamera ? (
          <button
            type="button"
            onClick={onOpenCamera}
            className={`flex min-h-16 items-center justify-center gap-3 rounded-2xl px-4 text-center leading-snug font-black ${
              danger ? "bg-white text-[var(--danger)]" : "bg-[var(--green)] text-white"
            }`}
          >
            <Camera aria-hidden size={26} strokeWidth={2.4} />
            사진 찍어서 바로 확인하기
          </button>
        ) : null}
        {shownActions(result).map((action, index) => {
          const Icon = ICONS[action.type];
          const primary = !needsSource && index === 0;
          return (
            <button
              key={`${action.type}-${action.label}`}
              type="button"
              disabled={busy !== null}
              onClick={() => void onAction(index)}
              className={`flex min-h-16 items-center justify-center gap-3 rounded-2xl px-4 text-center leading-snug font-black whitespace-normal ${
                danger
                  ? "bg-white text-[var(--danger)]"
                  : primary
                    ? "bg-[var(--green)] text-white"
                    : "border-2 border-[var(--charcoal)] bg-white text-[var(--charcoal)]"
              }`}
            >
              <Icon aria-hidden size={26} strokeWidth={2.4} />
              {busy === index ? "열고 있어요" : action.label}
            </button>
          );
        })}
        {needsSource ? null : offerButton}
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
      <div className="mt-auto flex flex-col gap-3 pt-2">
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
