"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TabBar } from "glisse";
import { useLanguage, type AppLanguage } from "./LanguageProvider";
import { Icon, type IconName } from "./ui/Icon";

const NAV_ITEMS: { href: string; labels: Record<AppLanguage, string>; icon: IconName }[] = [
  { href: "/dashboard", labels: { fa: "پروژه‌ها", ar: "المشاريع", en: "Projects" }, icon: "grid" },
  { href: "/showcase", labels: { fa: "نمونه‌کارها", ar: "المعرض", en: "Showcase" }, icon: "sparkles" },
  { href: "/account", labels: { fa: "پنل کاربری", ar: "حسابي", en: "Account" }, icon: "user" },
  { href: "/affiliate", labels: { fa: "همکاری در فروش", ar: "التسويق بالعمولة", en: "Affiliate" }, icon: "sparkles" },
  { href: "/developer", labels: { fa: "توسعه‌دهنده", ar: "المطوّر", en: "Developer" }, icon: "terminal" },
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

  if (variant === "mobile") {
    // Mobile navigation lives in NavDrawer so the header never adds a second horizontal scroller.
    return null;
  }

  const activeItem = NAV_ITEMS.find((item) => isActive(pathname, item.href))?.href ?? null;

  return (
    <nav
      aria-label={lang === "en" ? "Main navigation" : lang === "ar" ? "القائمة الرئيسية" : "منوی اصلی"}
      className="hidden min-w-0 items-center md:flex"
    >
      <TabBar
        link={Link}
        value={activeItem}
        items={NAV_ITEMS.map((item) => ({
          value: item.href,
          href: item.href,
          label: (
            <span className="inline-flex items-center gap-1.5 px-1 text-xs font-semibold">
              <Icon name={item.icon} size={15} />
              <span>{item.labels[lang]}</span>
            </span>
          ),
        }))}
      />
    </nav>
  );
}
