import { Header } from "@/components/Header";
import { DeveloperConsole } from "@/components/developer/DeveloperConsole";
import { loadAdminUsers } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { listAgentModelConfigs } from "@/lib/ai/agent-models";
import { loadDeveloperOverview } from "@/lib/developer/dashboard";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DeveloperPage() {
  const user = await requirePageUser();
  const isAdmin = isPricingAdmin(user.id);

  const [overview, adminUsers] = await Promise.all([
    loadDeveloperOverview(user.id),
    isAdmin ? loadAdminUsers("", 100) : Promise.resolve(null),
  ]);
  const agentModels = listAgentModelConfigs();

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container py-8" dir="rtl">
        <DeveloperConsole
          initial={overview}
          agentModels={agentModels}
          isAdmin={isAdmin}
          initialUsers={adminUsers}
        />
      </main>
    </div>
  );
}
