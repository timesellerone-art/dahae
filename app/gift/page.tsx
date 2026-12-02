import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppShell } from "@/components/app-shell";
import { GiftJump } from "@/components/gift-jump";
import { coupangPartnersUrl } from "@/lib/coupang";

export const instant = false;

const GIFT_ORIGIN = "https://dahae-omega.vercel.app";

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

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}): Promise<Metadata> {
  const item = first((await searchParams).item).slice(0, 80) || "선물";
  const title = `${item} 사주세요!`;
  return {
    title,
    openGraph: {
      title,
      images: [`${GIFT_ORIGIN}/api/og/gift?item=${encodeURIComponent(item)}`],
    },
  };
}

export default async function GiftPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}) {
  const query = await searchParams;
  const item = first(query.item).slice(0, 80);
  const type = first(query.type).slice(0, 40);
  const msg = first(query.msg).slice(0, 180);
  const userAgent = (await headers()).get("user-agent")?.toLowerCase() ?? "";
  const crawler = userAgent.includes("kakaotalk") || userAgent.includes("scrap") || userAgent.includes("bot");
  const name = item || "이 상품";
  const keyword = type === "food" || name.includes("기프티콘") ? (name.includes("기프티콘") ? name : `${name} 기프티콘`) : name;
  const coupangUrl = coupangPartnersUrl(keyword);
  if (!crawler && item && type !== "voucher") {
    return (
      <AppShell>
        <GiftJump url={coupangUrl} />
      </AppShell>
    );
  }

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
