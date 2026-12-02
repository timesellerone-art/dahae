import { NextResponse } from "next/server";
import { findPlaces, type PlaceKind } from "@/lib/pharmacy";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const kindParam = url.searchParams.get("kind");
  const kind: PlaceKind =
    kindParam === "hospital" || kindParam === "emergency" || kindParam === "pharmacy" ? kindParam : "pharmacy";
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "위치 좌표가 필요해요." }, { status: 400 });
  }
  const result = await findPlaces(kind, lat, lng);
  return NextResponse.json(result);
}
