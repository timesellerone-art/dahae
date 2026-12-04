"use client";

import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";
import { presentStudy } from "@/lib/math-text";
import { splitSeen, splitStudySections } from "@/lib/study-answer";

function boardLines(text: string): string {
  return text.replace(/([^\n])\n(?!\n)/g, "$1\n\n");
}

function MathText({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath]}
      rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
      components={{
        p: ({ children }) => <p className="mt-2 whitespace-pre-wrap text-[16px] leading-[1.75] font-medium text-[#F3F4F6]">{children}</p>,
      }}
    >
      {boardLines(text)}
    </ReactMarkdown>
  );
}

export function StudyBody({ text }: { text: string }) {
  const prepared = presentStudy(text);
  const { seen, rest } = splitSeen(prepared);
  const sections = splitStudySections(rest || prepared);
  return (
    <div className="study-sheet min-w-0 flex-1">
      {seen ? (
        <section className="mb-4 rounded-2xl border border-[#7CE0C3]/35 bg-[#10211C] px-4 py-3">
          <h3 className="text-[13px] font-bold tracking-tight text-[#7CE0C3]">인식된 문제 핵심 조건</h3>
          <MathText text={seen} />
        </section>
      ) : null}
      {sections.length < 2 ? (
        <MathText text={rest || prepared} />
      ) : (
        sections.map((section) => (
          <section key={section.title} className="border-t border-white/15 pt-4 pb-1 first:border-t-0 first:pt-0">
            <h3 className="text-[15px] font-bold tracking-tight text-[#7CE0C3]">{section.title}</h3>
            <MathText text={section.body} />
          </section>
        ))
      )}
    </div>
  );
}
