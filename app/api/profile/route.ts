import { connection } from "next/server";
import { NextResponse } from "next/server";
import { cleanDeviceId } from "@/lib/device";
import { parseUserProfile } from "@/lib/user-profile";
import { getAdminSupabase } from "@/lib/supabase-admin";

function deviceOf(value: unknown): string {
  return cleanDeviceId(value);
}

export async function GET(request: Request) {
  await connection();
  const deviceId = deviceOf(new URL(request.url).searchParams.get("deviceId"));
  if (!deviceId) return NextResponse.json({ profile: null });
  const db = getAdminSupabase();
  if (!db) return NextResponse.json({ profile: null });
  const { data, error } = await db
    .from("orba_user_profiles")
    .select("age_group, gender")
    .eq("device_id", deviceId)
    .maybeSingle();
  if (error || !data) return NextResponse.json({ profile: null });
  const profile = parseUserProfile({ ageGroup: data.age_group, gender: data.gender });
  return NextResponse.json({ profile });
}

export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as { deviceId?: string; ageGroup?: string; gender?: string } | null;
  const deviceId = deviceOf(body?.deviceId);
  const profile = parseUserProfile(body);
  if (!deviceId || !profile) {
    return NextResponse.json({ error: "연령대와 성별을 확인해 주세요." }, { status: 400 });
  }
  const db = getAdminSupabase();
  if (!db) return NextResponse.json({ saved: "device" });
  const { error } = await db.from("orba_user_profiles").upsert(
    {
      device_id: deviceId,
      age_group: profile.ageGroup,
      gender: profile.gender,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "device_id" },
  );
  if (error) {
    return NextResponse.json({
      saved: "device",
      supabase: { message: error.message, details: error.details, hint: error.hint, code: error.code },
    });
  }
  return NextResponse.json({ saved: "db", profile });
}
