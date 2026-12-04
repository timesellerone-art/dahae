const AUTHORIZE = "https://nid.naver.com/oauth2.0/authorize";
const TOKEN = "https://nid.naver.com/oauth2.0/token";
const PROFILE = "https://openapi.naver.com/v1/nid/me";

export const NAVER_STATE_COOKIE = "orba_naver_state";
export const NAVER_NEXT_COOKIE = "orba_naver_next";

function clean(value: string | undefined): string {
  const trimmed = value?.trim().replace(/^["']+|["']+$/g, "") ?? "";
  if (!trimmed || /YOUR_|placeholder/i.test(trimmed)) return "";
  return trimmed;
}

export function naverEnv(): { clientId: string; clientSecret: string } | null {
  const clientId = clean(process.env.NAVER_CLIENT_ID) || clean(process.env.NEXT_PUBLIC_NAVER_CLIENT_ID);
  const clientSecret = clean(process.env.NAVER_CLIENT_SECRET);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function publicNaverClientId(): string {
  return clean(process.env.NEXT_PUBLIC_NAVER_CLIENT_ID) || clean(process.env.NAVER_CLIENT_ID);
}

export function createNaverState(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function naverAuthorizeUrl(origin: string, state: string): string {
  const env = naverEnv();
  const url = new URL(AUTHORIZE);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", env?.clientId || "");
  url.searchParams.set("redirect_uri", `${origin}/api/auth/naver/callback`);
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeNaverCode(code: string, state: string, origin: string): Promise<string> {
  const env = naverEnv();
  if (!env) throw new Error("네이버 로그인 키가 없습니다.");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: env.clientId,
    client_secret: env.clientSecret,
    code,
    state,
    redirect_uri: `${origin}/api/auth/naver/callback`,
  });
  const response = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body,
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as { access_token?: string; error_description?: string; error?: string } | null;
  const accessToken = payload?.access_token?.trim() ?? "";
  if (!response.ok || !accessToken) throw new Error(payload?.error_description || payload?.error || "네이버 토큰을 받지 못했습니다.");
  return accessToken;
}

export async function fetchNaverProfile(accessToken: string): Promise<{ id: string; email: string; name: string; phone: string }> {
  const response = await fetch(PROFILE, { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
  const payload = (await response.json().catch(() => null)) as {
    resultcode?: string;
    message?: string;
    response?: { id?: string; email?: string; name?: string; nickname?: string; mobile?: string };
  } | null;
  const profile = payload?.response;
  const id = profile?.id?.trim() ?? "";
  if (!response.ok || payload?.resultcode !== "00" || !id) throw new Error(payload?.message || "네이버 프로필을 가져오지 못했습니다.");
  const email = profile?.email?.includes("@") ? profile.email.trim().toLowerCase() : `naver.${id}@orba.oauth.local`;
  return {
    id,
    email,
    name: profile?.name?.trim() || profile?.nickname?.trim() || "네이버 회원",
    phone: profile?.mobile?.trim() || "",
  };
}
