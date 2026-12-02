import { NextResponse } from "next/server";
import { grantReward } from "@/lib/billing";
import { cleanDeviceId } from "@/lib/device";

export async function POST(request: Request) {
  const body = (await request.json()) as { deviceId?: string };
  const deviceId = cleanDeviceId(body.deviceId);
  const result = await grantReward(deviceId);
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 400 });
  return NextResponse.json({ ok: true, bonus: result.bonus });
}
