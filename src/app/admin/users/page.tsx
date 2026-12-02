import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { loadAdminUsers } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const users = await loadAdminUsers();

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8" dir="rtl">
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">USER & SUBSCRIPTION MANAGEMENT</span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              مدیریت کاربران و اشتراک‌ها
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              مشاهدهٔ فهرست کاربران، مصرف توکن، پرداخت‌ها و تخصیص یا تمدید فوری طرح‌های اشتراک.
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
