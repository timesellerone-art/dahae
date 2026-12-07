import { NextResponse } from "next/server";
import { cleanDeviceId } from "@/lib/device";
import { studyBalance } from "@/lib/study-credits";

export async function GET(request: Request) {
  const deviceId = cleanDeviceId(new URL(request.url).searchParams.get("deviceId"));
  if (!deviceId) return NextResponse.json({ credits: 0 });
  const credits = await studyBalance(deviceId);
  return NextResponse.json({ credits });
}
