import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { cleanGiftItem } from "@/lib/gift-route";

export const instant = false;

function first(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; pid?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}): Promise<Metadata> {
  const query = await searchParams;
  const item = cleanGiftItem(first(query.item)) || "선물";
  const pid = first(query.pid).toLowerCase();
  const title = `${item} 사주세요!`;
  const description = "선물 요청을 확인해요.";
  const image = /^[a-f0-9]{32}$/.test(pid)
    ? `https://dahae-omega.vercel.app/api/gift-photo?id=${pid}`
    : `https://dahae-omega.vercel.app/api/gift-image?item=${encodeURIComponent(item)}`;
  return {
    title,
    description,
    openGraph: { title, description, images: [image] },
  };
}

export default async function GiftPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[]; pid?: string | string[]; type?: string | string[]; msg?: string | string[] }>;
}) {
  const query = await searchParams;
  const item = cleanGiftItem(first(query.item));
  const type = first(query.type).slice(0, 40);
  if (item && type !== "voucher") {
    return (
      <AppShell>
        <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8">
          <h1 className="text-[1.8rem] leading-tight font-black tracking-[-0.03em] text-[var(--charcoal)]">{item} 사주세요</h1>
          <p className="text-[1.35rem] leading-snug font-bold">선물 요청을 확인했어요.</p>
        </main>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8">
        <h1 className="text-[1.8rem] leading-tight font-black tracking-[-0.03em] text-[var(--charcoal)]">선물</h1>
        <p className="text-[1.35rem] leading-snug font-bold">상품 이름을 보내 주세요.</p>
      </main>
    </AppShell>
  );
}
