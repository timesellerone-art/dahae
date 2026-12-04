import Link from "next/link";
import { BUSINESS } from "@/lib/business";

const LINKS = [
  { href: "/legal/terms", label: "이용약관" },
  { href: "/legal/privacy", label: "개인정보처리방침" },
  { href: "/legal/refund", label: "환불·청약철회 정책" },
] as const;

export function BusinessFooter() {
  return (
    <footer className="shrink-0 px-5 pt-3 pb-2 text-[11px] leading-relaxed text-[#6B7280]">
      <p>
        {BUSINESS.name} · 대표 {BUSINESS.owner}
      </p>
      <p>
        {BUSINESS.registrationNumber} · {BUSINESS.mailOrderNumber}
      </p>
      <p>{BUSINESS.address}</p>
      <p>고객센터 {BUSINESS.support}</p>
      <p className="mt-1 flex flex-wrap gap-x-3">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="underline">
            {link.label}
          </Link>
        ))}
      </p>
    </footer>
  );
}
