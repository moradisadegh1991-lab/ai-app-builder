import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminSupportInbox } from "@/components/admin/AdminSupportInbox";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminSupportPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();
  const lang = await getServerLanguage();

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-6 py-8">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(lang, "پشتیبانی و تیکت‌ها", "تذاكر الدعم الفني", "SUPPORT INBOX")}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(lang, "مدیریت تیکت‌های پشتیبانی کاربران", "إدارة تذاكر دعم المستخدمين", "User Support Ticket Inbox")}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "بررسی تیکت‌های ارسالی کاربران از ویجت پشتیبانی هوشمند و ثبت پاسخ رسمی.",
                "مراجعة تذاكر المستخدمين والرد عليها رسمياً.",
                "Review customer support tickets from Smart Support and send official replies.",
              )}
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        <AdminSupportInbox />
      </main>
    </div>
  );
}
