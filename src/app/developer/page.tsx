import { Header } from "@/components/Header";
import { DeveloperConsole } from "@/components/developer/DeveloperConsole";
import { loadAdminUsers } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { listAgentModelConfigs } from "@/lib/ai/agent-models";
import { loadDeveloperOverview } from "@/lib/developer/dashboard";
import { withCryptoOrders } from "@/lib/billing/crypto-payments";
import { getPlatformConfig, isDeveloperAccount } from "@/lib/platform/config";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DeveloperPage() {
  const user = await requirePageUser();
  const isAdmin = isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email);
  const isDev = isDeveloperAccount(user.email);

  const [overview, adminUsers] = await Promise.all([
    loadDeveloperOverview(user.id),
    isAdmin ? loadAdminUsers("", 100) : Promise.resolve(null),
  ]);
  const agentModels = listAgentModelConfigs();
  const platformConfig = isAdmin ? await withCryptoOrders(getPlatformConfig()) : null;

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container py-8" dir="rtl">
        <DeveloperConsole
          initial={overview}
          agentModels={agentModels}
          isAdmin={isAdmin}
          isDeveloper={isDev}
          initialUsers={adminUsers}
          platformConfig={platformConfig}
        />
      </main>
    </div>
  );
}
