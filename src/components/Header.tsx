import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { activePlan } from "@/lib/billing/subscription";
import type { schema } from "@/lib/db";
import { resolveUserRole } from "@/lib/platform/config";
import { HeaderBar } from "./HeaderBar";

/** Application bar for signed-in pages. */
export async function Header({ user }: { user: schema.User }) {
  const { plan } = await activePlan(user.id);
  const displayName = user.name ?? user.githubLogin ?? user.email.split("@")[0]!;
  const isAdmin = isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email);
  const role = resolveUserRole(user.email, user.id);

  return (
    <HeaderBar
      displayName={displayName}
      email={user.email}
      avatarUrl={user.avatarUrl}
      planName={plan.name}
      isAdmin={isAdmin}
      role={role}
    />
  );
}
