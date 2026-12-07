import { NextResponse } from "next/server";
import { activateSubscription } from "@/lib/billing";
import { isPairPlan, ONETA_PRICE, PLUS_DAYS, PLUS_PRICE, TOGETHER_PRICE, TOGETHER_UNLIMITED_PRICE, type PaidPlan } from "@/lib/constants";
import { cleanDeviceId } from "@/lib/device";
import { isGiftRequestId } from "@/lib/gift-labels";
import { completeGiftRequest, readGiftRequest } from "@/lib/gift-requests";
import { ensureLinkForPayment } from "@/lib/links";
import { addStudyCredits } from "@/lib/study-credits";
import { studyPackByAmount } from "@/lib/study-packs";

function planOf(amount: number): PaidPlan | null {
  if (amount === PLUS_PRICE) return "plus";
  if (amount === TOGETHER_PRICE) return "together";
  if (amount === TOGETHER_UNLIMITED_PRICE) return "together_unlimited";
  if (amount === ONETA_PRICE) return "oneta_pass";
  return null;
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    paymentKey?: string;
    orderId?: string;
    amount?: number;
    deviceId?: string;
    recipientId?: string;
    payerDeviceId?: string;
    giftRequestId?: string;
  };
  const paymentKey = body.paymentKey?.trim() ?? "";
  const orderId = body.orderId?.trim() ?? "";
  const amount = Number(body.amount);
  const pack = studyPackByAmount(amount);
  const plan = planOf(amount);
  const payer = cleanDeviceId(body.payerDeviceId) || cleanDeviceId(body.deviceId);
  const giftId = isGiftRequestId(body.giftRequestId ?? "") ? body.giftRequestId ?? "" : "";
  const gift = giftId ? await readGiftRequest(giftId) : null;
  if (giftId && !gift) {
    return NextResponse.json({ error: "조르기 요청을 찾지 못했어요." }, { status: 404 });
  }
  const recipient = gift?.requester_user_id || cleanDeviceId(body.recipientId) || payer;
  if (!paymentKey || !orderId || (!plan && !pack) || !recipient) {
    return NextResponse.json({ error: "결제 정보가 맞지 않아요." }, { status: 400 });
  }
  const secret = process.env.TOSS_SECRET_KEY;
  if (!secret) {
    return NextResponse.json({ error: "결제 확인 연결이 아직 없어요." }, { status: 500 });
  }
  const auth = Buffer.from(`${secret}:`).toString("base64");
  const confirm = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ paymentKey, orderId, amount }),
  });
  const payload = (await confirm.json()) as { message?: string };
  if (!confirm.ok) {
    return NextResponse.json({ error: payload.message || "결제 확인에 실패했어요." }, { status: 400 });
  }
  if (pack) {
    if (giftId) {
      const saved = await completeGiftRequest(giftId, pack.id);
      if (!saved) return NextResponse.json({ error: "조르기 요청을 마치지 못했어요." }, { status: 500 });
    }
    const studyCredits = await addStudyCredits(recipient, pack.credits);
    const until = new Date(Date.now() + pack.days * 24 * 60 * 60 * 1000).toISOString();
    return NextResponse.json({ ok: true, plan: pack.id, studyCredits, currentPeriodEnd: until });
  }
  if (!plan) {
    return NextResponse.json({ error: "결제 정보가 맞지 않아요." }, { status: 400 });
  }
  if (giftId) {
    const saved = await completeGiftRequest(giftId, plan);
    if (!saved) return NextResponse.json({ error: "조르기 요청을 마치지 못했어요." }, { status: 500 });
  }
  const periodEnd = new Date(Date.now() + PLUS_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await activateSubscription({
    deviceId: recipient,
    plan,
    until: periodEnd,
    orderId,
    paymentKey,
    amount,
  });
  const isGift = Boolean(cleanDeviceId(body.recipientId)) || orderId.startsWith("gift");
  const shared = isPairPlan(plan);
  let connectCode: string | null = null;
  if (!gift && (isGift || shared)) {
    const member = payer && payer !== recipient ? payer : null;
    connectCode = await ensureLinkForPayment(recipient, member);
    if (shared && member) {
      await activateSubscription({
        deviceId: member,
        plan,
        until: periodEnd,
        orderId: `share${connectCode}`,
        paymentKey: `share${paymentKey}`.slice(0, 80),
        amount,
      });
    }
  }
  return NextResponse.json({ ok: true, plan, currentPeriodEnd: periodEnd, connectCode });
}
