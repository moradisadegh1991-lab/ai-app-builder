import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminWorkflowsManager } from "@/components/admin/AdminWorkflowsManager";
import { loadAdminWorkflows } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminWorkflowsPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const [lang, summary] = await Promise.all([getServerLanguage(), loadAdminWorkflows()]);

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(
                lang,
                "پایش صف اجراهای ایجنتی",
                "مراقبة طابور سير عمل الوكلاء",
                "AGENTIC WORKFLOW QUEUE MONITOR",
              )}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(
                lang,
                "پایش صف اجراها و تیم‌های ایجنت",
                "مراقبة طابور التشغيلات وفِرق الوكلاء",
                "Workflow Queue & Agent Team Monitor",
              )}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "نظارت لحظه‌ای بر تمامی اجراهای پلتفرم، شناسایی اجراهای قفل‌شده (Stuck Lease) و توقف امن در صورت بروز خطا.",
                "مراقبة فورية لجميع تشغيلات المنصة، اكتشاف التشغيلات العالقة (Stuck Lease) وإيقافها بأمان عند حدوث خطأ.",
                "Monitor all platform runs in real time, detect stuck leases, and safely cancel stalled jobs.",
              )}
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <AdminWorkflowsManager initial={summary} />
      </main>
    </div>
  );
}
