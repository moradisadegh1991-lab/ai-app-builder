"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LanguageSwitcher, useLanguage } from "./LanguageProvider";
import { ThemeToggle } from "./ThemeToggle";
import { Brand } from "./ui/Brand";
import { Icon } from "./ui/Icon";

/** Header for signed-out visitors (landing, pricing) with slide-out drawer menu. */
export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const { lang, dir } = useLanguage();
  const isLtr = dir === "ltr";
  const t = {
    skip: lang === "en" ? "Skip to main content" : lang === "ar" ? "الانتقال إلى المحتوى الرئيسي" : "رفتن به محتوای اصلی",
    openMenu: lang === "en" ? "Open menu" : lang === "ar" ? "فتح القائمة" : "باز کردن منو",
    closeMenu: lang === "en" ? "Close menu" : lang === "ar" ? "إغلاق القائمة" : "بستن منو",
    mainNav: lang === "en" ? "Main navigation" : lang === "ar" ? "القائمة الرئيسية" : "منوی اصلی",
    drawerNav: lang === "en" ? "Navigation drawer" : lang === "ar" ? "قائمة التنقل" : "منوی کشویی",
  };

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

  const links = [
    { href: "/showcase", label: lang === "en" ? "Showcase" : lang === "ar" ? "معرض الأعمال" : "نمونه‌کارها" },
    { href: "/#solutions", label: lang === "en" ? "Blueprints" : lang === "ar" ? "القوالب الجاهزة" : "الگوهای درآمدزا" },
    { href: "/#how", label: lang === "en" ? "How It Works" : lang === "ar" ? "كيف يعمل" : "مراحل ساخت" },
    { href: "/pricing", label: lang === "en" ? "Pricing" : lang === "ar" ? "الباقات والأسعار" : "طرح‌ها و تعرفه" },
    { href: "/guides", label: lang === "en" ? "Guides" : lang === "ar" ? "الأدلة" : "راهنماها" },
    { href: "/#faq", label: lang === "en" ? "FAQ" : lang === "ar" ? "الأسئلة الشائعة" : "سؤالات متداول" },
  ];

  return (
    <header className="app-header public-header">
      <a href="#main-content" className="skip-link">
        {t.skip}
      </a>
      <div className="page-container flex h-15 items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-label={t.openMenu}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-2.5 text-xs font-extrabold text-fg transition hover:border-primary-line hover:text-primary"
        >
          <Icon name="menu" size={16} />
          <span className="hidden sm:inline">{lang === "en" ? "Menu" : lang === "ar" ? "القائمة" : "منو"}</span>
        </button>

        <Brand />

        <nav aria-label={t.mainNav} className="ms-4 hidden items-center gap-1 lg:flex">
          {links.slice(0, 5).map((item) => (
            <Link key={item.href} href={item.href} className="nav-link">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-2">
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          <ThemeToggle compact />
          <Link href="/#login" className="btn-primary btn-sm">
            {lang === "en" ? "Start Free" : lang === "ar" ? "ابدأ مجاناً" : "شروع رایگان"}
          </Link>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={t.drawerNav}>
          <div className="drawer-backdrop fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setOpen(false)} />
          <aside className="drawer-panel relative z-10 flex h-dvh w-76 max-w-[85vw] flex-col border-e border-line bg-surface shadow-pop">
            <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.closeMenu}
                className="grid size-9 place-items-center rounded-xl border border-line bg-surface-2 text-muted"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {links.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-bold text-fg-2 transition hover:bg-surface-2 hover:text-primary"
                >
                  <span>{item.label}</span>
                  <Icon name={isLtr ? "chevron-right" : "chevron-left"} size={14} />
                </Link>
              ))}
            </nav>
            <div className="space-y-3 border-t border-line bg-surface-2/60 p-4">
              <div className="flex items-center justify-between">
                <LanguageSwitcher />
                <ThemeToggle compact />
              </div>
              <Link href="/#login" onClick={() => setOpen(false)} className="btn-primary w-full justify-center">
                {lang === "en" ? "Start Building Free" : lang === "ar" ? "ابدأ البناء مجاناً" : "ورود و شروع رایگان"}
              </Link>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}
