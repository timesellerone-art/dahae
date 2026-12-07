import { NextResponse } from "next/server";
import { gatherAssistantFacts } from "@/lib/assistant-facts";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    lat?: number | null;
    lng?: number | null;
    sido?: string;
    sigungu?: string;
  };
  const lat = typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : null;
  const lng = typeof body.lng === "number" && Number.isFinite(body.lng) ? body.lng : null;
  const facts = await gatherAssistantFacts({
    text: body.text ?? "",
    lat,
    lng,
    sido: body.sido,
    sigungu: body.sigungu,
  });
  return NextResponse.json(facts);
}
