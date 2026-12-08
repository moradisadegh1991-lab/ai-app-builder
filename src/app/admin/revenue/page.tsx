import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { Icon } from "@/components/ui/Icon";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { PLANS } from "@/lib/billing/plans";
import { loadRevenueDashboard } from "@/lib/billing/revenue-analytics";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

function formatToman(value: number) {
  return `${value.toLocaleString("fa-IR")} تومان`;
}

function formatUsdCents(cents: number) {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds.toLocaleString("fa-IR")} ثانیه`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem > 0
    ? `${mins.toLocaleString("fa-IR")} دقیقه و ${rem.toLocaleString("fa-IR")} ثانیه`
    : `${mins.toLocaleString("fa-IR")} دقیقه`;
}

export default async function AdminRevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)) notFound();

  const { days } = await searchParams;
  const parsedDays = Number(days ?? "30");
  const windowDays = [7, 30, 90].includes(parsedDays) ? parsedDays : 30;
  const m = await loadRevenueDashboard(windowDays);

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8" dir="rtl">
        {/* Admin Header & Tabs */}
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">مرکز پایش درآمد و FinOps مدیر</span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              داشبورد درآمد، اقتصاد واحد و کنترل هزینهٔ AI
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              پایش سفارش‌های پرداخت‌شده، مشترکین فعال، هزینهٔ برآوردی کلید مرکزی هوش مصنوعی و پیشرفت نقطهٔ سربه‌سر.
            </p>
          </div>
          <div className="border-t border-line pt-4">
            <AdminNav />
          </div>
        </div>

        {/* Time Window Filter & CSV Export */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Icon name="clock" size={15} className="text-primary" />
            بازهٔ گزارش‌گیری عملیاتی:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="segmented" role="group" aria-label="بازه زمانی گزارش">
              {[
                { value: 7, label: "۷ روز اخیر" },
                { value: 30, label: "۳۰ روز اخیر" },
                { value: 90, label: "۹۰ روز اخیر" },
              ].map((item) => (
                <Link
                  key={item.value}
                  href={`/admin/revenue?days=${item.value}`}
                  aria-current={windowDays === item.value ? "page" : undefined}
                  className={
                    windowDays === item.value
                      ? "rounded-lg bg-surface px-3 py-1.5 text-xs font-bold text-fg shadow-xs"
                      : "rounded-lg px-3 py-1.5 text-xs font-medium text-muted hover:text-fg"
                  }
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <a
              href={`/api/admin/revenue?days=${windowDays}&format=csv`}
              className="btn-secondary btn-sm"
              download
            >
              <Icon name="download" size={14} />
              خروجی CSV دفتر مالی
            </a>
          </div>
        </div>

        {/* Accounting Integrity Banner */}
        {!m.marginReconciled ? (
          <div
            role="status"
            className="flex items-start gap-3 rounded-2xl border border-warning-line bg-warning-soft px-5 py-4 text-sm leading-7 text-warning-fg"
          >
            <Icon name="alert" size={18} className="mt-1 shrink-0" />
            <div>
              <strong className="font-bold">هشدار تطبیق مالی:</strong>{" "}
              در این بازه {m.aiUsageWindow.unpricedPlatformCalls.toLocaleString("fa-IR")} درخواست کلید مرکزی بدون نرخ
              تومانی تأییدشده و {formatToman(m.aiUsageWindow.heldReserveToman)} رزرو باز (Held) ثبت شده است. اعداد هزینهٔ
              AI برآوردی هستند و پیش از بستن حساب ماهانه باید با صورت‌حساب درگاه تطبیق و تعرفه‌ها در{" "}
              <Link href="/admin/ai-pricing" className="underline font-bold">
                صفحهٔ تعرفهٔ هوش مصنوعی
              </Link>{" "}
              تکمیل شوند.
            </div>
          </div>
        ) : (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-success-line bg-success-soft px-4 py-3 text-xs font-semibold text-success-fg"
          >
            <Icon name="check-circle" size={16} />
            <span>
              همهٔ درخواست‌های کلید مرکزی در بازهٔ انتخابی دارای نرخ برآوردی ثبت‌شده هستند (صورت‌حساب نهایی همچنان مرجع
              مالی است).
            </span>
          </div>
        )}

        {/* Primary KPI Grid */}
        <section aria-label="شاخص‌های کلیدی مالی" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>درآمد ناخالص ریالی ({windowDays.toLocaleString("fa-IR")} روز)</span>
              <span className="grid size-9 place-items-center rounded-xl bg-success-soft text-success-fg">
                <Icon name="credit-card" size={18} />
              </span>
            </div>
            <div className="mt-3 text-2xl font-black text-fg">{formatToman(m.paymentsWindow.paidToman)}</div>
            <p className="mt-1.5 text-xs text-muted">
              کل دوره: {formatToman(m.paymentsAllTime.paidToman)}
              {m.paymentsWindow.paidUsdCents > 0
                ? ` · دریافت ارزی جداگانه: ${formatUsdCents(m.paymentsWindow.paidUsdCents)}`
                : ""}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>هزینهٔ متغیر AI کلید مرکزی (برآورد)</span>
              <span className="grid size-9 place-items-center rounded-xl bg-warning-soft text-warning-fg">
                <Icon name="zap" size={18} />
              </span>
            </div>
            <div className="mt-3 text-2xl font-black text-fg">{formatToman(m.totalAttributedPlatformCostToman)}</div>
            <p className="mt-1.5 text-xs text-muted">
              {m.aiUsageWindow.pricedPlatformCalls.toLocaleString("fa-IR")} درخواست قیمت‌دار ·{" "}
              {m.aiUsageWindow.byokCalls.toLocaleString("fa-IR")} درخواست BYOK (هزینهٔ صفر پلتفرم)
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>حاشیهٔ مشارکت ریالی (برآورد)</span>
              <span
                className={`grid size-9 place-items-center rounded-xl ${
                  m.contributionMarginToman >= 0
                    ? "bg-primary-soft text-primary-soft-fg"
                    : "bg-danger-soft text-danger-fg"
                }`}
              >
                <Icon name="layers" size={18} />
              </span>
            </div>
            <div
              className={`mt-3 text-2xl font-black ${
                m.contributionMarginToman >= 0 ? "text-fg" : "text-danger-fg"
              }`}
            >
              {formatToman(m.contributionMarginToman)}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              هزینهٔ هر تحویل موفق:{" "}
              {m.costPerSucceededRunToman !== null ? formatToman(m.costPerSucceededRunToman) : "بدون تحویل ثبت‌شده"}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>مشترکین پولی فعال و نرخ تبدیل</span>
              <span className="grid size-9 place-items-center rounded-xl bg-info-soft text-info-fg">
                <Icon name="user" size={18} />
              </span>
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {m.activePaidSubscribers.toLocaleString("fa-IR")}{" "}
              <span className="text-sm font-semibold text-muted">مشترک فعال</span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              نرخ تبدیل کل کاربران: {m.conversionRatePct.toLocaleString("fa-IR")}٪ از{" "}
              {m.users.total.toLocaleString("fa-IR")} کاربر
            </p>
          </div>
        </section>

        {/* Break-even Progress + Active Tier Distribution */}
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-fg">پیشرفت پوشش هزینهٔ ثابت ماهانه (Break-Even)</h2>
              {m.breakEvenProgressPct !== null && (
                <span className="badge badge-brand">{m.breakEvenProgressPct.toLocaleString("fa-IR")}٪</span>
              )}
            </div>
            {m.fixedCostTargetToman ? (
              <div className="mt-4 space-y-2.5">
                <div className="flex justify-between text-xs text-muted">
                  <span>حاشیهٔ مشارکت فعلی: {formatToman(m.contributionMarginToman)}</span>
                  <span>هدف ماهانه: {formatToman(m.fixedCostTargetToman)}</span>
                </div>
                <div
                  className="h-3 overflow-hidden rounded-full bg-surface-3"
                  role="progressbar"
                  aria-valuenow={m.breakEvenProgressPct ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${m.breakEvenProgressPct ?? 0}%` }}
                  />
                </div>
                <p className="text-xs leading-6 text-muted">
                  بر اساس متغیر محیطی <code dir="ltr">MONTHLY_FIXED_COST_TOMAN</code> محاسبه شده است.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-7 text-muted">
                برای نمایش نوار پیشرفت نقطهٔ سربه‌سر، هزینهٔ ثابت ماهانهٔ منتسب به IdeaApp را در متغیر محیطی{" "}
                <code dir="ltr" className="rounded bg-surface-3 px-1.5 py-0.5 text-fg">
                  MONTHLY_FIXED_COST_TOMAN
                </code>{" "}
                تنظیم کنید (از حدس‌زدن مبلغ ثابت خودداری شده است).
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">ترکیب مشترکین فعال و عملکرد تحویل محصول</h2>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              {(["plus", "pro", "max"] as const).map((tier) => (
                <div key={tier} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="text-xs font-semibold text-muted">طرح {PLANS[tier].name}</div>
                  <div className="mt-1 text-xl font-black text-fg">
                    {m.subscriptions[tier].toLocaleString("fa-IR")}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs sm:grid-cols-3">
              <div>
                <span className="text-muted">نرخ موفقیت ایجنت‌ها:</span>
                <div className="mt-0.5 font-extrabold text-fg">
                  {m.workflowSuccessRatePct !== null ? `${m.workflowSuccessRatePct.toLocaleString("fa-IR")}٪` : "—"}
                </div>
              </div>
              <div>
                <span className="text-muted">میانگین زمان تحویل:</span>
                <div className="mt-0.5 font-extrabold text-fg">{formatDuration(m.deliveryWindow.avgDeliverySeconds)}</div>
              </div>
              <div>
                <span className="text-muted">پروژه‌های جدید بازه:</span>
                <div className="mt-0.5 font-extrabold text-fg">
                  {m.deliveryWindow.projectsCreated.toLocaleString("fa-IR")} ({m.deliveryWindow.websitesCreated.toLocaleString("fa-IR")} سایت ·{" "}
                  {m.deliveryWindow.appsCreated.toLocaleString("fa-IR")} اپ)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Model Spend & Recent Paid Orders */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">تفکیک مصرف کلید مرکزی به تفکیک مدل</h2>
            <p className="mt-1 text-xs text-muted">بیشترین مصرف توکن و هزینهٔ برآوردی در بازهٔ انتخابی</p>
            {m.modelBreakdown.length === 0 ? (
              <p className="mt-6 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
                در این بازه مصرفی با کلید مرکزی پلتفرم ثبت نشده است.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="pb-2.5 font-semibold">مدل</th>
                      <th className="pb-2.5 font-semibold">درخواست</th>
                      <th className="pb-2.5 font-semibold">توکن کل</th>
                      <th className="pb-2.5 font-semibold">برآورد هزینه</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {m.modelBreakdown.map((item) => (
                      <tr key={`${item.provider}:${item.model}`}>
                        <td className="py-2.5 font-mono text-[11px] text-fg" dir="ltr">
                          {item.model}
                        </td>
                        <td className="py-2.5">
                          {item.calls.toLocaleString("fa-IR")}
                          {item.unpricedCalls > 0 && (
                            <span className="ms-1 text-[10px] text-warning-fg">
                              ({item.unpricedCalls.toLocaleString("fa-IR")} بی‌نرخ)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5">{item.tokens.toLocaleString("fa-IR")}</td>
                        <td className="py-2.5 font-bold text-fg">{formatToman(item.estimatedCostToman)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">آخرین سفارش‌های موفق</h2>
            <p className="mt-1 text-xs text-muted">
              {m.paymentsWindow.paidOrders.toLocaleString("fa-IR")} پرداخت موفق ·{" "}
              {m.paymentsWindow.pendingOrders.toLocaleString("fa-IR")} در انتظار ·{" "}
              {m.paymentsWindow.failedOrders.toLocaleString("fa-IR")} ناموفق در بازه
            </p>
            {m.recentPaidOrders.length === 0 ? (
              <p className="mt-6 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
                هنوز سفارش پرداخت‌شده‌ای ثبت نشده است.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="pb-2.5 font-semibold">طرح</th>
                      <th className="pb-2.5 font-semibold">درگاه</th>
                      <th className="pb-2.5 font-semibold">مبلغ</th>
                      <th className="pb-2.5 font-semibold">زمان</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {m.recentPaidOrders.map((order) => (
                      <tr key={order.id}>
                        <td className="py-2.5 font-bold text-fg">{PLANS[order.plan]?.name ?? order.plan}</td>
                        <td className="py-2.5 text-muted">
                          {order.provider === "zarinpal" ? "زرین‌پال" : order.provider}
                        </td>
                        <td className="py-2.5 font-bold text-fg">
                          {order.currency === "IRT"
                            ? formatToman(order.amount)
                            : formatUsdCents(order.amount)}
                        </td>
                        <td className="py-2.5 text-muted">
                          {order.paidAt
                            ? new Date(order.paidAt).toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" })
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
