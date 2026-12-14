"use client";

import { useEffect, useState } from "react";
import {
  calendarEventsFromText,
  downloadIcs,
  formatEventCaption,
  messageDraftFromText,
} from "@/lib/result-actions";

export function ResultActions({ source, draftSource, contractDocument = false }: { source: string; draftSource?: string; contractDocument?: boolean }) {
  const [events, setEvents] = useState<ReturnType<typeof calendarEventsFromText>>([]);
  const [draft, setDraft] = useState<ReturnType<typeof messageDraftFromText>>(null);
  const [copyState, setCopyState] = useState<"" | "ok" | "fail">("");

  useEffect(() => {
    const now = new Date();
    setEvents(calendarEventsFromText(source, now));
    setDraft(messageDraftFromText(draftSource ?? "", now, contractDocument));
    setCopyState("");
  }, [source, draftSource, contractDocument]);

  useEffect(() => {
    if (!copyState) return;
    const timer = window.setTimeout(() => setCopyState(""), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  if (!events.length && !draft) return null;

  return (
    <div className="mt-4 w-full min-w-0">
      {events.length ? (
        <div>
          <button
            type="button"
            onClick={() => downloadIcs(events)}
            className="w-full rounded-2xl bg-[rgba(45,212,191,0.12)] px-4 py-3 text-left text-[15px] font-medium break-keep text-[#2DD4BF]"
          >
            📅 캘린더에 일정 저장
          </button>
          <p className="mt-2 text-[12px] leading-snug break-keep text-[#9CA3AF]">{events.map(formatEventCaption).join(" · ")}</p>
        </div>
      ) : null}
      {draft ? (
        <div className={`${events.length ? "mt-3" : ""} rounded-2xl border border-white/10 bg-[#12161C] p-3`}>
          <p className="whitespace-pre-line text-[14px] leading-snug break-keep text-[#E5E7EB]">{draft.body}</p>
          <button
            type="button"
            onClick={() => {
              const legacy = copyWithSelection(draft.body);
              const pending = navigator.clipboard?.writeText?.(draft.body);
              if (legacy) {
                setCopyState("ok");
                return;
              }
              if (!pending) {
                setCopyState("fail");
                return;
              }
              void pending.then(() => setCopyState("ok")).catch(() => {
                setCopyState(copyWithSelection(draft.body) ? "ok" : "fail");
              });
            }}
            className="mt-3 w-full rounded-2xl bg-[rgba(243,244,246,0.08)] px-4 py-3 text-left text-[15px] font-medium break-keep text-[#F3F4F6]"
          >
            {copyState === "ok" ? "복사되었습니다" : copyState === "fail" ? "복사되지 않았어요" : "📋 문자/카톡 초안 복사"}
          </button>
          <p className="sr-only" role="status">
            {copyState === "ok" ? "복사되었습니다" : copyState === "fail" ? "복사되지 않았어요" : ""}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function copyWithSelection(text: string): boolean {
  const selection = document.getSelection();
  const saved = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.width = "2px";
  area.style.height = "2px";
  area.style.fontSize = "16px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, area.value.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  if (saved && selection) {
    selection.removeAllRanges();
    selection.addRange(saved);
  }
  return ok;
}
