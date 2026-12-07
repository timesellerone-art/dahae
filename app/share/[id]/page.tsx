import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { headers } from "next/headers";
import { ProblemPhoto } from "@/components/problem-photo";
import { StudyBody } from "@/components/study-body";
import { readStudyShare, studyShareHeading } from "@/lib/study-share";
import { studyShareBlurb } from "@/lib/study-share-text";

export const instant = false;

const TITLE = "OBRA 1타 AI 정밀 풀이";

function pageOrigin(host: string | null, proto: string | null): string {
  if (host) return `${proto === "http" ? "http" : "https"}://${host}`;
  return "https://dahae-omega.vercel.app";
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const share = await readStudyShare(id);
  const description = share ? studyShareBlurb(share.question, share.answer) : "학습 문제의 1타 강사 정밀 풀이";
  const headerList = await headers();
  const origin = pageOrigin(headerList.get("x-forwarded-host") || headerList.get("host"), headerList.get("x-forwarded-proto"));
  return {
    title: { absolute: TITLE },
    description,
    openGraph: {
      title: TITLE,
      description,
      type: "article",
      siteName: "OBRA",
      url: `${origin}/share/${id}`,
      images: [{ url: `${origin}/og.png`, width: 1200, height: 630, alt: "OBRA" }],
    },
  };
}

function ShareCta() {
  return (
    <Link
      href="/"
      className="mt-10 flex min-h-14 w-full items-center justify-center rounded-full bg-[#2DD4BF] px-4 text-center text-[17px] leading-snug font-semibold text-[#07090E]"
    >
      나도 모르는 문제 찍어서 1타 해설 받기 →
    </Link>
  );
}

export default async function StudySharePage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const share = await readStudyShare((await params).id);
  if (!share) {
    return (
      <main className="min-h-[100lvh] bg-[#07090E] px-5 py-10 text-[#F3F4F6]">
        <h1 className="text-[22px] font-semibold tracking-tight">풀이를 찾지 못했어요.</h1>
        <ShareCta />
      </main>
    );
  }
  return (
    <main className="min-h-[100lvh] bg-[#07090E] px-5 pt-8 pb-[max(28px,env(safe-area-inset-bottom))] text-[#F3F4F6]">
      <div className="mx-auto w-full max-w-[32rem]">
        <p className="text-[13px] font-semibold tracking-tight text-[#7CE0C3]">{TITLE}</p>
        <h1 className="mt-3 text-[20px] leading-snug font-bold break-keep">{studyShareHeading(share)}</h1>
        {share.photo ? (
          <div className="mt-6">
            <ProblemPhoto photo={share.photo} />
          </div>
        ) : null}
        <div className={share.photo ? "" : "mt-6"}>
          <StudyBody text={share.answer} />
        </div>
        <ShareCta />
      </div>
    </main>
  );
}
