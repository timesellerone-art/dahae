import { NextResponse } from "next/server";
import { ASAN, gatherAssistantFacts } from "@/lib/assistant-facts";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    lat?: number;
    lng?: number;
    sido?: string;
    sigungu?: string;
  };
  const lat = Number.isFinite(body.lat) ? body.lat : ASAN.lat;
  const lng = Number.isFinite(body.lng) ? body.lng : ASAN.lng;
  const facts = await gatherAssistantFacts({
    text: body.text ?? "",
    lat,
    lng,
    sido: body.sido,
    sigungu: body.sigungu,
  });
  return NextResponse.json(facts);
}
