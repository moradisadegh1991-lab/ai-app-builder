import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { activePlan } from "@/lib/billing/subscription";
import type { schema } from "@/lib/db";
import { localizedPlanMeta } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { resolveUserRole } from "@/lib/platform/config";
import { HeaderBar } from "./HeaderBar";

/** Application bar for signed-in pages. */
export async function Header({ user }: { user: schema.User }) {
  const [{ plan }, lang] = await Promise.all([activePlan(user.id), getServerLanguage()]);
  const displayName = user.name ?? user.githubLogin ?? user.email.split("@")[0]!;
  const isAdmin = isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email);
  const role = resolveUserRole(user.email, user.id);
  const planName =
    role === "developer"
      ? lang === "en"
        ? "Developer"
        : lang === "ar"
          ? "مطوّر"
          : "توسعه‌دهنده"
      : localizedPlanMeta(plan.id, lang, plan.name).name;

  return (
    <HeaderBar
      displayName={displayName}
      email={user.email}
      avatarUrl={user.avatarUrl}
      planName={planName}
      isAdmin={isAdmin}
      role={role}
    />
  );
}
