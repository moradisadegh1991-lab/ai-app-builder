import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { loadAdminUsers } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const [lang, users] = await Promise.all([getServerLanguage(), loadAdminUsers()]);

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(
                lang,
                "مدیریت کاربران و اشتراک‌ها",
                "إدارة المستخدمين والاشتراكات",
                "USER & SUBSCRIPTION MANAGEMENT",
              )}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(lang, "مدیریت کاربران و اشتراک‌ها", "إدارة المستخدمين والاشتراكات", "Users & Subscriptions")}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "مشاهدهٔ فهرست کاربران، مصرف توکن، پرداخت‌ها و تخصیص یا تمدید فوری طرح‌های اشتراک.",
                "عرض قائمة المستخدمين، استهلاك الرموز، المدفوعات، وتخصيص أو تمديد باقات الاشتراك فوراً.",
                "Inspect users, token usage, payments, and instantly assign or extend subscription plans.",
              )}
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <AdminUsersManager initialUsers={users} />
      </main>
    </div>
  );
}
