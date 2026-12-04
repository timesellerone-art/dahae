import { NextResponse } from "next/server";
import { readSubscription } from "@/lib/billing";
import { cleanDeviceId } from "@/lib/device";
import { findLink } from "@/lib/links";
import { describeQuota } from "@/lib/quota";

export async function GET(request: Request) {
  const deviceId = cleanDeviceId(new URL(request.url).searchParams.get("deviceId"));
  const snapshot = await describeQuota(deviceId, null);
  const plan = snapshot.plan;
  if (!deviceId) return NextResponse.json({ plan, until: null, remaining: snapshot.remaining });
  const sub = await readSubscription(deviceId);
  let until = sub?.until ?? null;
  if ((plan === "together" || plan === "together_unlimited") && !until) {
    const link = await findLink(deviceId);
    const partnerId =
      link?.status === "active" && link.member_device_id
        ? link.owner_device_id === deviceId
          ? link.member_device_id
          : link.owner_device_id
        : "";
    until = partnerId ? (await readSubscription(partnerId))?.until ?? null : null;
  }
  return NextResponse.json({ plan, until: plan === "free" ? null : until, remaining: snapshot.remaining });
}
