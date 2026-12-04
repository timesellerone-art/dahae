import { connection } from "next/server";
import { NextResponse } from "next/server";
import { createNaverState, NAVER_NEXT_COOKIE, NAVER_STATE_COOKIE, naverAuthorizeUrl, naverEnv } from "@/lib/naver-oauth";

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const origin = url.origin;
  const next = url.searchParams.get("next") || "/";
  if (!naverEnv()) {
    const back = new URL(next, origin);
    back.searchParams.set("authError", "네이버 로그인 키를 아직 이 프로젝트에 연결하지 않았어요.");
    return NextResponse.redirect(back);
  }
  const state = createNaverState();
  const response = NextResponse.redirect(naverAuthorizeUrl(origin, state));
  const secure = origin.startsWith("https://");
  response.cookies.set(NAVER_STATE_COOKIE, encodeURIComponent(state), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 600 });
  response.cookies.set(NAVER_NEXT_COOKIE, encodeURIComponent(next), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 600 });
  return response;
}
