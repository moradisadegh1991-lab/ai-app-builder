"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { UserRole } from "@/lib/platform/shared";
import { LanguageSwitcher, useLanguage, type AppLanguage } from "./LanguageProvider";
import { ThemeToggle } from "./ThemeToggle";
import { Brand } from "./ui/Brand";
import { Icon, type IconName } from "./ui/Icon";

interface NavLinkItem {
  href: string;
  labels: Record<AppLanguage, string>;
  icon: IconName;
  badge?: string;
}

const WORKSPACE_LINKS: NavLinkItem[] = [
  { href: "/dashboard", labels: { fa: "داشبورد و پروژه‌ها", ar: "لوحة المشاريع", en: "Dashboard & Projects" }, icon: "grid" },
  { href: "/account", labels: { fa: "پنل کاربری من", ar: "لوحة حسابي", en: "My Account Panel" }, icon: "user" },
  { href: "/developer", labels: { fa: "پنل توسعه‌دهنده", ar: "لوحة المطوّر", en: "Developer Studio" }, icon: "terminal" },
  { href: "/settings", labels: { fa: "اتصال‌ها و کلیدهای API", ar: "الاتصالات ومفاتيح API", en: "Connections & API Keys" }, icon: "settings" },
  { href: "/pricing", labels: { fa: "طرح‌ها و خرید توکن", ar: "الباقات وشراء التوكن", en: "Plans & Token Top-Up" }, icon: "credit-card" },
  { href: "/guides", labels: { fa: "راهنماهای هوشمند", ar: "الأدلة الإرشادية", en: "Guides" }, icon: "book" },
];

const ADMIN_LINKS: NavLinkItem[] = [
  { href: "/admin", labels: { fa: "مرکز فرماندهی مدیر", ar: "مركز التحكم الإداري", en: "Admin Command Center" }, icon: "shield" },
  { href: "/admin/revenue", labels: { fa: "درآمد و FinOps", ar: "الإيرادات و FinOps", en: "Revenue & FinOps" }, icon: "activity" },
  { href: "/admin/users", labels: { fa: "کاربران و سهمیه‌ها", ar: "المستخدمون والحصص", en: "Users & Quotas" }, icon: "user" },
  { href: "/admin/workflows", labels: { fa: "صف اجراها و ایجنت‌ها", ar: "طابور الوكلاء", en: "Workflow Queue" }, icon: "layers" },
  { href: "/admin/ai-pricing", labels: { fa: "تعرفه مدل‌های AI", ar: "تسعير نماذج AI", en: "AI Model Pricing" }, icon: "zap" },
];

const ROLE_BADGE: Record<UserRole, Record<AppLanguage, string>> = {
  developer: { fa: "توسعه‌دهنده · نامحدود", ar: "مطوّر · غير محدود", en: "Developer · Unlimited" },
  admin: { fa: "مدیر سیستم · حرفه‌ای", ar: "مدير النظام · احترافي", en: "Admin · Pro" },
  customer: { fa: "کاربر پلتفرم", ar: "مستخدم المنصة", en: "Member" },
};

