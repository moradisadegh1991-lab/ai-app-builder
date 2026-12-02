"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";

const ADMIN_LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin", label: "مرکز فرماندهی", icon: "shield" },
  { href: "/admin/revenue", label: "درآمد و اقتصاد واحد", icon: "activity" },
  { href: "/admin/users", label: "کاربران و اشتراک‌ها", icon: "user" },
  { href: "/admin/workflows", label: "صف اجراها و ایجنت‌ها", icon: "layers" },
  { href: "/admin/ai-pricing", label: "تعرفه مدل‌های AI", icon: "zap" },
];

export function AdminNav() {
  const pathname = usePathname() || "";

  return (
    <nav aria-label="بخش‌های پنل مدیریت" className="no-scrollbar flex flex-wrap items-center gap-2">
      {ADMIN_LINKS.map((item) => {
        const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={active ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
          >
            <Icon name={item.icon} size={14} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
