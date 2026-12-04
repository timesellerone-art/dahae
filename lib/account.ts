import type { PaidPlan } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { sanitizeKakaoAuthorizeUrl } from "@/lib/kakao-oauth";
import { readUserProfile } from "@/lib/user-profile";
import { getSupabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";

export const ACCOUNT_STORAGE_KEY = "orba_account";
export const AUTH_PENDING_KEY = "orba_auth_pending";

export type AccountProviderName = "google" | "kakao" | "naver" | "phone";

export type OrbaAccount = {
  userId: string;
  provider: AccountProviderName;
  email: string;
  phone: string;
  name: string;
};

export type AuthPending =
  | { kind: "pay"; planId: PaidPlan; returnTo: string }
  | { kind: "join"; code: string; returnTo: string };

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeAccount(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function readAccount(): OrbaAccount | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNT_STORAGE_KEY) || "null") as OrbaAccount | null;
    if (!parsed?.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeAccount(account: OrbaAccount) {
  localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(account));
  emit();
}

export function hasAccount(): boolean {
  return Boolean(readAccount());
}

export function savePending(pending: AuthPending) {
  sessionStorage.setItem(AUTH_PENDING_KEY, JSON.stringify(pending));
}

export function readPending(): AuthPending | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(AUTH_PENDING_KEY) || "null") as AuthPending | null;
    if (!parsed || (parsed.kind !== "pay" && parsed.kind !== "join")) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPending() {
  sessionStorage.removeItem(AUTH_PENDING_KEY);
}

function providerOf(user: User): AccountProviderName {
  const raw = String(user.app_metadata?.provider || user.user_metadata?.provider || "").toLowerCase();
  if (raw.includes("kakao")) return "kakao";
  if (raw.includes("naver")) return "naver";
  if (raw.includes("phone")) return "phone";
  if (user.phone && !user.email) return "phone";
  if (raw.includes("google")) return "google";
  return user.phone ? "phone" : "google";
}

export function accountFromUser(user: User): OrbaAccount {
  const meta = user.user_metadata ?? {};
  const name = typeof meta.name === "string" && meta.name.trim() ? meta.name.trim() : "ORBA 회원";
  return {
    userId: user.id,
    provider: providerOf(user),
    email: user.email?.trim() || "",
    phone: user.phone?.trim() || (typeof meta.phone === "string" ? meta.phone : ""),
    name,
  };
}

export async function claimAccount(account: OrbaAccount, accessToken: string) {
  const profile = readUserProfile();
  await fetch("/api/account/claim", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      deviceId: getDeviceId(),
      provider: account.provider,
      ageGroup: profile?.ageGroup,
      gender: profile?.gender,
    }),
  });
}

export async function finishAccount(user: User, accessToken: string): Promise<OrbaAccount> {
  const account = accountFromUser(user);
  writeAccount(account);
  await claimAccount(account, accessToken);
  return account;
}

export async function restoreAccount(): Promise<OrbaAccount | null> {
  const existing = readAccount();
  const supabase = getSupabase();
  if (!supabase) return existing;
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session?.user) return existing;
  const account = accountFromUser(session.user);
  writeAccount(account);
  return account;
}

export async function startOAuth(provider: "google" | "kakao", returnTo: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase 익명 키가 없어 소셜 로그인을 시작할 수 없습니다.");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      skipBrowserRedirect: true,
      queryParams: provider === "kakao" ? { scope: "profile_nickname profile_image" } : undefined,
    },
  });
  if (error || !data.url) throw new Error(error?.message || "로그인을 시작하지 못했습니다.");
  sessionStorage.setItem("orba_auth_return", returnTo);
  const url = provider === "kakao" ? sanitizeKakaoAuthorizeUrl(data.url) : data.url;
  window.location.assign(url);
}

export function startNaver(returnTo: string) {
  sessionStorage.setItem("orba_auth_return", returnTo);
  window.location.assign(`/api/auth/naver?next=${encodeURIComponent(returnTo)}`);
}

export async function sendPhoneCode(phone: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase 익명 키가 없어 전화번호 로그인을 시작할 수 없습니다.");
  const { error } = await supabase.auth.signInWithOtp({ phone });
  if (error) throw new Error(error.message);
}

export async function verifyPhoneCode(phone: string, token: string): Promise<OrbaAccount> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase 익명 키가 없어 전화번호 로그인을 확인할 수 없습니다.");
  const { data, error } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });
  if (error || !data.user || !data.session) throw new Error(error?.message || "인증번호가 맞지 않습니다.");
  return finishAccount(data.user, data.session.access_token);
}

export async function completeAuthCallback(): Promise<string> {
  const supabase = getSupabase();
  const back = sessionStorage.getItem("orba_auth_return") || "/";
  if (!supabase) return back;
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  if (tokenHash) {
    const verified = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
    if (verified.error || !verified.data.user || !verified.data.session) throw new Error(verified.error?.message || "로그인 세션을 만들지 못했습니다.");
    await finishAccount(verified.data.user, verified.data.session.access_token);
    return params.get("next") || back;
  }
  if (code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(code);
    if (exchanged.error || !exchanged.data.user || !exchanged.data.session) throw new Error(exchanged.error?.message || "로그인 세션을 만들지 못했습니다.");
    await finishAccount(exchanged.data.user, exchanged.data.session.access_token);
  }
  return back;
}
