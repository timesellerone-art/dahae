import { NextResponse } from "next/server";
import { cleanDeviceId } from "@/lib/device";
import { createLink, findLink, joinLink } from "@/lib/links";

export async function GET(request: Request) {
  const deviceId = cleanDeviceId(new URL(request.url).searchParams.get("deviceId"));
  if (!deviceId) return NextResponse.json({ link: null });
  return NextResponse.json({ link: await findLink(deviceId) });
}

export async function POST(request: Request) {
  const body = (await request.json()) as { action?: string; deviceId?: string; code?: string };
  const deviceId = cleanDeviceId(body.deviceId);
  if (!deviceId) return NextResponse.json({ error: "기기 정보가 필요해요." }, { status: 400 });

  if (body.action === "create") {
    try {
      const link = await createLink(deviceId);
      return NextResponse.json({ link });
    } catch {
      return NextResponse.json({ error: "코드를 만들지 못했어요." }, { status: 500 });
    }
  }

  const joined = await joinLink(body.code ?? "", deviceId);
  if ("error" in joined) return NextResponse.json({ error: joined.error }, { status: joined.status });
  return NextResponse.json({ link: joined.link });
}
