import { FREE_DAILY_LIMIT } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { setActivePlan } from "@/lib/local-store";
import { seoulDay } from "@/lib/seoul-time";

const REMAIN_KEY = "dahae-free-remain";

let label = "무광고 3회 남음";
let adFreeRemaining = 3;
let hydrated = false;
const listeners = new Set<() => void>();

function readStored(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(REMAIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { day?: string; remaining?: number };
    if (parsed.day !== seoulDay() || typeof parsed.remaining !== "number") return null;
    return Math.max(0, Math.min(FREE_DAILY_LIMIT, Math.floor(parsed.remaining)));
  } catch {
    return null;
  }
}

function writeStored(remaining: number) {
  if (typeof window === "undefined") return;
  localStorage.setItem(REMAIN_KEY, JSON.stringify({ day: seoulDay(), remaining }));
}

export function hydrateRemain() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  const stored = readStored();
  if (stored == null) return;
  adFreeRemaining = stored;
  setRemainLabel(stored > 0 ? `무광고 ${stored}회 남음` : "광고 보고 무제한");
}

export function adFreeLeft() {
  hydrateRemain();
  return adFreeRemaining;
}

export function applyFreeRemaining(remaining: number) {
  const next = Math.max(0, Math.min(FREE_DAILY_LIMIT, Math.floor(remaining)));
  adFreeRemaining = next;
  writeStored(next);
  setRemainLabel(next > 0 ? `무광고 ${next}회 남음` : "광고 보고 무제한");
}

export function noteAdFreeSpend() {
  if (adFreeRemaining <= 0) return;
  applyFreeRemaining(adFreeRemaining - 1);
}

export function restoreAdFreeSpend() {
  if (adFreeRemaining >= FREE_DAILY_LIMIT) return;
  applyFreeRemaining(adFreeRemaining + 1);
}

export function subscribeRemain(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function remainSnapshot() {
  return label;
}

export function emptyRemainSnapshot() {
  return "무광고 3회 남음";
}

function setRemainLabel(next: string) {
  if (next === label) return;
  label = next;
  listeners.forEach((listener) => listener());
}

export async function refreshAccount() {
  const response = await fetch(`/api/plan?deviceId=${encodeURIComponent(getDeviceId())}`);
  if (!response.ok) return;
  const data = (await response.json()) as { plan?: string; until?: string | null; remaining?: number };
  const paid = data.plan === "plus" || data.plan === "together" || data.plan === "together_unlimited" || data.plan === "oneta_pass" || data.plan === "unlimited";
  if (data.plan === "unlimited" || data.plan === "together_unlimited") {
    setRemainLabel("무제한");
    if (data.until) setActivePlan("together_unlimited", data.until);
    return;
  }
  if (data.plan === "oneta_pass") {
    setRemainLabel(typeof data.remaining === "number" ? `정밀 풀이 ${data.remaining}회 남음` : "정밀 풀이 하루 60회");
    if (data.until) setActivePlan("oneta_pass", data.until);
    return;
  }
  if (typeof data.remaining === "number") {
    if (paid) {
      setRemainLabel(`오늘 ${data.remaining}회 남음`);
    } else {
      hydrateRemain();
      const stored = readStored();
      const held = stored == null ? adFreeRemaining : Math.min(adFreeRemaining, stored);
      applyFreeRemaining(Math.min(data.remaining, held));
    }
  }
  if (paid && data.until) {
    setActivePlan(data.plan === "together" ? "together" : "plus", data.until);
  }
}
