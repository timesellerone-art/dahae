import { NextResponse } from "next/server";
import { isGiftRequestId, metalLabel } from "@/lib/gift-labels";
import { readGiftRequest } from "@/lib/gift-requests";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!isGiftRequestId(id)) return NextResponse.json({ error: "요청을 찾지 못했어요." }, { status: 404 });
  const row = await readGiftRequest(id);
  if (!row) return NextResponse.json({ error: "요청을 찾지 못했어요." }, { status: 404 });
  return NextResponse.json({
    id: row.id,
    requestedPlan: row.requested_plan,
    requestedLabel: metalLabel(row.requested_plan),
    paidPlan: row.paid_plan,
    status: row.status,
  });
}
