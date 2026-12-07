import { NextResponse } from "next/server";
import type { PaidPlan } from "@/lib/constants";
import { isGiftRequestId, metalLabel, planPrice } from "@/lib/gift-labels";
import { readGiftRequest } from "@/lib/gift-requests";
import { studyPackById } from "@/lib/study-packs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!isGiftRequestId(id)) return NextResponse.json({ error: "요청을 찾지 못했어요." }, { status: 404 });
  const row = await readGiftRequest(id);
  if (!row) return NextResponse.json({ error: "요청을 찾지 못했어요." }, { status: 404 });
  return NextResponse.json({
    id: row.id,
    requestedPlan: row.requested_plan,
    requestedLabel: studyPackById(row.requested_plan)?.label ?? metalLabel(row.requested_plan as PaidPlan),
    amount: studyPackById(row.requested_plan)?.amount ?? planPrice(row.requested_plan as PaidPlan),
    requesterUserId: row.requester_user_id,
    paidPlan: row.paid_plan,
    status: row.status,
  });
}
