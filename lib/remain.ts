import { FREE_DAILY_LIMIT } from "@/lib/constants";
import { getDeviceId } from "@/lib/device";
import { setActivePlan } from "@/lib/local-store";

let label = "무광고 3회 남음";
let adFreeRemaining = 3;
const listeners = new Set<() => void>();

export function adFreeLeft() {
  return adFreeRemaining;
}

export function noteAdFreeSpend() {
  if (adFreeRemaining <= 0) return;
  adFreeRemaining -= 1;
  setRemainLabel(adFreeRemaining > 0 ? `무광고 ${adFreeRemaining}회 남음` : "광고 보고 무제한");
}

export function restoreAdFreeSpend() {
  if (adFreeRemaining >= FREE_DAILY_LIMIT) return;
  adFreeRemaining += 1;
  setRemainLabel(`무광고 ${adFreeRemaining}회 남음`);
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
  const paid = data.plan === "plus" || data.plan === "together" || data.plan === "unlimited";
  if (data.plan === "unlimited") {
    setRemainLabel("무제한");
    if (data.until) setActivePlan("unlimited", data.until);
    return;
  }
  if (typeof data.remaining === "number") {
    if (paid) {
      setRemainLabel(`오늘 ${data.remaining}회 남음`);
    } else {
      adFreeRemaining = data.remaining;
      setRemainLabel(data.remaining > 0 ? `무광고 ${data.remaining}회 남음` : "광고 보고 무제한");
    }
  }
  if (paid && data.until) {
    setActivePlan(data.plan as "plus" | "together" | "unlimited", data.until);
  }
}
