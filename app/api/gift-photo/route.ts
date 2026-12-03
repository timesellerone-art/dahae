import { NextResponse } from "next/server";
import { readGiftPhoto, saveGiftPhoto } from "@/lib/gift-photos";

export const instant = false;

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  let body: { imageBase64?: string; mimeType?: string };
  try {
    body = (await request.json()) as { imageBase64?: string; mimeType?: string };
  } catch {
    return NextResponse.json({ error: "사진이 필요해요." }, { status: 400 });
  }
  const mimeType = body.mimeType?.trim().toLowerCase() || "image/jpeg";
  const imageBase64 = body.imageBase64?.replace(/\s/g, "") ?? "";
  if (!ALLOWED.has(mimeType) || imageBase64.length < 32 || imageBase64.length > 5_500_000) {
    return NextResponse.json({ error: "사진을 올리지 못했어요." }, { status: 400 });
  }
  const bytes = Buffer.from(imageBase64, "base64");
  if (bytes.length < 32) return NextResponse.json({ error: "사진을 올리지 못했어요." }, { status: 400 });
  const id = await saveGiftPhoto(bytes, mimeType);
  return NextResponse.json({ id, url: `https://dahae-omega.vercel.app/api/gift-photo/${id}` });
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const photo = await readGiftPhoto(id);
  if (!photo) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.contentType || "image/jpeg",
      "Cache-Control": "public, max-age=1800",
    },
  });
}
