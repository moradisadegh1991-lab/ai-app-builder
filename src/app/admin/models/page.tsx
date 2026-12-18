import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminPricingForm } from "@/components/AdminPricingForm";
import { ArvanPriceReference } from "@/components/ArvanPriceReference";
import { ArvanModelHealthCard } from "@/components/admin/ArvanModelHealthCard";
import { AgentModelsManager } from "@/components/developer/AgentModelsManager";
import { environmentTariffs, isPricingAdmin } from "@/lib/ai/admin-pricing";
import { listAgentModelConfigs } from "@/lib/ai/agent-models";
import { syncArvanCatalog } from "@/lib/ai/arvan-catalog-sync";
import { getActiveModelCooldowns } from "@/lib/ai/model-circuit-breaker";
import { db, schema } from "@/lib/db";
import { pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminModelsPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const [lang, entries, arvanCatalog] = await Promise.all([
    getServerLanguage(),
    db()
      .select()
      .from(schema.aiTariffs)
      .catch(() => []),
    syncArvanCatalog(),
  ]);
  const agentModels = listAgentModelConfigs();
  const arvanModelHealth = {
    cooldowns: getActiveModelCooldowns(),
    catalog: arvanCatalog,
  };
  const stored = new Set(entries.map((entry) => entry.key));
  const displayEntries = [
    ...entries.map((entry) => ({ key: entry.key, price: entry.price, source: "saved" as const })),
    ...environmentTariffs(process.env.LIARA_MODEL_PRICING_JSON).filter((entry) => !stored.has(entry.key)),
  ];

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-6 py-8">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(
                lang,
                "مرکز یکپارچه مدل‌ها و ایجنت‌ها",
                "مركز النماذج والوكلاء الموحد",
                "UNIFIED AI MODELS & AGENTS HUB",
              )}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(
                lang,
                "مدیریت مدل‌ها، ایجنت‌ها و تعرفه‌های هوش مصنوعی",
                "إدارة النماذج، الوكلاء والتسعير",
                "AI Models, Agent Routing & Tariffs",
              )}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "پایش سلامت درگاه مدل‌ها، تخصیص مدل اختصاصی هر یک از ۶ ایجنت و تنظیم تعرفهٔ تومانی مصرف توکن.",
                "مراقبة صحة النماذج، تخصيص نموذج كل وكيل وتحديد تعرفات التوكن.",
                "Monitor model circuit breakers, assign per-agent models, and configure Toman token tariffs.",
              )}
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <ArvanModelHealthCard initialHealth={arvanModelHealth} />
        <AgentModelsManager initial={agentModels} canEdit />
        <AdminPricingForm initialEntries={displayEntries} />
        <ArvanPriceReference />
      </main>
    </div>
  );
}
