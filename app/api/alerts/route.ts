import { NextResponse } from "next/server";
import { listAlerts } from "@/lib/alerts";
import { cleanDeviceId } from "@/lib/device";

export async function GET(request: Request) {
  const deviceId = cleanDeviceId(new URL(request.url).searchParams.get("deviceId"));
  return NextResponse.json({ alerts: await listAlerts(deviceId) });
}
