import { NextResponse } from "next/server";
import { cleanDeviceId } from "@/lib/device";
import { isPaidPlan } from "@/lib/gift-labels";
import { createGiftRequest } from "@/lib/gift-requests";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { deviceId?: string; plan?: string } | null;
  const deviceId = cleanDeviceId(body?.deviceId);
  const plan = body?.plan;
  if (!deviceId || !isPaidPlan(plan)) {
    return NextResponse.json({ error: "조르기 정보를 만들지 못했어요." }, { status: 400 });
  }
  const created = await createGiftRequest(deviceId, plan);
  if (!created) return NextResponse.json({ error: "조르기 링크를 만들지 못했어요." }, { status: 500 });
  return NextResponse.json({ id: created.id, requestedPlan: created.requested_plan });
}
