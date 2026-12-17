import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminPaymentSettingsPanel } from "@/components/admin/AdminPaymentSettingsPanel";
import { AdminRevenueSection } from "@/components/admin/AdminRevenueSection";
import { FinanceCenter } from "@/components/admin/FinanceCenter";
import { PricingCalculatorPanel } from "@/components/admin/PricingCalculatorPanel";
import { Icon, type IconName } from "@/components/ui/Icon";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { getPlatformConfig } from "@/lib/platform/config";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type FinanceTab = "payments" | "revenue" | "orders" | "calculator";

export default async function AdminFinancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; days?: string }>;
}) {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const { tab: rawTab, days } = await searchParams;
  const tab: FinanceTab =
    rawTab === "revenue" || rawTab === "orders" || rawTab === "calculator" ? rawTab : "payments";
  const parsedDays = Number(days ?? "30");
  const windowDays = [7, 30, 90].includes(parsedDays) ? parsedDays : 30;
  const [lang, platformCfg] = await Promise.all([getServerLanguage(), Promise.resolve(getPlatformConfig())]);

  const tabs: { id: FinanceTab; label: string; icon: IconName }[] = [
    {
      id: "payments",
      label: pickLang(lang, "درگاه بانکی، رمزارز و میزبانی", "الدفع، العملات والاستضافة", "Payments, Crypto & Hosting"),
      icon: "credit-card",
    },
    {
      id: "revenue",
      label: pickLang(lang, "گزارش درآمد و نقطه سربه‌سر", "الإيرادات ونقطة التعادل", "Revenue & Break-Even"),
      icon: "activity",
    },
    {
      id: "orders",
      label: pickLang(lang, "دفتر مالی و سفارش‌های سازمانی", "الدفتر المالي وطلبات الشركات", "Ledger & B2B Orders"),
      icon: "layers",
    },
    {
      id: "calculator",
      label: pickLang(lang, "محاسبه‌گر نرخ و طرح‌ها", "حاسبة الأسعار والباقات", "Plan Price Calculator"),
      icon: "zap",
    },
  ];

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-6 py-8">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(lang, "مرکز یکپارچه مالی مدیریت", "المركز المالي الموحد", "UNIFIED ADMIN FINANCE HUB")}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(lang, "مالی، درگاه پرداخت، رمزارز و درآمد", "المالية، بوابات الدفع والإيرادات", "Finance, Gateways, Crypto & Revenue")}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "تنظیم درگاه بانکی زرین‌پال، کیف پول‌های ارز دیجیتال، نرخ میزبانی زیردامنه، تایید تراکنش‌ها و گزارش درآمد.",
                "إدارة بوابة الدفع، محافظ العملات الرقمية، أسعار الاستضافة وتقارير الإيرادات.",
                "Configure bank gateway, crypto wallets, subdomain hosting pricing, order review, and FinOps revenue.",
              )}
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <Link
                key={item.id}
                href={`/admin/finance?tab=${item.id}`}
                role="tab"
                aria-selected={active}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                  active
                    ? "border-primary bg-primary text-primary-fg shadow-xs"
                    : "border-line bg-surface text-fg-2 hover:border-primary-line hover:text-fg"
                }`}
              >
                <Icon name={item.icon} size={15} />
                {item.label}
              </Link>
            );
          })}
        </div>

        {tab === "payments" && <AdminPaymentSettingsPanel />}
        {tab === "revenue" && <AdminRevenueSection windowDays={windowDays} lang={lang} />}
        {tab === "orders" && <FinanceCenter />}
        {tab === "calculator" && <PricingCalculatorPanel initialConfig={platformCfg} />}
      </main>
    </div>
  );
}
