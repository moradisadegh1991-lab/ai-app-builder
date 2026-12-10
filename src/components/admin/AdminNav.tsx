"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon, type IconName } from "@/components/ui/Icon";
import { pickLang } from "@/lib/i18n";

const ADMIN_LINKS: { href: string; fa: string; ar: string; en: string; icon: IconName }[] = [
  { href: "/admin", fa: "مرکز فرماندهی", ar: "مركز القيادة", en: "Command Center", icon: "shield" },
  { href: "/admin/finance", fa: "مرکز مالی", ar: "المركز المالي", en: "Finance Center", icon: "activity" },
  { href: "/admin/revenue", fa: "درآمد و اقتصاد واحد", ar: "الإيرادات واقتصاد الوحدة", en: "Revenue & FinOps", icon: "activity" },
  { href: "/admin/users", fa: "کاربران و اشتراک‌ها", ar: "المستخدمون والاشتراكات", en: "Users & Plans", icon: "user" },
  { href: "/admin/workflows", fa: "صف اجراها و ایجنت‌ها", ar: "طابور الوكلاء والتشغيل", en: "Workflow Queue", icon: "layers" },
  { href: "/admin/ai-pricing", fa: "تعرفه مدل‌های AI", ar: "تسعير نماذج AI", en: "AI Pricing", icon: "zap" },
];

export function AdminNav() {
  const pathname = usePathname() || "";
  const { lang } = useLanguage();

  return (
    <nav
      aria-label={pickLang(lang, "بخش‌های پنل مدیریت", "أقسام لوحة الإدارة", "Admin navigation")}
      className="no-scrollbar flex flex-wrap items-center gap-2"
    >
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
            {pickLang(lang, item.fa, item.ar, item.en)}
          </Link>
        );
      })}
    </nav>
  );
}
