import { NextResponse } from "next/server";
import { createStudyShare, isStudyShareId } from "@/lib/study-share";

export const instant = false;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: string; question?: string; answer?: string; photo?: unknown } | null;
  const requestedId = typeof body?.id === "string" ? body.id.trim() : "";
  if (requestedId && !isStudyShareId(requestedId)) {
    return NextResponse.json({ error: "공유 링크를 만들지 못했어요." }, { status: 400 });
  }
  const question = typeof body?.question === "string" ? body.question : "";
  const answer = typeof body?.answer === "string" ? body.answer : "";
  const saved = await createStudyShare(question, answer, requestedId || undefined, body?.photo);
  if (!saved) return NextResponse.json({ error: "공유 링크를 만들지 못했어요." }, { status: 500 });
  return NextResponse.json({ id: saved.id });
}
