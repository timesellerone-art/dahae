export const TOSS_SCRIPT = "https://js.tosspayments.com/v2/standard";

export type TossWidgets = {
  setAmount: (amount: { currency: string; value: number }) => Promise<void>;
  renderPaymentMethods: (options: { selector: string; variantKey?: string }) => Promise<void>;
  renderAgreement: (options: { selector: string; variantKey?: string }) => Promise<void>;
  requestPayment: (options: {
    orderId: string;
    orderName: string;
    successUrl: string;
    failUrl: string;
  }) => Promise<void>;
};

type TossPaymentsInstance = {
  widgets: (options: { customerKey: string }) => TossWidgets;
};

declare global {
  interface Window {
    TossPayments?: (clientKey: string) => TossPaymentsInstance;
  }
}

export function tossClientKey(): string {
  return process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY ?? "";
}

export function loadTossPayments(): Promise<void> {
  if (typeof window === "undefined" || !tossClientKey().trim()) return Promise.resolve();
  if (window.TossPayments) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-dahae-toss]");
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("결제 화면을 불러오지 못했어요.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = TOSS_SCRIPT;
    script.async = true;
    script.dataset.dahaeToss = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("결제 화면을 불러오지 못했어요."));
    document.head.appendChild(script);
  });
}

export function createOrderId(prefix = "plus"): string {
  const safe = prefix.replace(/[^a-z]/g, "").slice(0, 16) || "plus";
  return `${safe}${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}
