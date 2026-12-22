"use client";

import Link from "next/link";
import { useState } from "react";
import { UNLIMITED_TOKENS } from "@/lib/billing/plans";
import type { UsageSummary } from "@/lib/billing/subscription";
import type { PlanId } from "@/lib/db/schema";
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedUsd,
  localizedPlanMeta,
  paymentProviderLabel,
  paymentStatusLabel,
  pickLang,
  projectKindLabel,
  roleLabel,
  type AppLanguage,
} from "@/lib/i18n";
import type {
  CryptoPaymentRequest,
  DynamicPlanConfig,
  PaymentGatewayConfig,
  SupportTicket,
  UserRole,
} from "@/lib/platform/shared";
import { TopUpAndCryptoPanel } from "@/components/billing/TopUpAndCryptoPanel";
import { UserUsageDashboard } from "@/components/billing/UserUsageDashboard";
import type { BillingRegion, CryptoNetwork } from "@/lib/billing/region";
import { formatDisplayMoney, type DisplayCurrency } from "@/lib/billing/currency";
import { CurrencyToggle } from "@/components/billing/CurrencyToggle";
import type { UserUsageDashboardData } from "@/lib/billing/usage-dashboard";
import type { WalletLedgerEntryView } from "@/lib/billing/wallet";
import { useLanguage } from "@/components/LanguageProvider";
import { UsageMeter } from "@/components/UsageMeter";
import { Icon, type IconName } from "@/components/ui/Icon";

type AccountTab = "profile" | "quota" | "history";

function formatPlanName(plan: string | undefined, lang: AppLanguage): string {
  if (!plan) return "—";
  if (plan === "free" || plan === "plus" || plan === "pro" || plan === "max") {
    return localizedPlanMeta(plan, lang).name;
  }
  return plan;
}

