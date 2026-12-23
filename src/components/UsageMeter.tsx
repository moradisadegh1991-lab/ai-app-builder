"use client";

import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { DEFAULT_FREE_TIER_RPD, DEFAULT_FREE_TIER_RPM, UNLIMITED_TOKENS, WINDOW_HOURS } from "@/lib/billing/plans";
import type { UsageSummary } from "@/lib/billing/subscription";
import {
  formatLocalizedDate,
  formatLocalizedDateTime,
  formatLocalizedNumber,
  formatLocalizedTokens,
  localizedPlanMeta,
  USAGE_COPY,
  type AppLanguage,
} from "@/lib/i18n";

function Bar({
  label,
  used,
  limit,
  resetsAt,
  lang,
}: {
  label: string;
  used: number;
  limit: number;
  resetsAt: string | null;
  lang: AppLanguage;
}) {
  const t = USAGE_COPY[lang];
  const unlimited = limit >= UNLIMITED_TOKENS;
  const percent = unlimited ? 0 : limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const color = percent >= 90 ? "bg-danger" : percent >= 70 ? "bg-warning" : "bg-success";
  const ofWord = lang === "en" ? "of" : lang === "ar" ? "من" : "از";
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span>{label}</span>
        <span className="text-muted">
          {unlimited
            ? `${formatLocalizedTokens(used, lang)} ${t.tokensUnit} · ${t.unlimitedBadge}`
            : `${formatLocalizedTokens(used, lang)} ${ofWord} ${formatLocalizedTokens(limit, lang)} ${t.tokensUnit}`}
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-surface-3"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={`h-full ${color}`} style={{ width: `${percent}%` }} />
      </div>
      {resetsAt && used > 0 && (
        <div className="mt-1 text-[11px] text-muted">{t.resetsAt(formatLocalizedDateTime(resetsAt, lang))}</div>
      )}
    </div>
  );
}

