import { Header } from "@/components/Header";
import { AffiliateDashboardClient } from "@/components/affiliate/AffiliateDashboardClient";
import { getAffiliateDashboardSummary } from "@/growth/affiliate";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AffiliatePage() {
  const user = await requirePageUser();
  const summary = await getAffiliateDashboardSummary(user.id);

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <Header user={user} />
      <main id="main-content">
        <AffiliateDashboardClient summary={summary} />
      </main>
    </div>
  );
}
