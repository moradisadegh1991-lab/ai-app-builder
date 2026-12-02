"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage, type AppLanguage } from "./LanguageProvider";
import { Icon, type IconName } from "./ui/Icon";

const NAV_ITEMS: { href: string; labels: Record<AppLanguage, string>; icon: IconName }[] = [
  { href: "/dashboard", labels: { fa: "پروژه‌ها", ar: "المشاريع", en: "Projects" }, icon: "grid" },
  { href: "/developer", labels: { fa: "پنل توسعه‌دهنده", ar: "لوحة المطوّر", en: "Developer" }, icon: "terminal" },
  { href: "/guides", labels: { fa: "راهنماها", ar: "الأدلة", en: "Guides" }, icon: "book" },
  { href: "/settings", labels: { fa: "اتصال‌ها", ar: "الاتصالات", en: "Connections" }, icon: "settings" },
  { href: "/pricing", labels: { fa: "طرح‌ها", ar: "الباقات", en: "Pricing" }, icon: "credit-card" },
];

function isActive(pathname: string, href: string) {
  // A project workspace belongs to "پروژه‌ها".
  if (href === "/dashboard" && pathname.startsWith("/projects/")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function HeaderNavigation({ variant }: { variant: "desktop" | "mobile" }) {
  const pathname = usePathname() || "";
  const { lang } = useLanguage();

  return (
    <nav
      aria-label={variant === "desktop" ? "منوی اصلی" : "منوی اصلی (موبایل)"}
      className={variant === "desktop" ? "hidden items-center gap-1 md:flex" : "no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-2 md:hidden"}
    >
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(pathname, item.href) ? "page" : undefined}
          className="nav-link shrink-0"
        >
          <Icon name={item.icon} size={16} />
          {item.labels[lang]}
        </Link>
      ))}
    </nav>
  );
}