/** Plan name and the two rolling usage windows (5 hours and 7 days), trilingual fa/ar/en. */
export function UsageMeter({ usage }: { usage: UsageSummary }) {
  const { lang } = useLanguage();
  const t = USAGE_COPY[lang];
  const planMeta = localizedPlanMeta(usage.plan.id, lang, usage.plan.name);
  const isUnlimited = usage.window.limit >= UNLIMITED_TOKENS;
  const creditTokens = usage.creditTokens ?? 0;

  const subtext = usage.currentPeriodEnd
    ? t.activeUntil(formatLocalizedDate(usage.currentPeriodEnd, lang))
    : isUnlimited || (usage.plan.priceUsd === 0 && usage.plan.id === "max")
      ? lang === "en"
        ? "Developer account"
        : lang === "ar"
          ? "حساب مطوّر"
          : "حساب توسعه‌دهنده"
      : lang === "en"
        ? "Free forever"
        : lang === "ar"
          ? "مجاني بلا انتهاء"
          : "رایگان و بدون انقضا";

  const tierText =
    usage.plan.modelTier === "economy"
      ? lang === "en"
        ? "Economy models"
        : lang === "ar"
          ? "النماذج الاقتصادية"
          : "مدل‌های اقتصادی"
      : lang === "en"
        ? "Flagship models"
        : lang === "ar"
          ? "النماذج الرائدة"
          : "مدل‌های اصلی";

  const actionLabel =
    usage.plan.id === "free"
      ? t.upgradePlan
      : lang === "en"
        ? "Renew or change plan"
        : lang === "ar"
          ? "تمديد أو تغيير الباقة"
          : "تمدید یا تغییر طرح";

  const footerNote =
    lang === "en"
      ? "Usage includes tokens reserved for in-flight jobs. Personal API keys (BYOK) bypass plan token caps."
      : lang === "ar"
        ? "يشمل الاستهلاك الرموز المحجوزة للطلبات الجارية. مفاتيح API الشخصية لا تخضع لسقف الباقة."
        : "مصرف شامل بودجهٔ رزروشده برای درخواست‌های در حال اجراست. کلید شخصی سقف طرح ندارد؛ بودجهٔ هر اجرای تیم همچنان اعمال می‌شود.";

  const isFreePlan = usage.plan.id === "free" && !isUnlimited;

  if (isFreePlan) {
    const trial = usage.freeTrial;
    const consumed = trial?.consumedProducts ?? 0;
    const maxProducts = trial?.maxProducts ?? 1;
    const daysRemaining = trial?.daysRemaining ?? 7;
    const isExpired = trial?.isExpired ?? false;
    const isExhausted = trial?.isExhausted ?? false;

    return (
      <section dir="rtl" className="card flex flex-col gap-3 text-start text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="eyebrow">دوره آزمایشی رایگان</span>
            <h2 className="mt-1 font-bold text-fg">طرح رایگان: ۱ محصول یا مهلت ۷ روزه</h2>
            <p className="mt-1 text-xs leading-6 text-muted">
              در طرح رایگان می‌توانید ۱ محصول کامل بسازید یا تا پایان مهلت ۷ روزه از استودیو استفاده کنید. حذف پروژه سهمیه رایگان را بازنشانی نمی‌کند و خطاهای زیرساختی از سهمیه شما کسر نمی‌شوند.
            </p>
          </div>
          <Link href="/pricing" className="btn-primary btn-sm shrink-0">
            ارتقای طرح و شارژ کیف پول
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
          <span className={`badge ${isExhausted ? "badge-warning" : "badge-success"}`}>
            محصول رایگان: {formatLocalizedNumber(consumed, "fa")} از {formatLocalizedNumber(maxProducts, "fa")}
          </span>
          <span className={`badge ${isExpired ? "badge-danger" : ""}`}>
            {isExpired
              ? "مهلت ۷ روزه به پایان رسیده"
              : `${formatLocalizedNumber(daysRemaining, "fa")} روز باقی‌مانده از دوره ۷ روزه`}
          </span>
        </div>
      </section>
    );
  }

  return (
    <section className="card flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold">
              {t.activePlan} {planMeta.name}
            </h2>
            {creditTokens > 0 && !isUnlimited && (
              <span className="badge badge-success text-[10px]">
                {t.bonusTokensBadge(formatLocalizedTokens(creditTokens, lang))}
              </span>
            )}
          </div>
          <p className="text-xs text-muted">
            {subtext}
            {" · "}
            {tierText}
          </p>
        </div>
        <Link href="/pricing" className="btn-secondary">
          {actionLabel}
        </Link>
      </div>
      <Bar label={t.windowLabel(WINDOW_HOURS)} {...usage.window} lang={lang} />
      <Bar label={t.weekLabel} {...usage.week} lang={lang} />
      {usage.plan.id === "free" && !isUnlimited && (
        <div className="rounded-xl border border-primary-line/50 bg-primary-soft/35 px-3 py-2 text-[11px] leading-5 text-fg-2">
          {lang === "en"
            ? `AI Studio Free Tier: up to ${DEFAULT_FREE_TIER_RPM} req/min & ${DEFAULT_FREE_TIER_RPD} req/day on economy models. Charge your wallet anytime to lift rate limits.`
            : lang === "ar"
              ? `الحصة المجانية (أسلوب AI Studio): حتى ${formatLocalizedNumber(DEFAULT_FREE_TIER_RPM, lang)} طلبات/دقيقة و${formatLocalizedNumber(DEFAULT_FREE_TIER_RPD, lang)} طلباً/يوم على النماذج الاقتصادية. اشحن محفظتك لرفع الحد فوراً.`
              : `سهمیهٔ رایگان (سبک AI Studio): تا ${formatLocalizedNumber(DEFAULT_FREE_TIER_RPM, lang)} درخواست در دقیقه و ${formatLocalizedNumber(DEFAULT_FREE_TIER_RPD, lang)} درخواست در روز روی مدل‌های اقتصادی. با شارژ کیف پول، این محدودیت برداشته می‌شود.`}
        </div>
      )}
      <p className="text-[11px] text-muted">{footerNote}</p>
    </section>
  );
}
