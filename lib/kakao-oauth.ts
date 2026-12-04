const KAKAO_PROFILE_SCOPES = ["profile_nickname", "profile_image"] as const;
const BLOCKED = /account_ci|account_email|^email$|phone_number|gender|age_range|birthday|birthyear|talk_message|^friends$/i;

function scopesOf(raw: string | null): string[] {
  if (!raw) return [];
  return raw.split(/[+\s,]+/).map((item) => item.trim()).filter(Boolean);
}

export function sanitizeKakaoAuthorizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const kept = scopesOf(parsed.searchParams.get("scope")).filter((scope) => !BLOCKED.test(scope) && KAKAO_PROFILE_SCOPES.includes(scope as (typeof KAKAO_PROFILE_SCOPES)[number]));
    parsed.searchParams.set("scope", (kept.length > 0 ? kept : [...KAKAO_PROFILE_SCOPES]).join(" "));
    return parsed.toString();
  } catch {
    return url;
  }
}
