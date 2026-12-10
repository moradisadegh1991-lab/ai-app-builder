import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { FinanceCenter } from "@/components/admin/FinanceCenter";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminFinancePage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();
  return (
    <>
      <Header user={user} />
      <main id="main-content" dir="rtl" className="page-container space-y-6 py-8">
        <AdminNav />
        <FinanceCenter />
      </main>
    </>
  );
}
