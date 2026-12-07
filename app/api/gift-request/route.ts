import { NextResponse } from "next/server";
import { normalizePaidPlan } from "@/lib/gift-labels";
import { createGiftRequest } from "@/lib/gift-requests";
import { studyPackById } from "@/lib/study-packs";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      deviceId?: string;
      requesterUserId?: string;
      plan?: string;
    } | null;
    const plan = studyPackById(body?.plan)?.id ?? normalizePaidPlan(body?.plan);
    if (!plan) {
      return NextResponse.json({ error: `요금제를 확인하지 못했어요. (${body?.plan ?? ""})` }, { status: 400 });
    }
    const created = await createGiftRequest(body?.requesterUserId || body?.deviceId || "", plan);
    if (!created.ok) {
      return NextResponse.json({ error: created.error, supabase: created.supabase }, { status: 500 });
    }
    return NextResponse.json({ id: created.request.id, requestedPlan: created.request.requested_plan });
  } catch (error) {
    const message = error instanceof Error ? error.message : "조르기 링크를 만들지 못했어요.";
    return NextResponse.json({ error: message, supabase: null }, { status: 500 });
  }
}
