import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-4 bg-[var(--paper)] px-6">
      <h1 className="text-[1.6rem] font-black text-[var(--green)]">페이지를 찾지 못했어요</h1>
      <Link href="/" className="inline-flex min-h-12 items-center font-black text-[var(--green)]">
        처음으로
      </Link>
    </main>
  );
}
