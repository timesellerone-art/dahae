import { NextResponse } from "next/server";
import { readGiftPhoto } from "@/lib/gift-photos";

export const instant = false;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = await readGiftPhoto(id);
  if (!photo) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.contentType || "image/jpeg",
      "Cache-Control": "public, max-age=1800",
    },
  });
}
