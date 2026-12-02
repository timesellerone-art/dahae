import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { coupangPartnersUrl } from "@/lib/coupang";

export const metadata: Metadata = { title: "상품 조르기" };
export const instant = false;

function first(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

function typeLabel(type: string): string {
  if (type === "food") return "맛있는 거 · 기프티콘";
  if (type === "pass" || type === "voucher") return "이용권";
  if (type === "shopping") return "상품";
  return type || "상품";
}

export default async function GiftAskPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}) {
  const query = await searchParams;
  const item = first(query.item).slice(0, 80);
  const type = first(query.type).slice(0, 40);
  const msg = first(query.msg).slice(0, 180);
  if (item && type !== "voucher") {
    redirect(coupangPartnersUrl(type === "food" ? `${item} 기프티콘` : item));
  }

  const name = item || "이 상품";
  const coupangUrl = coupangPartnersUrl(name);

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8">
        <p className="font-bold text-[var(--green)]">{typeLabel(type)}</p>
        <h1 className="text-[1.8rem] leading-tight font-black tracking-[-0.03em] text-[var(--charcoal)]">{name}</h1>
        <p className="text-[1.35rem] leading-snug font-bold">{msg || `${name} 하나만 사 주세요.`}</p>
        <a
          href={coupangUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-auto inline-flex min-h-14 items-center justify-center rounded-2xl bg-[var(--green)] px-4 text-center font-black text-white"
        >
          쿠팡에서 바로 사주기
        </a>
        <p className="text-center text-[0.85rem] font-medium text-[var(--charcoal)]">
          쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.
        </p>
      </main>
    </AppShell>
  );
}