export interface AccountPaymentRow {
  id: string;
  plan: string | null;
  kind: "plan" | "topup" | "wallet" | "hosting";
  tokens: number | null;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AccountProjectRow {
  id: string;
  name: string;
  kind: string;
  status: string;
  updatedAt: string;
}

export function AccountDashboard({
  user,
  role,
  usage,
  projects,
  payments,
  cryptoOrders,
  tickets,
  paymentGateways,
  extraTokenPricing,
  plans,
  billing,
  wallet,
  usageDashboard,
}: {
  user: {
    id: string;
    email: string;
    name: string | null;
    githubLogin: string | null;
    googleLinked: boolean;
    avatarUrl: string | null;
    createdAt: string;
  };
  role: UserRole;
  usage: UsageSummary;
  projects: AccountProjectRow[];
  payments: AccountPaymentRow[];
  cryptoOrders: CryptoPaymentRequest[];
  tickets: SupportTicket[];
  paymentGateways: PaymentGatewayConfig;
  extraTokenPricing: { tomanPer100k: number; usdPer100k: number };
  plans?: Record<PlanId, DynamicPlanConfig>;
  /** Region-specific payment methods (Iran: bank + crypto; abroad: crypto only). */
  billing?: {
    region: BillingRegion;
    currency?: DisplayCurrency;
    zarinpalAvailable: boolean;
    zibalAvailable?: boolean;
    oxapayAvailable?: boolean;
    cryptoNetworks: CryptoNetwork[];
  };
  /** Toman pay-as-you-go wallet balance and recent ledger entries. */
  wallet?: { balanceToman: number; entries: WalletLedgerEntryView[] };
  /** Per-model, per-project, and daily usage/cost analytics with CSV export. */
  usageDashboard?: { data: UserUsageDashboardData; usdToTomanRate: number | null };
}) {
  const { lang } = useLanguage();
  const [tab, setTab] = useState<AccountTab>("profile");
  const [name, setName] = useState(user.name ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const tabs: { id: AccountTab; label: string; icon: IconName }[] = [
    { id: "profile", label: pickLang(lang, "پروفایل و حساب من", "ملفي الشخصي وحسابي", "Profile & Account"), icon: "user" },
    { id: "quota", label: pickLang(lang, "اشتراک، سهمیه و خرید توکن", "الاشتراك والحصة وشراء الرموز", "Plan, Quota & Top-Up"), icon: "zap" },
    { id: "history", label: pickLang(lang, "پرداخت‌ها و پشتیبانی", "المدفوعات والدعم الفني", "Payments & Support"), icon: "credit-card" },
  ];
  const displayCurrency: DisplayCurrency = billing?.currency ?? "IRT";
  const usdToTomanRate = usageDashboard?.usdToTomanRate ?? null;

  const isUnlimited = role === "developer" || usage.window.limit >= UNLIMITED_TOKENS;
  const activePlanName = isUnlimited
    ? pickLang(lang, "توسعه‌دهنده", "مطوّر", "Developer")
    : localizedPlanMeta(usage.plan.id, lang, usage.plan.name).name;
  const answeredTicketsCount = tickets.filter((t) => t.status === "answered").length;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(
          json.error ??
            pickLang(lang, "ذخیره پروفایل ناموفق بود.", "فشل حفظ الملف الشخصي.", "Failed to save profile."),
        );
      }
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          "نام نمایشی حساب کاربری با موفقیت به‌روزرسانی شد.",
          "تم تحديث الاسم الظاهر لحسابك بنجاح.",
          "Your display name has been updated.",
        ),
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Animated Account Hero */}
      <div className="ai-visual-frame relative p-6 sm:p-7">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-studio.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div
          className={`pointer-events-none absolute inset-0 ${
            lang === "en" ? "bg-gradient-to-r" : "bg-gradient-to-l"
          } from-[#0b1612]/95 via-[#0b1612]/80 to-[#0b1612]/60`}
        />
        <div className="ai-aurora-orb pointer-events-none absolute -top-10 end-10 size-44 rounded-full bg-emerald-400/20 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt="" className="size-16 rounded-2xl border-2 border-emerald-400/50 object-cover shadow-md" />
            ) : (
              <span className="grid size-16 place-items-center rounded-2xl bg-primary text-2xl font-black text-primary-fg shadow-md">
                {(name || user.email).slice(0, 1).toUpperCase()}
              </span>
            )}
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 text-[11px] font-bold text-emerald-200">
                <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
                {roleLabel(role, lang)}
              </div>
              <h1 className="mt-2 text-2xl font-black text-white">{name || user.githubLogin || user.email.split("@")[0]}</h1>
              <p className="font-mono text-xs text-emerald-100/75" dir="ltr">
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/dashboard#new-project" className="btn-primary btn-sm">
              <Icon name="plus" size={14} />
              {pickLang(lang, "ساخت پروژه جدید", "إنشاء مشروع جديد", "New Project")}
            </Link>
            <Link href="/settings" className="ai-glass-pill inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold">
              <Icon name="key" size={14} className="text-emerald-300" />
              {pickLang(lang, "کلیدهای API و GitHub", "مفاتيح API و GitHub", "API Keys & GitHub")}
            </Link>
          </div>
        </div>
      </div>

      {/* Quick KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">{pickLang(lang, "طرح فعال", "الباقة النشطة", "Active Plan")}</div>
          <div className="mt-1.5 text-xl font-black text-fg">{activePlanName}</div>
          <div className="mt-1 text-[11px] text-primary">
            {isUnlimited
              ? pickLang(lang, "∞ توکن نامحدود", "∞ رموز غير محدودة", "∞ Unlimited tokens")
              : pickLang(
                  lang,
                  `${formatLocalizedNumber(usage.week.limit, lang)} توکن هفتگی`,
                  `${formatLocalizedNumber(usage.week.limit, lang)} رمز أسبوعياً`,
                  `${formatLocalizedNumber(usage.week.limit, lang)} weekly tokens`,
                )}
          </div>
        </div>
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">{pickLang(lang, "پروژه‌های من", "مشاريعي", "My Projects")}</div>
          <div className="mt-1.5 text-xl font-black text-fg">{formatLocalizedNumber(projects.length, lang)}</div>
          <div className="mt-1 text-[11px] text-muted">
            {usage.plan.maxProjects === null
              ? pickLang(lang, "سقف: نامحدود", "الحد الأقصى: غير محدود", "Limit: Unlimited")
              : pickLang(
                  lang,
                  `سقف: ${formatLocalizedNumber(usage.plan.maxProjects, lang)}`,
                  `الحد الأقصى: ${formatLocalizedNumber(usage.plan.maxProjects, lang)}`,
                  `Limit: ${formatLocalizedNumber(usage.plan.maxProjects, lang)}`,
                )}
          </div>
        </div>
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">{pickLang(lang, "سفارش‌های پرداخت", "طلبات الدفع", "Payment Orders")}</div>
          <div className="mt-1.5 text-xl font-black text-fg">
            {formatLocalizedNumber(payments.length + cryptoOrders.length, lang)}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {pickLang(lang, "بانکی و ارز دیجیتال", "بنكية وعملات رقمية", "Card & Crypto")}
          </div>
        </div>
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">{pickLang(lang, "تیکت‌های پشتیبانی", "تذاكر الدعم", "Support Tickets")}</div>
          <div className="mt-1.5 text-xl font-black text-fg">{formatLocalizedNumber(tickets.length, lang)}</div>
          <div className="mt-1 text-[11px] text-muted">
            {pickLang(
              lang,
              `${formatLocalizedNumber(answeredTicketsCount, lang)} پاسخ‌داده‌شده`,
              `${formatLocalizedNumber(answeredTicketsCount, lang)} تم الرد عليها`,
              `${formatLocalizedNumber(answeredTicketsCount, lang)} answered`,
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? "border-primary bg-primary text-primary-fg shadow-xs"
                  : "border-line bg-surface text-fg-2 hover:border-primary-line hover:text-fg"
              }`}
            >
              <Icon name={t.icon} size={15} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROFILE */}
      {tab === "profile" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={saveProfile} className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(lang, "اطلاعات هویتی حساب", "معلومات الحساب", "Account Profile")}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(
                lang,
                "نام نمایشی خود در استودیو و داشبورد را ویرایش کنید.",
                "عدّل اسمك الظاهر في الاستوديو ولوحة التحكم.",
                "Update your display name across the studio and dashboard.",
              )}
            </p>

            <div className="mt-4 space-y-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
                {pickLang(lang, "نام نمایشی", "الاسم الظاهر", "Display Name")}
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <div className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
                {pickLang(lang, "ایمیل حساب", "البريد الإلكتروني", "Account Email")}
                <input type="text" dir="ltr" disabled className="input opacity-75" value={user.email} />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className={`badge ${user.githubLogin ? "badge-success" : ""}`}>
                  GitHub:{" "}
                  {user.githubLogin
                    ? `@${user.githubLogin}`
                    : pickLang(lang, "متصل نیست", "غير متصل", "Not connected")}
                </span>
                <span className={`badge ${user.googleLinked ? "badge-success" : ""}`}>
                  Google:{" "}
                  {user.googleLinked
                    ? pickLang(lang, "متصل", "متصل", "Connected")
                    : pickLang(lang, "متصل نیست", "غير متصل", "Not connected")}
                </span>
                <span className="badge">
                  {pickLang(
                    lang,
                    `عضویت: ${formatLocalizedDate(user.createdAt, lang)}`,
                    `تاريخ الانضمام: ${formatLocalizedDate(user.createdAt, lang)}`,
                    `Joined: ${formatLocalizedDate(user.createdAt, lang)}`,
                  )}
                </span>
              </div>
            </div>

            {notice && (
              <div
                role="status"
                className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  notice.ok
                    ? "border-success-line bg-success-soft text-success-fg"
                    : "border-danger-line bg-danger-soft text-danger-fg"
                }`}
              >
                {notice.text}
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button type="submit" className="btn-primary btn-sm" disabled={saving}>
                <Icon name="check" size={14} />
                {saving
                  ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
                  : pickLang(lang, "ذخیره تغییرات پروفایل", "حفظ تغييرات الملف الشخصي", "Save profile changes")}
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-fg">
                {pickLang(lang, "پروژه‌های اخیر من", "مشاريعي الأخيرة", "My Recent Projects")}
              </h2>
              <Link href="/dashboard" className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
                <span>{pickLang(lang, "همه پروژه‌ها", "جميع المشاريع", "All projects")}</span>
                <Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={13} />
              </Link>
            </div>
            {projects.length === 0 ? (
              <p className="mt-4 rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
                {pickLang(lang, "هنوز پروژه‌ای نساخته‌اید.", "لم تنشئ أي مشروع بعد.", "You haven't created any projects yet.")}
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {projects.slice(0, 5).map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/projects/${p.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs transition hover:border-primary-line"
                    >
                      <span className="font-bold text-fg">{p.name}</span>
                      <span className="badge">{projectKindLabel(p.kind, lang)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: QUOTA & TOP-UP */}
      {tab === "quota" && (
        <div className="flex flex-col gap-5">
          {isUnlimited ? (
            <div className="rounded-2xl border border-success-line bg-success-soft p-5 text-sm text-success-fg">
              <div className="flex items-center gap-2 font-black">
                <Icon name="sparkles" size={18} />
                <span>
                  {pickLang(
                    lang,
                    "حساب توسعه‌دهنده نامحدود فعال است!",
                    "حساب المطوّر غير المحدود مفعّل!",
                    "Unlimited Developer Account Active!",
                  )}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-6">
                {pickLang(
                  lang,
                  "شما هیچ محدودیتی در مصرف توکن ۵ ساعته، هفتگی، سقف هزینه یا تعداد پروژه‌ها ندارید و به تمامی مدل‌های پرچم‌دار دسترسی کامل دارید.",
                  "ليس لديك أي قيود على استهلاك الرموز كل 5 ساعات أو أسبوعياً أو سقف التكلفة أو عدد المشاريع، وتملك وصولاً كاملاً لجميع النماذج الرائدة.",
                  "You have no 5-hour, weekly, cost, or project limits and enjoy full access to all flagship AI models.",
                )}
              </p>
            </div>
          ) : (
            <UsageMeter usage={usage} />
          )}

          {wallet && (
            <div className="rounded-2xl border border-primary-line/70 bg-surface p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-muted">
                    {pickLang(lang, "موجودی کیف پول (پرداخت بر اساس مصرف)", "رصيد المحفظة (الدفع حسب الاستخدام)", "Pay-as-you-go Wallet Balance")}
                  </div>
                  <div className="mt-1 text-2xl font-black text-primary">
                    {formatDisplayMoney(wallet.balanceToman, displayCurrency, usdToTomanRate, lang)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <CurrencyToggle initialCurrency={displayCurrency} compact />
                  <span className="badge badge-brand">
                    {pickLang(lang, "دفتر کل تراکنشی", "دفتر أستاذ آمن", "Append-only Ledger")}
                  </span>
                </div>
              </div>
              {wallet.entries.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
                  {wallet.entries.slice(0, 8).map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2">
                      <div className="min-w-0">
                        <span className="font-bold text-fg">
                          {entry.kind === "deposit"
                            ? pickLang(lang, "شارژ کیف پول", "شحن المحفظة", "Wallet deposit")
                            : entry.kind === "grant"
                              ? pickLang(lang, "اعتبار هدیه / مدیر", "رصيد إضافي", "Admin grant")
                              : entry.kind === "refund"
                                ? pickLang(lang, "بازگشت اعتبار", "استرداد رصيد", "Refund")
                                : pickLang(lang, "مصرف سرویس", "استخدام الخدمة", "Usage settlement")}
                        </span>
                        {entry.note && <span className="ms-2 text-[11px] text-muted">({entry.note})</span>}
                      </div>
                      <span className={`font-extrabold ${entry.amountToman >= 0 ? "text-success-fg" : "text-danger-fg"}`}>
                        {entry.amountToman >= 0 ? "+" : "-"}
                        {formatDisplayMoney(Math.abs(entry.amountToman), displayCurrency, usdToTomanRate, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-line bg-surface p-5 shadow-xs">
            <div className="text-start">
              <h3 className="text-sm font-extrabold text-fg">
                {pickLang(lang, "شارژ کیف پول و انتخاب درگاه پرداخت", "شحن المحفظة واختيار بوابة الدفع", "Top Up Wallet & Plans")}
              </h3>
              <p className="mt-1 text-xs text-muted">
                {pickLang(
                  lang,
                  "برای شارژ کیف پول یا خرید اشتراک از طریق زیبال، زرین‌پال یا تتر (OxaPay) به صفحه طرح‌ها و پرداخت بروید.",
                  "لشحن المحفظة أو الاشتراك انتقل إلى صفحة الباقات والدفع.",
                  "Visit the Pricing & Checkout page to top up or upgrade via Zibal, Zarinpal, or OxaPay USDT.",
                )}
              </p>
            </div>
            <Link href="/pricing#topup" className="btn-primary btn-sm shrink-0">
              {pickLang(lang, "رفتن به صفحه طرح‌ها و شارژ", "الذهاب إلى الباقات والشحن", "Go to Pricing & Top Up")}
            </Link>
          </div>

          {usageDashboard && (
            <UserUsageDashboard
              initialData={usageDashboard.data}
              currency={displayCurrency}
              usdToTomanRate={usdToTomanRate}
            />
          )}
        </div>
      )}

      {/* TAB 3: PAYMENTS & SUPPORT TICKETS */}
      {tab === "history" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "تاریخچه پرداخت‌ها و تراکنش‌های رمزارزی",
                "سجل المدفوعات ومعاملات العملات الرقمية",
                "Payment & Crypto History",
              )}
            </h2>
            {payments.length === 0 && cryptoOrders.length === 0 ? (
              <p className="mt-4 rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
                {pickLang(lang, "تراکنشی ثبت نشده است.", "لم تُسجّل أي معاملة بعد.", "No transactions recorded yet.")}
              </p>
            ) : (
              <div className="mt-4 space-y-2 text-xs">
                {cryptoOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3">
                    <div>
                      <div className="font-bold text-fg">
                        {o.kind === "plan"
                          ? pickLang(
                              lang,
                              `طرح ${formatPlanName(o.plan, lang)}`,
                              `باقة ${formatPlanName(o.plan, lang)}`,
                              `${formatPlanName(o.plan, lang)} Plan`,
                            )
                          : pickLang(
                              lang,
                              `+${formatLocalizedNumber(o.tokens ?? 0, lang)} توکن`,
                              `+${formatLocalizedNumber(o.tokens ?? 0, lang)} رمز`,
                              `+${formatLocalizedNumber(o.tokens ?? 0, lang)} tokens`,
                            )}{" "}
                        ({o.network})
                      </div>
                      <div className="font-mono text-[10px] text-muted" dir="ltr">
                        TX: {o.txHash.slice(0, 24)}…
                      </div>
                    </div>
                    <span className={`badge ${o.status === "approved" ? "badge-success" : o.status === "rejected" ? "badge-danger" : "badge-info"}`}>
                      {paymentStatusLabel(o.status, lang)}
                    </span>
                  </div>
                ))}
                {payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3">
                    <div>
                      <div className="font-bold text-fg">
                        {p.kind === "wallet"
                          ? pickLang(lang, "شارژ کیف پول", "شحن المحفظة", "Wallet deposit")
                          : p.kind === "hosting"
                            ? pickLang(lang, "میزبانی زیردامنه", "استضافة النطاق الفرعي", "Subdomain Hosting")
                            : p.kind === "topup"
                              ? pickLang(
                                  lang,
                                  `+${formatLocalizedNumber(p.tokens ?? 0, lang)} توکن`,
                                  `+${formatLocalizedNumber(p.tokens ?? 0, lang)} رمز`,
                                  `+${formatLocalizedNumber(p.tokens ?? 0, lang)} tokens`,
                                )
                              : pickLang(
                                  lang,
                                  `طرح ${formatPlanName(p.plan ?? "free", lang)}`,
                                  `باقة ${formatPlanName(p.plan ?? "free", lang)}`,
                                  `${formatPlanName(p.plan ?? "free", lang)} Plan`,
                                )}{" "}
                        ({paymentProviderLabel(p.provider, lang)})
                      </div>
                      <div className="text-[11px] text-muted">
                        {p.currency === "IRT"
                          ? formatDisplayMoney(p.amount, displayCurrency, usdToTomanRate, lang)
                          : formatLocalizedUsd(p.amount / 100, lang)}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        p.status === "paid" || p.status === "approved"
                          ? "badge-success"
                          : p.status === "failed" || p.status === "rejected"
                            ? "badge-danger"
                            : "badge-warning"
                      }`}
                    >
                      {paymentStatusLabel(p.status, lang)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(lang, "تیکت‌های پشتیبانی من", "تذاكر الدعم الخاصة بي", "My Support Tickets")}
            </h2>
            {tickets.length === 0 ? (
              <p className="mt-4 rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
                {pickLang(
                  lang,
                  "هنوز تیکت پشتیبانی ثبت نکرده‌اید. از دکمه «پشتیبانی هوشمند» پایین صفحه می‌توانید پیام بفرستید.",
                  "لم تُرسل أي تذكرة دعم بعد. يمكنك مراسلتنا عبر زر «الدعم الذكي» أسفل الصفحة.",
                  "You haven't submitted any support tickets yet. Use the Smart Support button at the bottom of the page to reach us.",
                )}
              </p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {tickets.map((t) => (
                  <div key={t.id} className="rounded-xl border border-line bg-surface-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge">{t.stage}</span>
                      <span className={`badge ${t.status === "answered" ? "badge-success" : "badge-info"}`}>
                        {t.status === "answered"
                          ? pickLang(lang, "پاسخ‌داده‌شده", "تم الرد", "Answered")
                          : pickLang(lang, "در حال بررسی", "قيد المراجعة", "In Review")}
                      </span>
                    </div>
                    <p className="mt-2 leading-6 text-fg">{t.message}</p>
                    {t.reply && (
                      <div className="mt-2 rounded-lg border border-success-line bg-success-soft/60 p-2.5 text-success-fg">
                        <strong>{pickLang(lang, "پاسخ پشتیبان:", "رد الدعم الفني:", "Support reply:")}</strong> {t.reply}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