export function NavDrawer({
  displayName,
  email,
  avatarUrl,
  planName,
  isAdmin = false,
  role = "customer",
}: {
  displayName: string;
  email: string;
  avatarUrl: string | null;
  planName: string;
  isAdmin?: boolean;
  role?: UserRole;
}) {
  const [open, setOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [adminOpen, setAdminOpen] = useState(true);
  const pathname = usePathname() || "";
  const { lang, dir } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  function isActive(href: string) {
    if (href === "/dashboard" && pathname.startsWith("/projects/")) return true;
    if (href === "/admin") return pathname === "/admin";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-label={lang === "en" ? "Open navigation menu" : "باز کردن منوی پنل"}
        className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs font-extrabold text-fg shadow-xs transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
      >
        <Icon name="menu" size={17} />
        <span>{lang === "en" ? "Menu" : lang === "ar" ? "القائمة" : "منو"}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="منوی کشویی پلتفرم">
          {/* Backdrop */}
          <div
            className="drawer-backdrop fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setOpen(false)}
          />

          {/* Slide-out Glass Panel */}
          <aside
            className={`drawer-panel relative z-10 flex h-dvh w-80 max-w-[88vw] flex-col border-line bg-surface shadow-pop ${
              dir === "rtl" ? "border-e" : "border-e"
            }`}
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5">
              <Brand href="/dashboard" />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="بستن منو"
                className="grid size-9 place-items-center rounded-xl border border-line bg-surface-2 text-muted transition hover:border-primary-line hover:text-fg"
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            {/* User Profile Card */}
            <div className="border-b border-line bg-surface-2/60 p-4">
              <Link
                href="/account"
                onClick={() => setOpen(false)}
                className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs transition hover:border-primary-line"
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="" className="size-11 shrink-0 rounded-full border border-line object-cover" />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-base font-black text-primary-fg">
                    {displayName.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold text-fg group-hover:text-primary">{displayName}</div>
                  <div className="truncate font-mono text-[11px] text-muted" dir="ltr">
                    {email}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="badge badge-brand !py-0 !text-[10px]">
                      {role === "developer" ? ROLE_BADGE.developer[lang] : `${planName}`}
                    </span>
                    {role === "developer" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success-fg">
                        <span className="ai-pulse-ring size-1.5 rounded-full bg-success" />
                        ∞ توکن
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            </div>

            {/* Scrollable Accordion Navigation */}
            <div className="scroll-thin flex-1 space-y-4 overflow-y-auto p-3">
              {/* Group 1: Workspace */}
              <div>
                <button
                  type="button"
                  onClick={() => setWorkspaceOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-2 py-1.5 text-[11px] font-extrabold tracking-wide text-muted hover:text-fg"
                >
                  <span>{lang === "en" ? "WORKSPACE & ACCOUNT" : lang === "ar" ? "مساحة العمل والحساب" : "فضای کار و پنل کاربری"}</span>
                  <Icon name="chevron-down" size={14} className={workspaceOpen ? "rotate-180 transition" : "transition"} />
                </button>
                {workspaceOpen && (
                  <ul className="mt-1 space-y-1">
                    {WORKSPACE_LINKS.map((item) => {
                      const active = isActive(item.href);
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                              active
                                ? "bg-primary text-primary-fg shadow-xs"
                                : "text-fg-2 hover:bg-surface-2 hover:text-fg"
                            }`}
                          >
                            <Icon name={item.icon} size={16} />
                            <span>{item.labels[lang]}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Group 2: Platform Admin */}
              {isAdmin && (
                <div className="border-t border-line pt-3">
                  <button
                    type="button"
                    onClick={() => setAdminOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-2 py-1.5 text-[11px] font-extrabold tracking-wide text-primary hover:text-primary-hover"
                  >
                    <span>{lang === "en" ? "PLATFORM ADMINISTRATION" : lang === "ar" ? "إدارة المنصة" : "مدیریت کل پلتفرم"}</span>
                    <Icon name="chevron-down" size={14} className={adminOpen ? "rotate-180 transition" : "transition"} />
                  </button>
                  {adminOpen && (
                    <ul className="mt-1 space-y-1">
                      {ADMIN_LINKS.map((item) => {
                        const active = isActive(item.href);
                        return (
                          <li key={item.href}>
                            <Link
                              href={item.href}
                              onClick={() => setOpen(false)}
                              aria-current={active ? "page" : undefined}
                              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                                active
                                  ? "bg-primary-soft text-primary-soft-fg border border-primary-line"
                                  : "text-fg-2 hover:bg-surface-2 hover:text-fg"
                              }`}
                            >
                              <Icon name={item.icon} size={16} />
                              <span>{item.labels[lang]}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Drawer Footer Controls */}
            <div className="space-y-3 border-t border-line bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <LanguageSwitcher />
                <ThemeToggle compact />
              </div>
              <form action="/api/auth/logout" method="post">
                <button
                  type="submit"
                  className="btn-secondary btn-sm w-full justify-center text-danger-fg hover:border-danger-line hover:bg-danger-soft"
                >
                  <Icon name="logout" size={15} />
                  {lang === "en" ? "Sign Out" : lang === "ar" ? "تسجيل الخروج" : "خروج از حساب"}
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
