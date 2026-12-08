"use client";

import Link from "next/link";
import { useState } from "react";
import { UNLIMITED_TOKENS } from "@/lib/billing/plans";
import type { UsageSummary } from "@/lib/billing/subscription";
import type { PlanId } from "@/lib/db/schema";
import type {
  CryptoPaymentRequest,
  DynamicPlanConfig,
  PaymentGatewayConfig,
  SupportTicket,
  UserRole,
} from "@/lib/platform/shared";
import { TopUpAndCryptoPanel } from "@/components/billing/TopUpAndCryptoPanel";
import { UsageMeter } from "@/components/UsageMeter";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AgentModelPreferences } from "@/components/workspace/AgentModelPreferences";

type AccountTab = "profile" | "quota" | "models" | "history";

const TABS: { id: AccountTab; label: string; icon: IconName }[] = [
  { id: "profile", label: "پروفایل و حساب من", icon: "user" },
  { id: "quota", label: "اشتراک، سهمیه و خرید توکن", icon: "zap" },
  { id: "models", label: "مدل‌های ایجنت من", icon: "sparkles" },
  { id: "history", label: "پرداخت‌ها و پشتیبانی", icon: "credit-card" },
];

const ROLE_TEXT: Record<UserRole, string> = {
  developer: "توسعه‌دهنده اصلی (بدون محدودیت توکن)",
  admin: "مدیر سیستم (دسترسی حرفه‌ای)",
  customer: "کاربر پلتفرم",
};

