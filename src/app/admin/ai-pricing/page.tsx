import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminPricingForm } from "@/components/AdminPricingForm";
import { ArvanPriceReference } from "@/components/ArvanPriceReference";
import { environmentTariffs, isPricingAdmin } from "@/lib/ai/admin-pricing";
import { liaraCatalogPrice } from "@/lib/ai/liara-pricing";
import { db, schema } from "@/lib/db";
import { pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AiPricingPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();
  const [lang, entries, pro, flash] = await Promise.all([
    getServerLanguage(),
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
      <main id="main-content" className="page-container flex flex-col gap-7 py-8">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(
                lang,
                "تنظیم تعرفه درگاه‌های هوش مصنوعی",
                "إعداد تعرفات بوابات الذكاء الاصطناعي",
                "AI GATEWAY TARIFF CONFIGURATION",
              )}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(lang, "تعرفه هوش مصنوعی", "تسعير الذكاء الاصطناعي", "AI Model Pricing")}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "نرخ قراردادی حساب لیارا را به تومان برای هر میلیون توکن وارد کنید. برای هر مدل شناسه دقیق آن را ثبت کنید. نرخ‌ها پس از ۳۰ روز نیاز به تأیید مجدد دارند.",
                "أدخل السعر التعاقدي لحساب ليارا بالتومان لكل مليون رمز، وسجّل المعرّف الدقيق لكل نموذج. تتطلب الأسعار إعادة تأكيد بعد ٣٠ يوماً.",
                "Enter your contracted Liara account rates in Toman per 1M tokens using each model's exact identifier. Tariffs require re-verification after 30 days.",
              )}
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="font-bold">
            {pickLang(
              lang,
              "مرجع اولیه کاتالوگ عمومی لیارا",
              "المرجع الأولي لكتالوج ليارا العام",
              "Liara Public Catalog Reference",
            )}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {pickLang(
              lang,
              "این قیمت‌ها دلاری و تقریبی‌اند، ممکن است نرخ حساب شما یا تعرفه ورودی طولانی متفاوت باشد و به‌صورت خودکار به تومان تبدیل یا تأیید نمی‌شوند.",
              "هذه الأسعار بالدولار وتقريبية؛ قد يختلف سعر حسابك أو تعرفة السياق الطويل، ولا يتم تحويلها أو اعتمادها تلقائياً إلى التومان.",
              "These USD figures are approximate public references; account-specific or long-context pricing may differ and is never auto-converted or approved in Toman.",
            )}
          </p>
          {[
            { name: "google/gemini-2.5-pro", price: pro },
            { name: "google/gemini-2.5-flash", price: flash },
          ].map(({ name, price }) => (
            <p key={name} className="mt-2 font-mono text-xs" dir="ltr">
              {name}:{" "}
              {price
                ? `$${price.inputPerMillion} input / $${price.outputPerMillion} output per 1M`
                : pickLang(lang, "کاتالوگ در دسترس نیست", "الكتالوج غير متاح", "catalog unavailable")}
            </p>
          ))}
        </div>

        <AdminPricingForm initialEntries={displayEntries} />
        <ArvanPriceReference />
      </main>
    </div>
  );
}
