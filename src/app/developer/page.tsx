import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { DeveloperConsole } from "@/components/developer/DeveloperConsole";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { loadDeveloperOverview } from "@/lib/developer/dashboard";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DeveloperPage() {
  const user = await requirePageUser();
  const isAdmin = isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email);
  if (!isAdmin) {
    redirect("/dashboard");
  }
  const overview = await loadDeveloperOverview(user.id);

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container py-8" dir="rtl">
        <DeveloperConsole initial={overview} isAdmin={isAdmin} />
      </main>
    </div>
  );
}
