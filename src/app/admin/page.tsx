import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { ServiceHealthPanel } from "@/components/ServiceHealthPanel";
import { AdminNav } from "@/components/admin/AdminNav";
import { Icon } from "@/components/ui/Icon";
import { loadAdminWorkflows } from "@/lib/admin/platform";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { loadRevenueDashboard } from "@/lib/billing/revenue-analytics";
import { formatLocalizedNumber, formatLocalizedToman, pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const [lang, revenue, workflows] = await Promise.all([
    getServerLanguage(),
    loadRevenueDashboard(30),
    loadAdminWorkflows(10),
  ]);

  const pctSign = pickLang(lang, "٪", "٪", "%");

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8">
        {/* Admin Command Center Header */}
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <span className="eyebrow">
                {pickLang(
                  lang,
                  "مرکز فرماندهی مدیر پلتفرم",
                  "مركز قيادة إدارة المنصة",
                  "PLATFORM ADMIN COMMAND CENTER",
                )}
              </span>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
                {pickLang(
                  lang,
                  "پنل مدیریت جامع پلتفرم Idea2App AI",
                  "لوحة الإدارة الشاملة لمنصة Idea2App AI",
                  "Idea2App AI Platform Admin Console",
                )}
              </h1>
              <p className="mt-1.5 text-sm leading-7 text-muted">
                {pickLang(
                  lang,
                  "کنترل یکپارچه درآمد و حاشیه سود، کاربران و اشتراک‌ها، صف اجرای ایجنت‌ها، تعرفه مدل‌های هوش مصنوعی و سلامت سرویس‌ها.",
                  "تحكّم موحّد بالإيرادات وهامش الربح، المستخدمين والاشتراكات، طابور تشغيل الوكلاء، تسعير نماذج الذكاء الاصطناعي وصحة الخدمات.",
                  "Unified control over revenue and margins, users and subscriptions, agent workflow queues, AI model tariffs, and service health.",
                )}
              </p>
            </div>
            <Link href="/developer" className="btn-secondary btn-sm self-start">
              <Icon name="terminal" size={14} />
              {pickLang(lang, "ورود به پنل توسعه‌دهنده", "فتح لوحة المطوّر", "Open Developer Console")}
            </Link>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        {/* Stuck workflow alert */}
        {workflows.stuck > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-line bg-danger-soft px-5 py-4 text-sm text-danger-fg"
          >
            <div className="flex items-center gap-2 font-bold">
              <Icon name="alert" size={18} />
              <span>
                {pickLang(
                  lang,
                  `هشدار عملیاتی: ${formatLocalizedNumber(workflows.stuck, lang)} اجرای ایجنت دارای Lease منقضی‌شده (قفل‌شده) است.`,
                  `تنبيه تشغيلي: يوجد ${formatLocalizedNumber(workflows.stuck, lang)} تشغيل وكيل بعقد (Lease) منتهي الصلاحية (عالِق).`,
                  `Operational alert: ${formatLocalizedNumber(workflows.stuck, lang)} agent run(s) have an expired lease (stuck).`,
                )}
              </span>
            </div>
            <Link href="/admin/workflows" className="btn-danger btn-sm">
              {pickLang(lang, "بررسی و آزادسازی صف", "فحص وتحرير الطابور", "Inspect & Release Queue")}
            </Link>
          </div>
        )}

        {/* Executive KPI Cards */}
        <section
          aria-label={pickLang(lang, "شاخص‌های کلان پلتفرم", "المؤشرات الرئيسية للمنصة", "Platform executive KPIs")}
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <Link
            href="/admin/finance?tab=revenue"
            className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line"
          >
            <div className="flex items-center justify-between text-xs text-muted">
              <span>{pickLang(lang, "درآمد ۳۰ روز اخیر", "إيرادات آخر ٣٠ يوماً", "Last 30-Day Revenue")}</span>
              <Icon name="credit-card" size={18} className="text-success-fg" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedToman(revenue.paymentsWindow.paidToman, lang)}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(lang, "حاشیه مشارکت:", "هامش المساهمة:", "Contribution margin:")}{" "}
              {formatLocalizedToman(revenue.contributionMarginToman, lang)}
            </p>
          </Link>

          <Link
            href="/admin/users"
            className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line"
          >
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(lang, "کاربران و مشترکین پولی", "المستخدمون والمشتركون المدفوعون", "Users & Paid Subscribers")}
              </span>
              <Icon name="user" size={18} className="text-info-fg" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedNumber(revenue.users.total, lang)}{" "}
              <span className="text-sm font-semibold text-muted">
                {pickLang(lang, "کاربر", "مستخدم", "users")}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(
                lang,
                `${formatLocalizedNumber(revenue.activePaidSubscribers, lang)} مشترک فعال (${formatLocalizedNumber(revenue.conversionRatePct, lang)}${pctSign} تبدیل)`,
                `${formatLocalizedNumber(revenue.activePaidSubscribers, lang)} مشترك نشط (${formatLocalizedNumber(revenue.conversionRatePct, lang)}${pctSign} تحويل)`,
                `${formatLocalizedNumber(revenue.activePaidSubscribers, lang)} active paid (${formatLocalizedNumber(revenue.conversionRatePct, lang)}${pctSign} conv.)`,
              )}
            </p>
          </Link>

          <Link
            href="/admin/workflows"
            className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line"
          >
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(lang, "صف ایجنت‌ها (۲۴ ساعت اخیر)", "طابور الوكلاء (آخر ٢٤ ساعة)", "Agent Queue (Last 24h)")}
              </span>
              <Icon name="layers" size={18} className="text-primary" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedNumber(workflows.queued + workflows.running, lang)}{" "}
              <span className="text-sm font-semibold text-muted">
                {pickLang(lang, "فعال", "نشط", "active")}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(
                lang,
                `${formatLocalizedNumber(workflows.succeeded24h, lang)} موفق · ${formatLocalizedNumber(workflows.failed24h, lang)} ناموفق`,
                `${formatLocalizedNumber(workflows.succeeded24h, lang)} ناجح · ${formatLocalizedNumber(workflows.failed24h, lang)} فاشل`,
                `${formatLocalizedNumber(workflows.succeeded24h, lang)} succeeded · ${formatLocalizedNumber(workflows.failed24h, lang)} failed`,
              )}
            </p>
          </Link>

          <Link
            href="/admin/models"
            className="group rounded-2xl border border-line bg-surface p-5 shadow-xs transition hover:border-primary-line"
          >
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(
                  lang,
                  "هزینه AI کلید مرکزی (۳۰ روز)",
                  "تكلفة الذكاء الاصطناعي للمفتاح المركزي (٣٠ يوماً)",
                  "Platform Key AI Cost (30d)",
                )}
              </span>
              <Icon name="zap" size={18} className="text-warning-fg" />
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedToman(revenue.totalAttributedPlatformCostToman, lang)}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {revenue.marginReconciled
                ? pickLang(
                    lang,
                    "تمامی درخواست‌ها دارای تعرفه هستند",
                    "جميع الطلبات مسعّرة ومطابقة",
                    "All platform requests have tariffs",
                  )
                : pickLang(
                    lang,
                    `${formatLocalizedNumber(revenue.aiUsageWindow.unpricedPlatformCalls, lang)} درخواست نیازمند تعرفه`,
                    `${formatLocalizedNumber(revenue.aiUsageWindow.unpricedPlatformCalls, lang)} طلب يحتاج إلى تسعير`,
                    `${formatLocalizedNumber(revenue.aiUsageWindow.unpricedPlatformCalls, lang)} unpriced requests`,
                  )}
            </p>
          </Link>
        </section>

        {/* Quick Management Modules */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(lang, "دسترسی سریع ماژول‌های مدیریت", "وصول سريع لوحدات الإدارة", "Quick Management Modules")}
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                {
                  href: "/admin/users",
                  title: pickLang(lang, "کاربران و اشتراک‌ها", "المستخدمون والاشتراكات", "Users & Subscriptions"),
                  desc: pickLang(
                    lang,
                    "جست‌وجوی کاربران و ارتقا/تمدید دستی پلن",
                    "البحث عن المستخدمين وترقية أو تمديد الباقات يدوياً",
                    "Search users and manually upgrade or extend plans",
                  ),
                  icon: "user" as const,
                },
                {
                  href: "/admin/workflows",
                  title: pickLang(lang, "پایش صف ایجنت‌ها", "مراقبة طابور الوكلاء", "Agent Queue Monitor"),
                  desc: pickLang(
                    lang,
                    "مشاهده خطاها و توقف اجراهای قفل‌شده",
                    "عرض الأخطاء وإيقاف التشغيلات العالقة",
                    "Inspect errors and stop stuck workflow runs",
                  ),
                  icon: "layers" as const,
                },
                {
                  href: "/admin/finance",
                  title: pickLang(lang, "مالی، پرداخت و درآمد", "المالية، الدفع والإيرادات", "Finance, Gateways & Revenue"),
                  desc: pickLang(
                    lang,
                    "درگاه بانکی، رمزارز، نرخ میزبانی، حاشیه سود و سفارش‌ها",
                    "البوابة البنكية، العملات الرقمية، الإيرادات والطلبات",
                    "Gateways, crypto wallets, hosting tariffs, margins, and orders",
                  ),
                  icon: "credit-card" as const,
                },
                {
                  href: "/admin/models",
                  title: pickLang(lang, "مدل‌ها، ایجنت‌ها و تعرفه AI", "النماذج والوكلاء والتسعير", "AI Models, Agents & Tariffs"),
                  desc: pickLang(
                    lang,
                    "تنظیم مدل هر ایجنت، سلامت درگاه و نرخ تومانی توکن",
                    "تخصيص نماذج الوكلاء، صحة النماذج وأسعار التوكن",
                    "Configure per-agent routing, model health, and Toman tariffs",
                  ),
                  icon: "zap" as const,
                },
                {
                  href: "/admin/support",
                  title: pickLang(lang, "صندوق تیکت‌های پشتیبانی", "صندوق تذاكر الدعم", "Support Ticket Inbox"),
                  desc: pickLang(
                    lang,
                    "بررسی درخواست‌های پشتیبانی کاربران و ارسال پاسخ رسمی",
                    "مراجعة تذاكر المستخدمين والرد عليها",
                    "Review user support tickets and respond",
                  ),
                  icon: "chat" as const,
                },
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
            <h2 className="mb-3 text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "سلامت زیرساخت و پایگاه داده",
                "صحة البنية التحتية وقاعدة البيانات",
                "Infrastructure & Database Health",
              )}
            </h2>
            <ServiceHealthPanel />
          </div>
        </section>
      </main>
    </div>
  );
}
