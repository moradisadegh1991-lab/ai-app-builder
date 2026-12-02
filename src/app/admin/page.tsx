import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { ServiceHealthPanel } from "@/components/ServiceHealthPanel";
import { AdminNav } from "@/components/admin/AdminNav";
import { Icon } from "@/components/ui/Icon";
import { loadAdminWorkflows } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { loadRevenueDashboard } from "@/lib/billing/revenue-analytics";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

function formatToman(value: number) {
  return `${value.toLocaleString("fa-IR")} تومان`;
}

export default async function AdminOverviewPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const [revenue, workflows] = await Promise.all([loadRevenueDashboard(30), loadAdminWorkflows(10)]);

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8" dir="rtl">
        {/* Admin Command Center Header */}
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <span className="eyebrow">PLATFORM ADMIN COMMAND CENTER</span>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
                پنل مدیریت جامع پلتفرم Idea2App AI
              </h1>
              <p className="mt-1.5 text-sm leading-7 text-muted">
                کنترل یکپارچه درآمد و حاشیه سود، کاربران و اشتراک‌ها، صف اجرای ایجنت‌ها، تعرفه مدل‌های هوش مصنوعی و سلامت سرویس‌ها.
              </p>
            </div>
            <Link href="/developer" className="btn-secondary btn-sm self-start">
              <Icon name="terminal" size={14} />
              ورود به پنل توسعه‌دهنده
            </Link>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        {/* Stuck workflow alert */}
        {workflows.stuck > 0 && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-line bg-danger-soft px-5 py-4 text-sm text-danger-fg">
            <div className="flex items-center gap-2 font-bold">
              <Icon name="alert" size={18} />
              <span>
                هشدار عملیاتی: {workflows.stuck.toLocaleString("fa-IR")} اجرای ایجنت دارای Lease منقضی‌شده (قفل‌شده) است.
              </span>
            </div>
            <Link href="/admin/workflows" className="btn-danger btn-sm">
              بررسی و آزادسازی صف
            </Link>
          </div>
        )}

        {/* Executive KPI Cards */}
        <section aria-label="شاخص‌های کلان پلتفرم" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link href="/admin/revenue" className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>درآمد ۳۰ روز اخیر</span>
              <Icon name="credit-card" size={18} className="text-success-fg" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">{formatToman(revenue.paymentsWindow.paidToman)}</div>
            <p className="mt-1.5 text-xs text-muted">
              حاشیه مشارکت: {formatToman(revenue.contributionMarginToman)}
            </p>
          </Link>

          <Link href="/admin/users" className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>کاربران و مشترکین پولی</span>
              <Icon name="user" size={18} className="text-info-fg" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {revenue.users.total.toLocaleString("fa-IR")}{" "}
              <span className="text-sm font-semibold text-muted">کاربر</span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {revenue.activePaidSubscribers.toLocaleString("fa-IR")} مشترک فعال ({revenue.conversionRatePct.toLocaleString("fa-IR")}٪ تبدیل)
            </p>
          </Link>

          <Link href="/admin/workflows" className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>صف ایجنت‌ها (۲۴ ساعت اخیر)</span>
              <Icon name="layers" size={18} className="text-primary" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {(workflows.queued + workflows.running).toLocaleString("fa-IR")}{" "}
              <span className="text-sm font-semibold text-muted">فعال</span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {workflows.succeeded24h.toLocaleString("fa-IR")} موفق · {workflows.failed24h.toLocaleString("fa-IR")} ناموفق
            </p>
          </Link>

          <Link href="/admin/ai-pricing" className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>هزینه AI کلید مرکزی (۳۰ روز)</span>
              <Icon name="zap" size={18} className="text-warning-fg" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">{formatToman(revenue.totalAttributedPlatformCostToman)}</div>
            <p className="mt-1.5 text-xs text-muted">
              {revenue.marginReconciled
                ? "تمامی درخواست‌ها دارای تعرفه هستند"
                : `${revenue.aiUsageWindow.unpricedPlatformCalls.toLocaleString("fa-IR")} درخواست نیازمند تعرفه`}
            </p>
          </Link>
        </section>

        {/* Quick Management Modules */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">دسترسی سریع ماژول‌های مدیریت</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                { href: "/admin/users", title: "کاربران و اشتراک‌ها", desc: "جست‌وجوی کاربران و ارتقا/تمدید دستی پلن", icon: "user" as const },
                { href: "/admin/workflows", title: "پایش صف ایجنت‌ها", desc: "مشاهده خطاها و توقف اجراهای قفل‌شده", icon: "layers" as const },
                { href: "/admin/revenue", title: "FinOps و درآمد", desc: "حاشیه سود، نقطه سربه‌سر و سفارش‌ها", icon: "activity" as const },
                { href: "/admin/ai-pricing", title: "تعرفه مدل‌های AI", desc: "تنظیم نرخ تومانی مدل‌های لیارا و آروان", icon: "zap" as const },
              ].map((card) => (
                <Link
                  key={card.href}
                  href={card.href}
                  className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-3.5 transition hover:border-primary-line hover:bg-primary-soft/30"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
                    <Icon name={card.icon} size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-fg">{card.title}</div>
                    <p className="mt-0.5 text-[11px] leading-5 text-muted">{card.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="mb-3 text-base font-extrabold text-fg">سلامت زیرساخت و پایگاه داده</h2>
            <ServiceHealthPanel />
          </div>
        </section>
      </main>
    </div>
  );
}