export interface AccountPaymentRow {
  id: string;
  plan: string;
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
}) {
  const [tab, setTab] = useState<AccountTab>("profile");
  const [name, setName] = useState(user.name ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const isUnlimited = role === "developer" || usage.window.limit >= UNLIMITED_TOKENS;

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
      if (!res.ok) throw new Error(json.error ?? "ذخیره پروفایل ناموفق بود.");
      setNotice({ ok: true, text: "نام نمایشی حساب کاربری با موفقیت به‌روزرسانی شد." });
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
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0b1612]/95 via-[#0b1612]/80 to-[#0b1612]/60" />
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
                {ROLE_TEXT[role]}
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
              ساخت پروژه جدید
            </Link>
            <Link href="/settings" className="ai-glass-pill inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold">
              <Icon name="key" size={14} className="text-emerald-300" />
              کلیدهای API و GitHub
            </Link>
          </div>
        </div>
      </div>

      {/* Quick KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">طرح فعال</div>
          <div className="mt-1.5 text-xl font-black text-fg">{usage.plan.name}</div>
          <div className="mt-1 text-[11px] text-primary">
            {isUnlimited ? "∞ توکن نامحدود" : `${usage.week.limit.toLocaleString("fa-IR")} توکن هفتگی`}
          </div>
        </div>
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">پروژه‌های من</div>
          <div className="mt-1.5 text-xl font-black text-fg">{projects.length.toLocaleString("fa-IR")}</div>
          <div className="mt-1 text-[11px] text-muted">
            سقف: {usage.plan.maxProjects === null ? "نامحدود" : usage.plan.maxProjects.toLocaleString("fa-IR")}
          </div>
        </div>
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">سفارش‌های پرداخت</div>
          <div className="mt-1.5 text-xl font-black text-fg">
            {(payments.length + cryptoOrders.length).toLocaleString("fa-IR")}
          </div>
          <div className="mt-1 text-[11px] text-muted">بانکی و ارز دیجیتال</div>
        </div>
        <div className="interactive-card rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs text-muted">تیکت‌های پشتیبانی</div>
          <div className="mt-1.5 text-xl font-black text-fg">{tickets.length.toLocaleString("fa-IR")}</div>
          <div className="mt-1 text-[11px] text-muted">
            {tickets.filter((t) => t.status === "answered").length.toLocaleString("fa-IR")} پاسخ‌داده‌شده
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.map((t) => {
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
            <h2 className="text-base font-extrabold text-fg">اطلاعات هویتی حساب</h2>
            <p className="mt-1 text-xs text-muted">نام نمایشی خود در استودیو و داشبورد را ویرایش کنید.</p>

            <div className="mt-4 space-y-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
                نام نمایشی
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
                ایمیل حساب
                <input type="text" dir="ltr" disabled className="input opacity-75" value={user.email} />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className={`badge ${user.githubLogin ? "badge-success" : ""}`}>
                  GitHub: {user.githubLogin ? `@${user.githubLogin}` : "متصل نیست"}
                </span>
                <span className={`badge ${user.googleLinked ? "badge-success" : ""}`}>
                  Google: {user.googleLinked ? "متصل" : "متصل نیست"}
                </span>
                <span className="badge">
                  عضویت: {new Date(user.createdAt).toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" })}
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
                {saving ? "در حال ذخیره…" : "ذخیره تغییرات پروفایل"}
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-fg">پروژه‌های اخیر من</h2>
              <Link href="/dashboard" className="text-xs font-bold text-primary hover:underline">
                همه پروژه‌ها ←
              </Link>
            </div>
            {projects.length === 0 ? (
              <p className="mt-4 rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
                هنوز پروژه‌ای نساخته‌اید.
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
                      <span className="badge">{p.kind === "website" ? "وب‌سایت" : "اپ اندروید"}</span>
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
                <span>حساب توسعه‌دهنده نامحدود فعال است!</span>
              </div>
              <p className="mt-1.5 text-xs leading-6">
                شما هیچ محدودیتی در مصرف توکن ۵ ساعته، هفتگی، سقف هزینه یا تعداد پروژه‌ها ندارید و به تمامی مدل‌های پرچم‌دار دسترسی کامل دارید.
              </p>
            </div>
          ) : (
            <UsageMeter usage={usage} />
          )}

          <TopUpAndCryptoPanel
            payments={paymentGateways}
            extraTokenPricing={extraTokenPricing}
            plans={plans}
            signedIn
          />
        </div>
      )}

      {/* TAB 3: PERSONAL AGENT MODELS */}
      {tab === "models" && <AgentModelPreferences needsBackend />}

      {/* TAB 4: PAYMENTS & SUPPORT TICKETS */}
      {tab === "history" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">تاریخچه پرداخت‌ها و تراکنش‌های رمزارزی</h2>
            {payments.length === 0 && cryptoOrders.length === 0 ? (
              <p className="mt-4 rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
                تراکنشی ثبت نشده است.
              </p>
            ) : (
              <div className="mt-4 space-y-2 text-xs">
                {cryptoOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3">
                    <div>
                      <div className="font-bold text-fg">
                        {o.kind === "plan" ? `طرح ${o.plan}` : `+${(o.tokens ?? 0).toLocaleString("fa-IR")} توکن`} ({o.network})
                      </div>
                      <div className="font-mono text-[10px] text-muted" dir="ltr">
                        TX: {o.txHash.slice(0, 24)}…
                      </div>
                    </div>
                    <span className={`badge ${o.status === "approved" ? "badge-success" : o.status === "rejected" ? "badge-danger" : "badge-info"}`}>
                      {o.status === "approved" ? "تأییدشده" : o.status === "rejected" ? "ردشده" : "در انتظار"}
                    </span>
                  </div>
                ))}
                {payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3">
                    <div>
                      <div className="font-bold text-fg">طرح {p.plan} ({p.provider})</div>
                      <div className="text-[11px] text-muted">
                        {p.currency === "IRT" ? `${p.amount.toLocaleString("fa-IR")} تومان` : `$${(p.amount / 100).toFixed(2)}`}
                      </div>
                    </div>
                    <span className={`badge ${p.status === "paid" ? "badge-success" : "badge-warning"}`}>{p.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">تیکت‌های پشتیبانی من</h2>
            {tickets.length === 0 ? (
              <p className="mt-4 rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
                هنوز تیکت پشتیبانی ثبت نکرده‌اید. از دکمه «پشتیبانی هوشمند» پایین صفحه می‌توانید پیام بفرستید.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {tickets.map((t) => (
                  <div key={t.id} className="rounded-xl border border-line bg-surface-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge">{t.stage}</span>
                      <span className={`badge ${t.status === "answered" ? "badge-success" : "badge-info"}`}>
                        {t.status === "answered" ? "پاسخ‌داده‌شده" : "در حال بررسی"}
                      </span>
                    </div>
                    <p className="mt-2 leading-6 text-fg">{t.message}</p>
                    {t.reply && (
                      <div className="mt-2 rounded-lg border border-success-line bg-success-soft/60 p-2.5 text-success-fg">
                        <strong>پاسخ پشتیبان:</strong> {t.reply}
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
