import { NextResponse } from "next/server";
import { reverseGeocode } from "@/lib/geo";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "위치 좌표가 필요해요." }, { status: 400 });
  }
  const area = await reverseGeocode(lat, lng);
  if (!area) return NextResponse.json({ lat, lng, sido: "", sigungu: "", label: "" });
  return NextResponse.json(area);
}
