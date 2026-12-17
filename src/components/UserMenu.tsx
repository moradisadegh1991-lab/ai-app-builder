"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { pickLang } from "@/lib/i18n";
import { useLanguage } from "./LanguageProvider";
import { Icon } from "./ui/Icon";

/**
 * Account button that discloses a few links (plan, settings, sign out). A disclosure, not an ARIA
 * "menu": the entries are ordinary links/buttons reachable with Tab. Closes on outside click and
 * Escape (focus returns to the button).
 */
export function UserMenu({
  displayName,
  email,
  avatarUrl,
  planName,
  isAdmin = false,
}: {
  displayName: string;
  email: string;
  avatarUrl: string | null;
  planName: string;
  isAdmin?: boolean;
}) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 transition hover:bg-surface-3"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className="size-8 rounded-full border border-line object-cover" />
        ) : (
          <span className="grid size-8 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary-soft-fg" aria-hidden="true">
            {displayName.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="sr-only">
          {pickLang(lang, `حساب کاربری ${displayName}`, `حساب ${displayName}`, `${displayName} account`)}
        </span>
        <Icon name="chevron-down" size={14} className="hidden text-muted sm:block" />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute end-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-pop"
        >
          <div className="border-b border-line px-4 py-3">
            <div className="truncate text-sm font-semibold text-fg">{displayName}</div>
            <div className="ltr truncate text-xs text-muted">{email}</div>
            <span className="badge badge-brand mt-2">
              {pickLang(lang, `طرح ${planName}`, `باقة ${planName}`, `${planName} Plan`)}
            </span>
          </div>
          <div className="p-1.5">
            <Link href="/account" className="nav-link w-full" onClick={() => setOpen(false)}>
              <Icon name="user" size={16} />
              {pickLang(lang, "پنل کاربری من", "حسابي", "My Account")}
            </Link>
            <Link href="/developer" className="nav-link w-full" onClick={() => setOpen(false)}>
              <Icon name="terminal" size={16} />
              {pickLang(lang, "پنل توسعه‌دهنده", "لوحة المطوّر", "Developer Console")}
            </Link>
            <Link href="/pricing" className="nav-link w-full" onClick={() => setOpen(false)}>
              <Icon name="credit-card" size={16} />
              {pickLang(lang, "طرح‌ها و اشتراک", "الباقات والاشتراك", "Plans & Billing")}
            </Link>
            <Link href="/settings" className="nav-link w-full" onClick={() => setOpen(false)}>
              <Icon name="settings" size={16} />
              {pickLang(lang, "اتصال‌ها و کلیدها", "الاتصالات والمفاتيح", "Connections & Keys")}
            </Link>
            {isAdmin && (
              <>
                <Link href="/admin" className="nav-link w-full" onClick={() => setOpen(false)}>
                  <Icon name="shield" size={16} />
                  {pickLang(lang, "مرکز مدیریت پلتفرم", "مركز إدارة المنصة", "Admin Console")}
                </Link>
                <Link href="/admin/finance" className="nav-link w-full" onClick={() => setOpen(false)}>
                  <Icon name="credit-card" size={16} />
                  {pickLang(lang, "مالی، درگاه پرداخت و درآمد", "المالية والدفع والإيرادات", "Finance & Gateways")}
                </Link>
                <Link href="/admin/models" className="nav-link w-full" onClick={() => setOpen(false)}>
                  <Icon name="zap" size={16} />
                  {pickLang(lang, "مدل‌ها، ایجنت‌ها و تعرفه", "النماذج والوكلاء", "Models & Agents")}
                </Link>
                <Link href="/admin/users" className="nav-link w-full" onClick={() => setOpen(false)}>
                  <Icon name="user" size={16} />
                  {pickLang(lang, "کاربران و اشتراک‌ها", "المستخدمون والاشتراكات", "Users & Plans")}
                </Link>
                <Link href="/admin/workflows" className="nav-link w-full" onClick={() => setOpen(false)}>
                  <Icon name="layers" size={16} />
                  {pickLang(lang, "صف اجراها", "طابور المهام", "Workflows")}
                </Link>
                <Link href="/admin/support" className="nav-link w-full" onClick={() => setOpen(false)}>
                  <Icon name="chat" size={16} />
                  {pickLang(lang, "تیکت‌های پشتیبانی", "تذاكر الدعم", "Support Inbox")}
                </Link>
              </>
            )}
            <form action="/api/auth/logout" method="post">
              <button type="submit" className="nav-link w-full text-danger-fg hover:!bg-danger-soft hover:!text-danger-fg">
                <Icon name="logout" size={16} />
                {pickLang(lang, "خروج", "تسجيل الخروج", "Sign Out")}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
