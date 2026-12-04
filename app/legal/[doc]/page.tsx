import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { LEGAL_DOCS, type LegalDocId } from "@/lib/business";

export const instant = false;

function isDoc(value: string): value is LegalDocId {
  return value === "terms" || value === "privacy" || value === "refund";
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const doc = (await params).doc;
  if (!isDoc(doc)) return { title: "안내" };
  return { title: LEGAL_DOCS[doc].title };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const doc = (await params).doc;
  if (!isDoc(doc)) notFound();
  const page = LEGAL_DOCS[doc];
  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-6">
        <h1 className="text-[26px] font-black tracking-[-0.04em] text-[#1B4332]">{page.title}</h1>
        {page.body.split("\n").map((line) => (
          <p key={line} className="text-[15px] leading-relaxed font-medium text-[#1F2937]">
            {line}
          </p>
        ))}
      </main>
    </AppShell>
  );
}
