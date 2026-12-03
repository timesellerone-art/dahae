"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CreditCard, House, StickyNote, Users } from "lucide-react";

const TABS = [
  { href: "/", label: "홈", icon: House },
  { href: "/memos", label: "메모", icon: StickyNote },
  { href: "/family", label: "함께 쓰기", icon: Users },
  { href: "/pricing", label: "요금제", icon: CreditCard },
] as const;

export function TabBar() {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 mx-auto grid w-full max-w-lg shrink-0 grid-cols-4 bg-white/95 px-1 pt-1.5 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_30px_-20px_rgba(31,41,55,0.45)] backdrop-blur-xl">
      {TABS.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            onClick={(event) => {
              if (active) return;
              if (pathname === "/") {
                sessionStorage.setItem("dahae-from-home", "1");
                return;
              }
              event.preventDefault();
              if (href === "/") {
                if (window.history.length > 1) window.history.back();
                else router.replace("/");
                return;
              }
              sessionStorage.setItem("dahae-from-home", "1");
              router.replace(href);
            }}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[12px] font-bold whitespace-nowrap ${
              active ? "text-[#1B4332]" : "text-[#9CA3AF]"
            }`}
          >
            <Icon size={20} strokeWidth={active ? 2.5 : 2} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
