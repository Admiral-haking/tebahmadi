"use client";

import { BookOpenText, Info, MessageCircle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/blog", label: "وبلاگ", icon: BookOpenText },
  { href: "/page/about", label: "درباره ما", icon: Info },
  { href: "/page/licenses", label: "مجوزها", icon: ShieldCheck },
  { href: "/page/contact", label: "تماس با ما", icon: MessageCircle },
];

export default function DesktopMenu() {
  const pathname = usePathname();

  return (
    <nav aria-label="اطلاعات فروشگاه" className="teb-desktop-menu">
      {links.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname?.startsWith(`${href}/`);

        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}>
            <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
