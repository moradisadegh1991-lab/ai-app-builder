import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminPricingForm } from "@/components/AdminPricingForm";
import { ArvanPriceReference } from "@/components/ArvanPriceReference";
import { environmentTariffs, isPricingAdmin } from "@/lib/ai/admin-pricing";
import { liaraCatalogPrice } from "@/lib/ai/liara-pricing";
import { db, schema } from "@/lib/db";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export default async function AiPricingPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();
  const [entries, pro, flash] = await Promise.all([
    db().select().from(schema.aiTariffs),
    liaraCatalogPrice("google/gemini-2.5-pro"),
    liaraCatalogPrice("google/gemini-2.5-flash"),
  ]);
  const stored = new Set(entries.map((entry) => entry.key));
  const displayEntries = [
    ...entries.map((entry) => ({ key: entry.key, price: entry.price, source: "saved" as const })),
    ...environmentTariffs(process.env.LIARA_MODEL_PRICING_JSON).filter((entry) => !stored.has(entry.key)),
  ];
  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8" dir="rtl">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">AI GATEWAY TARIFF CONFIGURATION</span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">تعرفه هوش مصنوعی</h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              نرخ قراردادی حساب لیارا را به تومان برای هر میلیون توکن وارد کنید. برای هر مدل شناسه دقیق آن را ثبت کنید. نرخ‌ها پس از ۳۰ روز نیاز به تأیید مجدد دارند.
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="font-bold">مرجع اولیه کاتالوگ عمومی لیارا</h2>
          <p className="mt-2 text-sm text-muted">
            این قیمت‌ها دلاری و تقریبی‌اند، ممکن است نرخ حساب شما یا تعرفه ورودی طولانی متفاوت باشد و به‌صورت خودکار به تومان تبدیل یا تأیید نمی‌شوند.
          </p>
          {[
            { name: "google/gemini-2.5-pro", price: pro },
            { name: "google/gemini-2.5-flash", price: flash },
          ].map(({ name, price }) => (
            <p key={name} className="mt-2 font-mono text-xs" dir="ltr">
              {name}: {price ? `$${price.inputPerMillion} input / $${price.outputPerMillion} output per 1M` : "catalog unavailable"}
            </p>
          ))}
        </div>

        <AdminPricingForm initialEntries={displayEntries} />
        <ArvanPriceReference />
      </main>
    </div>
  );
}
