import type { UserRole } from "@/lib/platform/shared";
import { HeaderNavigation } from "./HeaderNavigation";
import { LanguageSwitcher } from "./LanguageProvider";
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
  return (
    <header className="app-header">
      <div className="page-container">
        <div className="flex h-17 items-center gap-3">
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
          <div className="ms-auto flex items-center gap-2">
            <div className="hidden sm:block">
              <LanguageSwitcher />
            </div>
            <ThemeToggle compact />
            <UserMenu
              displayName={displayName}
              email={email}
              avatarUrl={avatarUrl}
              planName={planName}
              isAdmin={isAdmin}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
