import { NextResponse } from "next/server";
import { listPayments, readSubscription, requestCancel } from "@/lib/billing";
import { cleanDeviceId } from "@/lib/device";

export async function GET(request: Request) {
  const deviceId = cleanDeviceId(new URL(request.url).searchParams.get("deviceId"));
  const current = deviceId ? await readSubscription(deviceId) : null;
  const payments = deviceId ? await listPayments(deviceId) : [];
  return NextResponse.json({
    plan: current?.plan ?? "free",
    until: current?.until ?? null,
    payments,
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { deviceId?: string; action?: string } | null;
  const deviceId = cleanDeviceId(body?.deviceId);
  if (!deviceId || body?.action !== "cancel") {
    return NextResponse.json({ error: "해지할 구독을 찾지 못했어요." }, { status: 400 });
  }
  const ok = await requestCancel(deviceId);
  if (!ok) return NextResponse.json({ error: "해지 요청을 저장하지 못했어요." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
