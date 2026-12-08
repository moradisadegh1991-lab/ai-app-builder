import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminNav } from "@/components/admin/AdminNav";
import { Icon } from "@/components/ui/Icon";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { loadRevenueDashboard } from "@/lib/billing/revenue-analytics";
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedToman,
  formatLocalizedUsd,
  localizedPlanMeta,
  paymentProviderLabel,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

function formatDuration(seconds: number | null, lang: AppLanguage) {
  if (seconds === null) return "—";
  if (seconds < 60) {
    return pickLang(
      lang,
      `${formatLocalizedNumber(seconds, lang)} ثانیه`,
      `${formatLocalizedNumber(seconds, lang)} ثانية`,
      `${formatLocalizedNumber(seconds, lang)}s`,
    );
  }
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (rem > 0) {
    return pickLang(
      lang,
      `${formatLocalizedNumber(mins, lang)} دقیقه و ${formatLocalizedNumber(rem, lang)} ثانیه`,
      `${formatLocalizedNumber(mins, lang)} دقيقة و${formatLocalizedNumber(rem, lang)} ثانية`,
      `${formatLocalizedNumber(mins, lang)}m ${formatLocalizedNumber(rem, lang)}s`,
    );
  }
  return pickLang(
    lang,
    `${formatLocalizedNumber(mins, lang)} دقیقه`,
    `${formatLocalizedNumber(mins, lang)} دقيقة`,
    `${formatLocalizedNumber(mins, lang)}m`,
  );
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
  const [lang, m] = await Promise.all([getServerLanguage(), loadRevenueDashboard(windowDays)]);
  const pctSign = pickLang(lang, "٪", "٪", "%");

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container flex flex-col gap-7 py-8">
        {/* Admin Header & Tabs */}
        <div className="flex flex-col gap-4 rounded-3xl border border-primary-line bg-surface p-6 shadow-xs">
          <div>
            <span className="eyebrow">
              {pickLang(
                lang,
                "مرکز پایش درآمد و FinOps مدیر",
                "مركز مراقبة الإيرادات وFinOps للمدير",
                "ADMIN REVENUE & FINOPS CENTER",
              )}
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-fg sm:text-3xl">
              {pickLang(
                lang,
                "داشبورد درآمد، اقتصاد واحد و کنترل هزینهٔ AI",
                "لوحة الإيرادات واقتصاد الوحدة والتحكم بتكلفة الذكاء الاصطناعي",
                "Revenue, Unit Economics & AI Cost Control",
              )}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-muted">
              {pickLang(
                lang,
                "پایش سفارش‌های پرداخت‌شده، مشترکین فعال، هزینهٔ برآوردی کلید مرکزی هوش مصنوعی و پیشرفت نقطهٔ سربه‌سر.",
                "مراقبة الطلبات المدفوعة، المشتركين النشطين، التكلفة التقديرية للمفتاح المركزي وتقدّم نقطة التعادل.",
                "Track paid orders, active subscribers, estimated platform-key AI spend, and break-even progress.",
              )}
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
            {pickLang(lang, "بازهٔ گزارش‌گیری عملیاتی:", "نطاق التقرير التشغيلي:", "Operational reporting window:")}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="segmented"
              role="group"
              aria-label={pickLang(lang, "بازه زمانی گزارش", "النطاق الزمني للتقرير", "Report time window")}
            >
              {[
                { value: 7, label: pickLang(lang, "۷ روز اخیر", "آخر ٧ أيام", "Last 7 days") },
                { value: 30, label: pickLang(lang, "۳۰ روز اخیر", "آخر ٣٠ يوماً", "Last 30 days") },
                { value: 90, label: pickLang(lang, "۹۰ روز اخیر", "آخر ٩٠ يوماً", "Last 90 days") },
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
              {pickLang(lang, "خروجی CSV دفتر مالی", "تصدير CSV للدفتر المالي", "Export Ledger CSV")}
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
              <strong className="font-bold">
                {pickLang(lang, "هشدار تطبیق مالی:", "تنبيه المطابقة المالية:", "Financial reconciliation warning:")}
              </strong>{" "}
              {pickLang(
                lang,
                `در این بازه ${formatLocalizedNumber(m.aiUsageWindow.unpricedPlatformCalls, lang)} درخواست کلید مرکزی بدون نرخ تومانی تأییدشده و ${formatLocalizedToman(m.aiUsageWindow.heldReserveToman, lang)} رزرو باز (Held) ثبت شده است. اعداد هزینهٔ AI برآوردی هستند و پیش از بستن حساب ماهانه باید با صورت‌حساب درگاه تطبیق و تعرفه‌ها در `,
                `سُجّل في هذا النطاق ${formatLocalizedNumber(m.aiUsageWindow.unpricedPlatformCalls, lang)} طلب عبر المفتاح المركزي دون تسعير مؤكد بالتومان و${formatLocalizedToman(m.aiUsageWindow.heldReserveToman, lang)} احتياطي معلّق (Held). أرقام تكلفة AI تقديرية ويجب مطابقتها مع فاتورة المزوّد واستكمال الأسعار في `,
                `In this window, ${formatLocalizedNumber(m.aiUsageWindow.unpricedPlatformCalls, lang)} platform-key request(s) lack a verified Toman tariff and ${formatLocalizedToman(m.aiUsageWindow.heldReserveToman, lang)} remain in held reserve. AI costs are estimates and should be reconciled against provider invoices after completing tariffs on the `,
              )}
              <Link href="/admin/ai-pricing" className="font-bold underline">
                {pickLang(lang, "صفحهٔ تعرفهٔ هوش مصنوعی", "صفحة تسعير الذكاء الاصطناعي", "AI Pricing page")}
              </Link>
              {pickLang(lang, " تکمیل شوند.", ".", ".")}
            </div>
          </div>
        ) : (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-success-line bg-success-soft px-4 py-3 text-xs font-semibold text-success-fg"
          >
            <Icon name="check-circle" size={16} />
            <span>
              {pickLang(
                lang,
                "همهٔ درخواست‌های کلید مرکزی در بازهٔ انتخابی دارای نرخ برآوردی ثبت‌شده هستند (صورت‌حساب نهایی همچنان مرجع مالی است).",
                "جميع طلبات المفتاح المركزي في النطاق المختار تملك أسعاراً تقديرية مسجّلة (وتبقى الفاتورة النهائية هي المرجع المالي).",
                "All platform-key requests in the selected window have recorded tariffs (provider invoices remain the final financial reference).",
              )}
            </span>
          </div>
        )}

        {/* Primary KPI Grid */}
        <section
          aria-label={pickLang(lang, "شاخص‌های کلیدی مالی", "المؤشرات المالية الرئيسية", "Key financial metrics")}
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(
                  lang,
                  `درآمد ناخالص ریالی (${formatLocalizedNumber(windowDays, lang)} روز)`,
                  `إجمالي الإيرادات بالريال/التومان (${formatLocalizedNumber(windowDays, lang)} يوماً)`,
                  `Gross Toman Revenue (${formatLocalizedNumber(windowDays, lang)}d)`,
                )}
              </span>
              <span className="grid size-9 place-items-center rounded-xl bg-success-soft text-success-fg">
                <Icon name="credit-card" size={18} />
              </span>
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedToman(m.paymentsWindow.paidToman, lang)}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(lang, "کل دوره:", "الإجمالي الكلي:", "All-time:")}{" "}
              {formatLocalizedToman(m.paymentsAllTime.paidToman, lang)}
              {m.paymentsWindow.paidUsdCents > 0
                ? pickLang(
                    lang,
                    ` · دریافت ارزی جداگانه: ${formatLocalizedUsd(m.paymentsWindow.paidUsdCents / 100, lang)}`,
                    ` · مدفوعات دولارية منفصلة: ${formatLocalizedUsd(m.paymentsWindow.paidUsdCents / 100, lang)}`,
                    ` · Separate USD receipts: ${formatLocalizedUsd(m.paymentsWindow.paidUsdCents / 100, lang)}`,
                  )
                : ""}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(
                  lang,
                  "هزینهٔ متغیر AI کلید مرکزی (برآورد)",
                  "تكلفة AI المتغيرة للمفتاح المركزي (تقدير)",
                  "Variable Platform-Key AI Cost (Est.)",
                )}
              </span>
              <span className="grid size-9 place-items-center rounded-xl bg-warning-soft text-warning-fg">
                <Icon name="zap" size={18} />
              </span>
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedToman(m.totalAttributedPlatformCostToman, lang)}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(
                lang,
                `${formatLocalizedNumber(m.aiUsageWindow.pricedPlatformCalls, lang)} درخواست قیمت‌دار · ${formatLocalizedNumber(m.aiUsageWindow.byokCalls, lang)} درخواست BYOK (هزینهٔ صفر پلتفرم)`,
                `${formatLocalizedNumber(m.aiUsageWindow.pricedPlatformCalls, lang)} طلب مسعّر · ${formatLocalizedNumber(m.aiUsageWindow.byokCalls, lang)} طلب BYOK (تكلفة صفر على المنصة)`,
                `${formatLocalizedNumber(m.aiUsageWindow.pricedPlatformCalls, lang)} priced calls · ${formatLocalizedNumber(m.aiUsageWindow.byokCalls, lang)} BYOK calls ($0 platform cost)`,
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(
                  lang,
                  "حاشیهٔ مشارکت ریالی (برآورد)",
                  "هامش المساهمة بالتومان (تقدير)",
                  "Toman Contribution Margin (Est.)",
                )}
              </span>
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
              {formatLocalizedToman(m.contributionMarginToman, lang)}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(lang, "هزینهٔ هر تحویل موفق:", "تكلفة كل تسليم ناجح:", "Cost per successful delivery:")}{" "}
              {m.costPerSucceededRunToman !== null
                ? formatLocalizedToman(m.costPerSucceededRunToman, lang)
                : pickLang(lang, "بدون تحویل ثبت‌شده", "لا توجد تسليمات مسجلة", "No recorded deliveries")}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {pickLang(
                  lang,
                  "مشترکین پولی فعال و نرخ تبدیل",
                  "المشتركون المدفوعون النشطون ومعدل التحويل",
                  "Active Paid Subscribers & Conversion",
                )}
              </span>
              <span className="grid size-9 place-items-center rounded-xl bg-info-soft text-info-fg">
                <Icon name="user" size={18} />
              </span>
            </div>
            <div className="mt-3 text-2xl font-black text-fg">
              {formatLocalizedNumber(m.activePaidSubscribers, lang)}{" "}
              <span className="text-sm font-semibold text-muted">
                {pickLang(lang, "مشترک فعال", "مشترك نشط", "active")}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {pickLang(
                lang,
                `نرخ تبدیل کل کاربران: ${formatLocalizedNumber(m.conversionRatePct, lang)}${pctSign} از ${formatLocalizedNumber(m.users.total, lang)} کاربر`,
                `معدل تحويل إجمالي المستخدمين: ${formatLocalizedNumber(m.conversionRatePct, lang)}${pctSign} من ${formatLocalizedNumber(m.users.total, lang)} مستخدم`,
                `Overall conversion: ${formatLocalizedNumber(m.conversionRatePct, lang)}${pctSign} of ${formatLocalizedNumber(m.users.total, lang)} users`,
              )}
            </p>
          </div>
        </section>

        {/* Break-even Progress + Active Tier Distribution */}
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-fg">
                {pickLang(
                  lang,
                  "پیشرفت پوشش هزینهٔ ثابت ماهانه (Break-Even)",
                  "تقدّم تغطية التكاليف الثابتة الشهرية (Break-Even)",
                  "Monthly Fixed-Cost Coverage (Break-Even)",
                )}
              </h2>
              {m.breakEvenProgressPct !== null && (
                <span className="badge badge-brand">
                  {formatLocalizedNumber(m.breakEvenProgressPct, lang)}
                  {pctSign}
                </span>
              )}
            </div>
            {m.fixedCostTargetToman ? (
              <div className="mt-4 space-y-2.5">
                <div className="flex justify-between text-xs text-muted">
                  <span>
                    {pickLang(lang, "حاشیهٔ مشارکت فعلی:", "هامش المساهمة الحالي:", "Current margin:")}{" "}
                    {formatLocalizedToman(m.contributionMarginToman, lang)}
                  </span>
                  <span>
                    {pickLang(lang, "هدف ماهانه:", "الهدف الشهري:", "Monthly target:")}{" "}
                    {formatLocalizedToman(m.fixedCostTargetToman, lang)}
                  </span>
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
                  {pickLang(lang, "بر اساس متغیر محیطی ", "محسوب بناءً على متغير البيئة ", "Calculated from environment variable ")}
                  <code dir="ltr">MONTHLY_FIXED_COST_TOMAN</code>
                  {pickLang(lang, " محاسبه شده است.", ".", ".")}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-7 text-muted">
                {pickLang(
                  lang,
                  "برای نمایش نوار پیشرفت نقطهٔ سربه‌سر، هزینهٔ ثابت ماهانهٔ منتسب به IdeaApp را در متغیر محیطی ",
                  "لعرض شريط تقدّم نقطة التعادل، اضبط التكلفة الثابتة الشهرية المخصّصة لـ IdeaApp في متغير البيئة ",
                  "To display the break-even progress bar, set the monthly fixed cost allocated to IdeaApp in ",
                )}
                <code dir="ltr" className="rounded bg-surface-3 px-1.5 py-0.5 text-fg">
                  MONTHLY_FIXED_COST_TOMAN
                </code>
                {pickLang(
                  lang,
                  " تنظیم کنید (از حدس‌زدن مبلغ ثابت خودداری شده است).",
                  " (تم تجنّب تخمين قيمة ثابتة افتراضية).",
                  " (no placeholder figure is assumed).",
                )}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "ترکیب مشترکین فعال و عملکرد تحویل محصول",
                "توزيع المشتركين النشطين وأداء تسليم المنتجات",
                "Active Subscriber Mix & Delivery Performance",
              )}
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              {(["plus", "pro", "max"] as const).map((tier) => (
                <div key={tier} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="text-xs font-semibold text-muted">
                    {pickLang(
                      lang,
                      `طرح ${localizedPlanMeta(tier, lang).name}`,
                      `باقة ${localizedPlanMeta(tier, lang).name}`,
                      `${localizedPlanMeta(tier, lang).name} Plan`,
                    )}
                  </div>
                  <div className="mt-1 text-xl font-black text-fg">
                    {formatLocalizedNumber(m.subscriptions[tier], lang)}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs sm:grid-cols-3">
              <div>
                <span className="text-muted">
                  {pickLang(lang, "نرخ موفقیت ایجنت‌ها:", "معدل نجاح الوكلاء:", "Agent success rate:")}
                </span>
                <div className="mt-0.5 font-extrabold text-fg">
                  {m.workflowSuccessRatePct !== null
                    ? `${formatLocalizedNumber(m.workflowSuccessRatePct, lang)}${pctSign}`
                    : "—"}
                </div>
              </div>
              <div>
                <span className="text-muted">
                  {pickLang(lang, "میانگین زمان تحویل:", "متوسط زمن التسليم:", "Avg delivery time:")}
                </span>
                <div className="mt-0.5 font-extrabold text-fg">
                  {formatDuration(m.deliveryWindow.avgDeliverySeconds, lang)}
                </div>
              </div>
              <div>
                <span className="text-muted">
                  {pickLang(lang, "پروژه‌های جدید بازه:", "المشاريع الجديدة في النطاق:", "New projects in window:")}
                </span>
                <div className="mt-0.5 font-extrabold text-fg">
                  {formatLocalizedNumber(m.deliveryWindow.projectsCreated, lang)} (
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(m.deliveryWindow.websitesCreated, lang)} سایت · ${formatLocalizedNumber(m.deliveryWindow.appsCreated, lang)} اپ`,
                    `${formatLocalizedNumber(m.deliveryWindow.websitesCreated, lang)} موقع · ${formatLocalizedNumber(m.deliveryWindow.appsCreated, lang)} تطبيق`,
                    `${formatLocalizedNumber(m.deliveryWindow.websitesCreated, lang)} web · ${formatLocalizedNumber(m.deliveryWindow.appsCreated, lang)} app`,
                  )}
                  )
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Model Spend & Recent Paid Orders */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "تفکیک مصرف کلید مرکزی به تفکیک مدل",
                "تفصيل استهلاك المفتاح المركزي حسب النموذج",
                "Platform-Key Spend by Model",
              )}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(
                lang,
                "بیشترین مصرف توکن و هزینهٔ برآوردی در بازهٔ انتخابی",
                "أعلى استهلاك للرموز والتكلفة التقديرية في النطاق المختار",
                "Top token usage and estimated cost in the selected window",
              )}
            </p>
            {m.modelBreakdown.length === 0 ? (
              <p className="mt-6 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
                {pickLang(
                  lang,
                  "در این بازه مصرفی با کلید مرکزی پلتفرم ثبت نشده است.",
                  "لم يُسجّل أي استهلاك عبر المفتاح المركزي للمنصة في هذا النطاق.",
                  "No platform-key usage recorded in this window.",
                )}
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "مدل", "النموذج", "Model")}
                      </th>
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "درخواست", "الطلبات", "Calls")}
                      </th>
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "توکن کل", "إجمالي الرموز", "Total Tokens")}
                      </th>
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "برآورد هزینه", "التكلفة التقديرية", "Est. Cost")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {m.modelBreakdown.map((item) => (
                      <tr key={`${item.provider}:${item.model}`}>
                        <td className="py-2.5 font-mono text-[11px] text-fg" dir="ltr">
                          {item.model}
                        </td>
                        <td className="py-2.5">
                          {formatLocalizedNumber(item.calls, lang)}
                          {item.unpricedCalls > 0 && (
                            <span className="ms-1 text-[10px] text-warning-fg">
                              (
                              {pickLang(
                                lang,
                                `${formatLocalizedNumber(item.unpricedCalls, lang)} بی‌نرخ`,
                                `${formatLocalizedNumber(item.unpricedCalls, lang)} بلا سعر`,
                                `${formatLocalizedNumber(item.unpricedCalls, lang)} unpriced`,
                              )}
                              )
                            </span>
                          )}
                        </td>
                        <td className="py-2.5">{formatLocalizedNumber(item.tokens, lang)}</td>
                        <td className="py-2.5 font-bold text-fg">
                          {formatLocalizedToman(item.estimatedCostToman, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(lang, "آخرین سفارش‌های موفق", "أحدث الطلبات المدفوعة", "Recent Paid Orders")}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(
                lang,
                `${formatLocalizedNumber(m.paymentsWindow.paidOrders, lang)} پرداخت موفق · ${formatLocalizedNumber(m.paymentsWindow.pendingOrders, lang)} در انتظار · ${formatLocalizedNumber(m.paymentsWindow.failedOrders, lang)} ناموفق در بازه`,
                `${formatLocalizedNumber(m.paymentsWindow.paidOrders, lang)} مدفوع · ${formatLocalizedNumber(m.paymentsWindow.pendingOrders, lang)} قيد الانتظار · ${formatLocalizedNumber(m.paymentsWindow.failedOrders, lang)} فاشل في النطاق`,
                `${formatLocalizedNumber(m.paymentsWindow.paidOrders, lang)} paid · ${formatLocalizedNumber(m.paymentsWindow.pendingOrders, lang)} pending · ${formatLocalizedNumber(m.paymentsWindow.failedOrders, lang)} failed in window`,
              )}
            </p>
            {m.recentPaidOrders.length === 0 ? (
              <p className="mt-6 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
                {pickLang(
                  lang,
                  "هنوز سفارش پرداخت‌شده‌ای ثبت نشده است.",
                  "لم تُسجّل أي طلبات مدفوعة بعد.",
                  "No paid orders recorded yet.",
                )}
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "طرح", "الباقة", "Plan")}
                      </th>
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "درگاه", "البوابة", "Provider")}
                      </th>
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "مبلغ", "المبلغ", "Amount")}
                      </th>
                      <th className="pb-2.5 text-start font-semibold">
                        {pickLang(lang, "زمان", "التاريخ", "Date")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {m.recentPaidOrders.map((order) => (
                      <tr key={order.id}>
                        <td className="py-2.5 font-bold text-fg">
                          {localizedPlanMeta(order.plan, lang).name}
                        </td>
                        <td className="py-2.5 text-muted">
                          {paymentProviderLabel(order.provider, lang)}
                        </td>
                        <td className="py-2.5 font-bold text-fg">
                          {order.currency === "IRT"
                            ? formatLocalizedToman(order.amount, lang)
                            : formatLocalizedUsd(order.amount / 100, lang)}
                        </td>
                        <td className="py-2.5 text-muted">
                          {order.paidAt ? formatLocalizedDate(order.paidAt, lang) : "—"}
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
