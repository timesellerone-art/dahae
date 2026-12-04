import { connection } from "next/server";
import { NextResponse } from "next/server";
import { cleanDeviceId } from "@/lib/device";
import { parseUserProfile } from "@/lib/user-profile";
import { getAdminSupabase } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  await connection();
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    deviceId?: string;
    provider?: string;
    ageGroup?: string;
    gender?: string;
  } | null;
  const deviceId = cleanDeviceId(body?.deviceId);
  const profile = parseUserProfile(body);
  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ saved: "device" });
  const verified = await admin.auth.getUser(token);
  const user = verified.data.user;
  if (verified.error || !user) return NextResponse.json({ error: "로그인 세션을 확인하지 못했습니다." }, { status: 401 });

  let ageGroup = profile?.ageGroup ?? "";
  let gender = profile?.gender ?? "";
  if (deviceId && (!ageGroup || !gender)) {
    const stored = await admin.from("orba_user_profiles").select("age_group, gender").eq("device_id", deviceId).maybeSingle();
    ageGroup = ageGroup || String(stored.data?.age_group || "");
    gender = gender || String(stored.data?.gender || "");
  }

  let freeUses: number | null = null;
  if (deviceId) {
    const usage = await admin.from("usage_logs").select("id", { count: "exact", head: true }).eq("device_id", deviceId);
    if (!usage.error && usage.count != null) freeUses = usage.count;
    await admin.from("usage_logs").update({ user_id: user.id }).eq("device_id", deviceId);
  }

  await admin.auth.admin.updateUserById(user.id, {
    user_metadata: {
      ...user.user_metadata,
      provider: body?.provider || user.user_metadata?.provider,
      age_group: ageGroup,
      gender,
      device_id: deviceId,
      free_uses: freeUses,
    },
  });

  const saved = await admin.from("orba_accounts").upsert(
    {
      user_id: user.id,
      device_id: deviceId,
      provider: body?.provider || "",
      email: user.email || "",
      phone: user.phone || "",
      age_group: ageGroup,
      gender,
      free_uses: freeUses,
      linked_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  return NextResponse.json({ saved: saved.error ? "auth" : "db", ageGroup, gender, freeUses });
}
