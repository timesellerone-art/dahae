"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { ProblemPhoto } from "@/components/problem-photo";
import { StudyBody } from "@/components/study-body";
import { forgetWrongNote, readWrongNotes, setWrongNoteReviewed, syncWrongNotes, type WrongNote } from "@/lib/wrong-notes";

function solvedOn(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }).format(date);
}

export function WrongNotesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [notes, setNotes] = useState<WrongNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  if (open !== active) {
    setActive(open);
    if (open) {
      setSelectedId(null);
      setNotes(readWrongNotes());
    }
  }

  useEffect(() => {
    if (!open) return;
    setNotes(readWrongNotes());
    let alive = true;
    void syncWrongNotes().then((next) => {
      if (alive) setNotes(next);
    });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (selectedId) setSelectedId(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, selectedId, onClose]);

  if (!open) return null;
  const selected = notes.find((note) => note.id === selectedId) ?? null;

  function refresh() {
    setNotes(readWrongNotes());
  }

  return (
    <div className="fixed inset-0 z-[115] flex flex-col bg-[#07090E] text-[#F3F4F6]">
      <header className="flex h-[52px] shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => (selected ? setSelectedId(null) : onClose())}
          className="text-[14px] font-medium text-[#7CE0C3]"
        >
          {selected ? "목록" : "닫기"}
        </button>
        <p className="text-[15px] font-semibold">내 오답노트</p>
        <button type="button" onClick={onClose} aria-label="오답노트 닫기" className="text-white/70">
          <X aria-hidden className="h-5 w-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        {selected ? (
          <article className="mx-auto w-full max-w-[420px]">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#10211C] px-2.5 py-1 text-[12px] font-semibold text-[#7CE0C3]">
                {selected.subject}
                {selected.unit ? ` · ${selected.unit}` : ""}
              </span>
              <span className="text-[12px] text-[#9CA3AF]">{solvedOn(selected.createdAt)}</span>
            </div>
            {selected.photo ? <ProblemPhoto photo={selected.photo} /> : null}
            <StudyBody text={selected.answer} />
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setWrongNoteReviewed(selected.id, !selected.reviewed);
                  refresh();
                }}
                className={`rounded-full py-3 text-[14px] font-medium ${selected.reviewed ? "bg-[#7CE0C3] text-[#07090E]" : "bg-[rgba(226,232,240,0.08)] text-[#E2E8F0]"}`}
              >
                {selected.reviewed ? "✓ 복습 완료" : "복습 완료 체크"}
              </button>
              <button
                type="button"
                onClick={() => {
                  forgetWrongNote(selected.id);
                  setSelectedId(null);
                  refresh();
                }}
                className="rounded-full bg-[rgba(226,232,240,0.08)] py-3 text-[14px] font-medium text-[#F3B4B4]"
              >
                삭제
              </button>
            </div>
          </article>
        ) : notes.length ? (
          <ul className="mx-auto flex w-full max-w-[420px] flex-col gap-3">
            {notes.map((note) => (
              <li key={note.id}>
                <article className={`rounded-2xl border px-3 py-3 ${note.reviewed ? "border-[#7CE0C3]/40 bg-[#10211C]" : "border-white/10 bg-[#12161F]"}`}>
                  <button type="button" onClick={() => setSelectedId(note.id)} className="flex w-full gap-3 text-left">
                    {note.photo ? (
                      <img
                        src={`data:${note.photo.mimeType};base64,${note.photo.base64}`}
                        alt=""
                        className="h-[72px] w-[72px] shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-xl bg-black/30 text-[20px]">📚</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[#10211C] px-2 py-0.5 text-[11px] font-semibold text-[#7CE0C3]">
                          {note.subject}
                          {note.unit ? ` · ${note.unit}` : ""}
                        </span>
                        <span className="shrink-0 text-[11px] text-[#9CA3AF]">{solvedOn(note.createdAt)}</span>
                      </span>
                      <span className="mt-2 block truncate text-[14px] leading-snug font-medium text-[#F3F4F6]">{note.summary}</span>
                    </span>
                  </button>
                  <span className="mt-3 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setWrongNoteReviewed(note.id, !note.reviewed);
                        refresh();
                      }}
                      className="text-[12px] font-medium text-[#7CE0C3]"
                    >
                      {note.reviewed ? "✓ 복습 완료" : "복습 완료 체크"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        forgetWrongNote(note.id);
                        refresh();
                      }}
                      className="text-[12px] font-medium text-[#9CA3AF]"
                    >
                      삭제
                    </button>
                  </span>
                </article>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mx-auto mt-16 max-w-[280px] text-center text-[14px] leading-relaxed text-[#9CA3AF]">
            아직 저장된 문제가 없어요. 학습 문제를 풀면 여기에 자동으로 쌓여요.
          </p>
        )}
      </div>
    </div>
  );
}
