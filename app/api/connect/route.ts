import { NextResponse } from "next/server";
import { activateSubscription, readSubscription, resolvePlan } from "@/lib/billing";
import { isPairPlan } from "@/lib/constants";
import { cleanDeviceId } from "@/lib/device";
import { findLinkByCode, joinLink } from "@/lib/links";

export async function POST(request: Request) {
  const body = (await request.json()) as { code?: string; deviceId?: string };
  const deviceId = cleanDeviceId(body.deviceId);
  const code = body.code ?? "";
  if (!deviceId) return NextResponse.json({ error: "기기 정보가 필요해요." }, { status: 400 });
  const preview = await findLinkByCode(code);
  if (preview) {
    const ownerPlan = await resolvePlan(preview.owner_device_id, null);
    if (!isPairPlan(ownerPlan)) {
      return NextResponse.json({ error: "2인 초대코드는 투게더와 투게더 무제한에서만 등록할 수 있어요." }, { status: 403 });
    }
  }
  const joined = await joinLink(code, deviceId);
  if ("error" in joined) return NextResponse.json({ error: joined.error }, { status: joined.status });
  const link = joined.link;
  const ownerSub = await readSubscription(link.owner_device_id);
  const memberSub = link.member_device_id ? await readSubscription(link.member_device_id) : null;
  const source = isPairPlan(ownerSub?.plan) ? ownerSub : isPairPlan(memberSub?.plan) ? memberSub : null;
  if (source && link.member_device_id) {
    const targets = [
      { id: link.owner_device_id, sub: ownerSub },
      { id: link.member_device_id, sub: memberSub },
    ];
    for (const target of targets) {
      if (isPairPlan(target.sub?.plan)) continue;
      await activateSubscription({
        deviceId: target.id,
        plan: source.plan,
        until: source.until,
        orderId: `share${link.invite_code}${target.id.replace(/-/g, "").slice(0, 8)}`,
        paymentKey: "link",
        amount: source.amount || 9900,
      });
    }
  }
  const mine = await readSubscription(deviceId);
  return NextResponse.json({
    ok: true,
    link,
    plan: mine?.plan ?? "free",
    currentPeriodEnd: mine?.until ?? null,
  });
}
