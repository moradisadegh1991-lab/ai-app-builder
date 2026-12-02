import Link from "next/link";
import { LanguageSwitcher } from "./LanguageProvider";
import { ThemeToggle } from "./ThemeToggle";
import { Brand } from "./ui/Brand";

/** Header for signed-out visitors (landing, pricing). */
export function PublicHeader() {
  return (
    <header className="app-header public-header">
      <a href="#main-content" className="skip-link">
        رفتن به محتوای اصلی
      </a>
      <div className="page-container flex h-15 items-center gap-3">
        <Brand />
        <nav aria-label="منوی اصلی" className="ms-6 hidden items-center gap-1 md:flex">
          <Link href="/#solutions" className="nav-link">
            الگوهای درآمدزا
          </Link>
          <Link href="/#how" className="nav-link">
            مراحل ساخت
          </Link>
          <Link href="/#team" className="nav-link">
            تیم ۶ ایجنت
          </Link>
          <Link href="/pricing" className="nav-link">
            طرح‌ها و تعرفه
          </Link>
          <Link href="/#faq" className="nav-link">
            سؤالات متداول
          </Link>
        </nav>
        <div className="ms-auto flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle compact />
          <Link href="/#login" className="btn-primary btn-sm">
            شروع رایگان
          </Link>
        </div>
      </div>
    </header>
  );
}
