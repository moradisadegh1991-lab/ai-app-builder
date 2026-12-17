import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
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

export async function AdminRevenueSection({
  windowDays,
  lang,
}: {
  windowDays: number;
  lang: AppLanguage;
}) {
  const m = await loadRevenueDashboard(windowDays);
  const pctSign = pickLang(lang, "٪", "٪", "%");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted">
          <Icon name="clock" size={15} className="text-primary" />
          {pickLang(lang, "بازهٔ گزارش‌گیری عملیاتی:", "نطاق التقرير التشغيلي:", "Operational reporting window:")}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group">
            {[
              { value: 7, label: pickLang(lang, "۷ روز اخیر", "آخر ٧ أيام", "Last 7 days") },
              { value: 30, label: pickLang(lang, "۳۰ روز اخیر", "آخر ٣٠ يوماً", "Last 30 days") },
              { value: 90, label: pickLang(lang, "۹۰ روز اخیر", "آخر ٩٠ يوماً", "Last 90 days") },
            ].map((item) => (
              <Link
                key={item.value}
                href={`/admin/finance?tab=revenue&days=${item.value}`}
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
          <a href={`/api/admin/revenue?days=${windowDays}&format=csv`} className="btn-secondary btn-sm" download>
            <Icon name="download" size={14} />
            {pickLang(lang, "خروجی CSV دفتر مالی", "تصدير CSV للدفتر المالي", "Export Ledger CSV")}
          </a>
        </div>
      </div>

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
              `در این بازه ${formatLocalizedNumber(m.aiUsageWindow.unpricedPlatformCalls, lang)} درخواست کلید مرکزی بدون نرخ تومانی تأییدشده و ${formatLocalizedToman(m.aiUsageWindow.heldReserveToman, lang)} رزرو باز ثبت شده است. تعرفه‌ها را در `,
              `سُجّل في هذا النطاق ${formatLocalizedNumber(m.aiUsageWindow.unpricedPlatformCalls, lang)} طلب بدون تسعير مؤكد و${formatLocalizedToman(m.aiUsageWindow.heldReserveToman, lang)} احتياطي معلّق. راجع الأسعار في `,
              `${formatLocalizedNumber(m.aiUsageWindow.unpricedPlatformCalls, lang)} platform-key request(s) lack a verified Toman tariff and ${formatLocalizedToman(m.aiUsageWindow.heldReserveToman, lang)} remain in held reserve. Configure rates in `,
            )}
            <Link href="/admin/models" className="font-bold underline">
              {pickLang(lang, "بخش مدل‌ها و تعرفه", "قسم النماذج والتسعير", "Models & Pricing")}
            </Link>
            .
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
              "همهٔ درخواست‌های کلید مرکزی در بازهٔ انتخابی دارای نرخ ثبت‌شده هستند.",
              "جميع طلبات المفتاح المركزي في النطاق المختار تملك أسعاراً مسجّلة.",
              "All platform-key requests in the selected window have recorded tariffs.",
            )}
          </span>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, `درآمد ناخالص (${formatLocalizedNumber(windowDays, lang)} روز)`, `إجمالي الإيرادات (${formatLocalizedNumber(windowDays, lang)}د)`, `Gross Revenue (${formatLocalizedNumber(windowDays, lang)}d)`)}</span>
            <span className="grid size-9 place-items-center rounded-xl bg-success-soft text-success-fg">
              <Icon name="credit-card" size={18} />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-fg">{formatLocalizedToman(m.paymentsWindow.paidToman, lang)}</div>
          <p className="mt-1.5 text-xs text-muted">
            {pickLang(lang, "کل دوره:", "الإجمالي الكلي:", "All-time:")} {formatLocalizedToman(m.paymentsAllTime.paidToman, lang)}
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "هزینهٔ متغیر AI (برآورد)", "تكلفة AI المتغيرة (تقدير)", "Variable AI Cost (Est.)")}</span>
            <span className="grid size-9 place-items-center rounded-xl bg-warning-soft text-warning-fg">
              <Icon name="zap" size={18} />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-fg">{formatLocalizedToman(m.totalAttributedPlatformCostToman, lang)}</div>
          <p className="mt-1.5 text-xs text-muted">
            {formatLocalizedNumber(m.aiUsageWindow.pricedPlatformCalls, lang)} priced · {formatLocalizedNumber(m.aiUsageWindow.byokCalls, lang)} BYOK
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "حاشیهٔ مشارکت (برآورد)", "هامش المساهمة (تقدير)", "Contribution Margin (Est.)")}</span>
            <span className={`grid size-9 place-items-center rounded-xl ${m.contributionMarginToman >= 0 ? "bg-primary-soft text-primary-soft-fg" : "bg-danger-soft text-danger-fg"}`}>
              <Icon name="layers" size={18} />
            </span>
          </div>
          <div className={`mt-3 text-2xl font-black ${m.contributionMarginToman >= 0 ? "text-fg" : "text-danger-fg"}`}>
            {formatLocalizedToman(m.contributionMarginToman, lang)}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {pickLang(lang, "هزینهٔ هر تحویل:", "تكلفة كل تسليم:", "Cost per delivery:")}{" "}
            {m.costPerSucceededRunToman !== null ? formatLocalizedToman(m.costPerSucceededRunToman, lang) : "—"}
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "مشترکین پولی فعال", "المشتركون المدفوعون", "Active Paid Subscribers")}</span>
            <span className="grid size-9 place-items-center rounded-xl bg-info-soft text-info-fg">
              <Icon name="user" size={18} />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-fg">{formatLocalizedNumber(m.activePaidSubscribers, lang)}</div>
          <p className="mt-1.5 text-xs text-muted">
            {pickLang(lang, `نرخ تبدیل: ${formatLocalizedNumber(m.conversionRatePct, lang)}${pctSign}`, `معدل التحويل: ${formatLocalizedNumber(m.conversionRatePct, lang)}${pctSign}`, `Conversion: ${formatLocalizedNumber(m.conversionRatePct, lang)}${pctSign}`)}
          </p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(lang, "پوشش هزینهٔ ثابت ماهانه (Break-Even)", "تغطية التكاليف الثابتة (Break-Even)", "Monthly Break-Even Progress")}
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
                <span>{formatLocalizedToman(m.contributionMarginToman, lang)}</span>
                <span>{formatLocalizedToman(m.fixedCostTargetToman, lang)}</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${m.breakEvenProgressPct ?? 0}%` }} />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted">
              {pickLang(lang, "متغیر محیطی MONTHLY_FIXED_COST_TOMAN تنظیم نشده است.", "لم يتم ضبط MONTHLY_FIXED_COST_TOMAN.", "Set MONTHLY_FIXED_COST_TOMAN to track break-even.")}
            </p>
          )}
        </div>

        <div className="panel p-6">
          <h2 className="text-base font-extrabold text-fg">
            {pickLang(lang, "ترکیب مشترکین و عملکرد تحویل", "توزيع المشتركين وأداء التسليم", "Subscriber Mix & Delivery")}
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            {(["plus", "pro", "max"] as const).map((tier) => (
              <div key={tier} className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="text-xs font-semibold text-muted">{localizedPlanMeta(tier, lang).name}</div>
                <div className="mt-1 text-xl font-black text-fg">{formatLocalizedNumber(m.subscriptions[tier], lang)}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4 text-xs">
            <div>
              <span className="text-muted">{pickLang(lang, "موفقیت ایجنت:", "نجاح الوكلاء:", "Success rate:")}</span>
              <div className="mt-0.5 font-extrabold text-fg">
                {m.workflowSuccessRatePct !== null ? `${formatLocalizedNumber(m.workflowSuccessRatePct, lang)}${pctSign}` : "—"}
              </div>
            </div>
            <div>
              <span className="text-muted">{pickLang(lang, "میانگین تحویل:", "متوسط التسليم:", "Avg delivery:")}</span>
              <div className="mt-0.5 font-extrabold text-fg">{formatDuration(m.deliveryWindow.avgDeliverySeconds, lang)}</div>
            </div>
            <div>
              <span className="text-muted">{pickLang(lang, "پروژه‌های جدید:", "مشاريع جديدة:", "New projects:")}</span>
              <div className="mt-0.5 font-extrabold text-fg">{formatLocalizedNumber(m.deliveryWindow.projectsCreated, lang)}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="panel p-6">
          <h2 className="text-base font-extrabold text-fg">
            {pickLang(lang, "مصرف به تفکیک مدل", "الاستهلاك حسب النموذج", "Spend by Model")}
          </h2>
          {m.modelBreakdown.length === 0 ? (
            <p className="mt-4 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
              {pickLang(lang, "مصرفی ثبت نشده است.", "لا يوجد استهلاك مسجّل.", "No platform usage recorded.")}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "مدل", "النموذج", "Model")}</th>
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "درخواست", "الطلبات", "Calls")}</th>
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "توکن کل", "إجمالي الرموز", "Tokens")}</th>
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "برآورد هزینه", "التكلفة", "Cost")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {m.modelBreakdown.map((item) => (
                    <tr key={`${item.provider}:${item.model}`}>
                      <td className="py-2 font-mono text-[11px] text-fg" dir="ltr">{item.model}</td>
                      <td className="py-2">{formatLocalizedNumber(item.calls, lang)}</td>
                      <td className="py-2">{formatLocalizedNumber(item.tokens, lang)}</td>
                      <td className="py-2 font-bold text-fg">{formatLocalizedToman(item.estimatedCostToman, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel p-6">
          <h2 className="text-base font-extrabold text-fg">
            {pickLang(lang, "آخرین سفارش‌های موفق", "أحدث الطلبات المدفوعة", "Recent Paid Orders")}
          </h2>
          {m.recentPaidOrders.length === 0 ? (
            <p className="mt-4 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
              {pickLang(lang, "سفارش پرداخت‌شده‌ای ثبت نشده است.", "لا توجد طلبات مدفوعة.", "No paid orders yet.")}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "طرح", "الباقة", "Plan")}</th>
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "درگاه", "البوابة", "Provider")}</th>
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "مبلغ", "المبلغ", "Amount")}</th>
                    <th className="pb-2 text-start font-semibold">{pickLang(lang, "زمان", "التاريخ", "Date")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {m.recentPaidOrders.map((order) => (
                    <tr key={order.id}>
                      <td className="py-2 font-bold text-fg">{localizedPlanMeta(order.plan, lang).name}</td>
                      <td className="py-2 text-muted">{paymentProviderLabel(order.provider, lang)}</td>
                      <td className="py-2 font-bold text-fg">
                        {order.currency === "IRT" ? formatLocalizedToman(order.amount, lang) : formatLocalizedUsd(order.amount / 100, lang)}
                      </td>
                      <td className="py-2 text-muted">{order.paidAt ? formatLocalizedDate(order.paidAt, lang) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
