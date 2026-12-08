"use client";

import { Toolbar } from "glisse";
import { pickLang } from "@/lib/i18n";
import type { UserRole } from "@/lib/platform/shared";
import { HeaderNavigation } from "./HeaderNavigation";
import { LanguageSwitcher, useLanguage } from "./LanguageProvider";
import { NavDrawer } from "./NavDrawer";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";
import { Brand } from "./ui/Brand";

/** Presentation shared by application pages; account lookups stay on the server. */
export function HeaderBar({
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
  const { lang } = useLanguage();
  return (
    <header className="app-header">
      <div className="page-container">
        <div className="flex min-h-16 items-center gap-2.5 sm:gap-3">
          <NavDrawer
            displayName={displayName}
            email={email}
            avatarUrl={avatarUrl}
            planName={planName}
            isAdmin={isAdmin}
            role={role}
          />
          <Brand href="/dashboard" />
          <div className="mx-1 hidden h-6 w-px bg-line lg:block" aria-hidden="true" />
          <HeaderNavigation variant="desktop" />
          <div className="ms-auto flex shrink-0 items-center">
            <Toolbar
              aria-label={pickLang(lang, "ابزارهای نوار بالا", "أدوات الشريط العلوي", "Top bar tools")}
              className="!gap-2 !p-0"
              items={[
                <div key="lang" className="hidden sm:block">
                  <LanguageSwitcher />
                </div>,
                <div key="theme" className="hidden sm:block">
                  <ThemeToggle compact />
                </div>,
                <UserMenu
                  key="user"
                  displayName={displayName}
                  email={email}
                  avatarUrl={avatarUrl}
                  planName={planName}
                  isAdmin={isAdmin}
                />,
              ]}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
