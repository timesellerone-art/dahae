import { connection } from "next/server";
import { NextResponse } from "next/server";
import { exchangeNaverCode, fetchNaverProfile, NAVER_NEXT_COOKIE, NAVER_STATE_COOKIE } from "@/lib/naver-oauth";
import { getAdminSupabase } from "@/lib/supabase-admin";

function fail(origin: string, next: string, message: string) {
  const back = new URL(next, origin);
  back.searchParams.set("authError", message);
  const response = NextResponse.redirect(back);
  response.cookies.delete(NAVER_STATE_COOKIE);
  response.cookies.delete(NAVER_NEXT_COOKIE);
  return response;
}

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const cookie = request.headers.get("cookie") || "";
  const storedState = cookie.match(new RegExp(`${NAVER_STATE_COOKIE}=([^;]+)`))?.[1] ?? "";
  const next = decodeURIComponent(cookie.match(new RegExp(`${NAVER_NEXT_COOKIE}=([^;]+)`))?.[1] || "/");
  if (!code || !state || (storedState && decodeURIComponent(storedState) !== state)) {
    return fail(origin, next, "네이버 로그인 확인에 실패했습니다. 다시 시도해 주세요.");
  }
  const admin = getAdminSupabase();
  if (!admin) return fail(origin, next, "로그인 계정을 만들 관리자 키가 없습니다.");
  try {
    const accessToken = await exchangeNaverCode(code, state, origin);
    const profile = await fetchNaverProfile(accessToken);
    const linked = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: profile.email,
      options: {
        data: { provider: "naver", name: profile.name, phone: profile.phone, naver_id: profile.id },
      },
    });
    const tokenHash = linked.data.properties?.hashed_token;
    if (linked.error || !tokenHash) return fail(origin, next, linked.error?.message || "네이버 계정을 연결하지 못했습니다.");
    const callback = new URL("/auth/callback", origin);
    callback.searchParams.set("token_hash", tokenHash);
    callback.searchParams.set("type", "magiclink");
    callback.searchParams.set("next", next);
    const response = NextResponse.redirect(callback);
    response.cookies.delete(NAVER_STATE_COOKIE);
    response.cookies.delete(NAVER_NEXT_COOKIE);
    return response;
  } catch (error) {
    return fail(origin, next, error instanceof Error ? error.message : "네이버 로그인에 실패했습니다.");
  }
}
