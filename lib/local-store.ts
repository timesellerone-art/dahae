export type LocalMemo = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
};

const MEMO_KEY = "dahae-memos";
const PLAN_KEY = "dahae-plan-until";
const memoListeners = new Set<() => void>();
const planListeners = new Set<() => void>();

function emit(listeners: Set<() => void>) {
  listeners.forEach((listener) => listener());
}

function readMemos(): LocalMemo[] {
  try {
    const raw = localStorage.getItem(MEMO_KEY);
    const parsed = raw ? (JSON.parse(raw) as LocalMemo[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMemos(memos: LocalMemo[]) {
  localStorage.setItem(MEMO_KEY, JSON.stringify(memos.slice(0, 100)));
  emit(memoListeners);
}

export function subscribeMemos(listener: () => void) {
  memoListeners.add(listener);
  return () => memoListeners.delete(listener);
}

export function memoSnapshot() {
  return localStorage.getItem(MEMO_KEY) ?? "[]";
}

export function emptyMemoSnapshot() {
  return "[]";
}

export function listLocalMemos(): LocalMemo[] {
  return readMemos().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function saveLocalMemo(body: string, title = "메모"): LocalMemo {
  const memo: LocalMemo = {
    id: crypto.randomUUID(),
    title: title.slice(0, 40),
    body: body.slice(0, 2000),
    createdAt: new Date().toISOString(),
  };
  writeMemos([memo, ...readMemos()]);
  return memo;
}

export function deleteLocalMemo(id: string) {
  writeMemos(readMemos().filter((memo) => memo.id !== id));
}

export type ClientPlan = "free" | "plus" | "together" | "together_unlimited" | "oneta_pass";

type PlanState = { plan: ClientPlan; until: string; active: boolean };

function readPlan(): PlanState {
  try {
    const raw = localStorage.getItem("dahae-plan");
    if (raw) {
      const parsed = JSON.parse(raw) as { plan?: string; until?: string };
      const until = typeof parsed.until === "string" ? parsed.until : "";
      const named =
        parsed.plan === "unlimited" || parsed.plan === "together_unlimited"
          ? "together_unlimited"
          : parsed.plan === "oneta_pass"
            ? "oneta_pass"
            : parsed.plan === "together" || parsed.plan === "plus"
              ? parsed.plan
              : "free";
      const active = Boolean(until) && new Date(until).getTime() > Date.now();
      return { plan: active ? named : "free", until, active };
    }
  } catch {
    // 예전 값이면 아래 날짜 키를 본다.
  }
  const until = localStorage.getItem(PLAN_KEY) ?? "";
  const active = Boolean(until) && !Number.isNaN(new Date(until).getTime()) && new Date(until).getTime() > Date.now();
  return { plan: active ? "plus" : "free", until, active };
}

export function setActivePlan(plan: Exclude<ClientPlan, "free">, until: string) {
  localStorage.setItem("dahae-plan", JSON.stringify({ plan, until }));
  emit(planListeners);
}

export function subscribePlan(listener: () => void) {
  planListeners.add(listener);
  return () => planListeners.delete(listener);
}

export function planSnapshot() {
  return JSON.stringify(readPlan());
}

export function emptyPlanSnapshot() {
  return JSON.stringify({ plan: "free" satisfies ClientPlan, until: "", active: false });
}

export function planHeader(): ClientPlan | null {
  const plan = readPlan();
  return plan.active && plan.plan !== "free" ? plan.plan : null;
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}
