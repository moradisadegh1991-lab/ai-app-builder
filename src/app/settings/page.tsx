
import Link from "next/link";
import { cookies } from "next/headers";
import { Header } from "@/components/Header";
import { Icon } from "@/components/ui/Icon";
import { CurrencyToggle } from "@/components/billing/CurrencyToggle";
import { SpendCapCard } from "@/components/billing/SpendCapCard";
import { SettingsForm } from "@/components/SettingsForm";
import { UsageMeter } from "@/components/UsageMeter";
import { GuideToggle } from "@/components/guides/Guide";
import { ServiceHealthPanel } from "@/components/ServiceHealthPanel";
import { providerAvailability } from "@/lib/ai";
import { BILLING_CURRENCY_COOKIE, resolveDisplayCurrency } from "@/lib/billing/currency";
import { userMonthlySpendStatus } from "@/lib/billing/spend-cap";
import { env } from "@/lib/env";
import { usageSummary } from "@/lib/billing/subscription";
import { listIntegrations } from "@/lib/integrations/store";
import { requirePageUser } from "@/lib/session";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { getServerLanguage } from "@/lib/i18n-server";
import {
  formatLocalizedNumber,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";

export const dynamic = "force-dynamic";

function getGithubMessages(
  lang: AppLanguage,
): Record<string, { text: string; ok: boolean }> {
  return {
    connected: {
      text: pickLang(
        lang,
        "GitHub با موفقیت متصل شد.",
        "تم ربط GitHub بنجاح.",
        "GitHub connected successfully.",
      ),
      ok: true,
    },
    already_linked: {
      text: pickLang(
        lang,
        "این حساب GitHub قبلاً به کاربر دیگری وصل شده است.",
        "حساب GitHub هذا مرتبط بالفعل بمستخدم آخر.",
        "This GitHub account is already linked to another user.",
      ),
      ok: false,
    },
    state_error: {
      text: pickLang(
        lang,
        "نشست اتصال منقضی شد؛ دوباره تلاش کنید.",
        "انتهت صلاحية جلسة الربط؛ يُرجى المحاولة مجدداً.",
        "The connection session expired. Please try again.",
      ),
      ok: false,
    },
    denied: {
      text: pickLang(
        lang,
        "GitHub اتصال را نپذیرفت یا لغو شد.",
        "رفض GitHub الربط أو تم إلغاؤه.",
        "GitHub denied or cancelled the connection.",
      ),
      ok: false,
    },
    failed: {
      text: pickLang(
        lang,
        "اتصال GitHub ناموفق بود؛ دوباره تلاش کنید.",
        "فشل ربط GitHub؛ يُرجى المحاولة مجدداً.",
        "GitHub connection failed. Please try again.",
      ),
      ok: false,
    },
  };
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-5">
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
        {eyebrow}
      </p>

      <h2 className="mt-2 text-xl font-extrabold tracking-tight text-fg">
        {title}
      </h2>

      {description && (
        <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">
          {description}
        </p>
      )}
    </div>
  );
}

function SettingsNav({ lang }: { lang: AppLanguage }) {
  const items = [
    {
      href: "#github",
      label: pickLang(lang, "اتصال GitHub", "ربط GitHub", "GitHub Connection"),
    },
    {
      href: "#api-keys",
      label: pickLang(lang, "کلیدهای API", "مفاتيح API", "API Keys"),
    },
    {
      href: "#services",
      label: pickLang(lang, "وضعیت سرویس‌ها", "حالة الخدمات", "Service Health"),
    },
    {
      href: "#security",
      label: pickLang(lang, "امنیت حساب", "أمان الحساب", "Account Security"),
    },
    {
      href: "#usage",
      label: pickLang(lang, "مصرف و سهمیه", "الاستخدام والحصة", "Plan & Usage"),
    },
  ];

  return (
    <nav
      aria-label={pickLang(
        lang,
        "بخش‌های تنظیمات",
        "أقسام الإعدادات",
        "Settings sections",
      )}
      className="flex flex-wrap gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm"
    >
      {items.map((item) => (
        <a
          key={item.href}
          href={item.href}
          className="rounded-xl px-3 py-2 text-xs font-semibold text-fg-2 transition hover:bg-surface-3 hover:text-primary-soft-fg"
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ github?: string; detail?: string }>;
}) {
  const [user, lang, resolvedSearchParams] = await Promise.all([
    requirePageUser(),
    getServerLanguage(),
    searchParams,
  ]);
  const { github, detail } = resolvedSearchParams;

  const [integrations, providers, usage, cookieStore, spendCapStatus] = await Promise.all([
    listIntegrations(user.id),
    providerAvailability(user.id),
    usageSummary(user.id),
    cookies(),
    userMonthlySpendStatus(user.id),
  ]);
  const displayCurrency = resolveDisplayCurrency(cookieStore.get(BILLING_CURRENCY_COOKIE)?.value, lang);
  const usdToTomanRate = env.usdToToman();

  const githubConnected = integrations.some(
    (integration) => integration.provider === "github",
  );

  const githubMessages = getGithubMessages(lang);
  const message = github ? githubMessages[github] : undefined;

  const infrastructureIntegrations = integrations.filter(
    (integration) =>
      integration.provider === "vercel" ||
      integration.provider === "neon",
  );

  const aiIntegrations = integrations.filter(
    (integration) =>
      integration.provider === "openai" ||
      integration.provider === "anthropic" ||
      integration.provider === "gemini",
  );

  return (
    <div>
      <Header user={user} />

      <main className="page-container flex !max-w-6xl flex-col gap-10 py-8">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/developer" className="btn-secondary btn-sm">
            <Icon name="terminal" size={14} />
            {pickLang(lang, "پنل توسعه‌دهنده", "لوحة المطوّر", "Developer Console")}
          </Link>
          {isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email) && (
            <Link href="/admin" className="btn-primary btn-sm">
              <Icon name="shield" size={14} />
              {pickLang(lang, "پنل مدیریت پلتفرم", "لوحة إدارة المنصة", "Platform Admin")}
            </Link>
          )}
        </div>
        {/* Page heading */}
        <header className="mb-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-line bg-primary-soft px-3 py-1.5 text-[11px] font-bold text-primary-soft-fg">
                <span className="size-1.5 rounded-full bg-primary" />
                {pickLang(
                  lang,
                  "مرکز کنترل حساب",
                  "مركز التحكم بالحساب",
                  "ACCOUNT CONTROL CENTER",
                )}
              </div>

              <h1 className="text-3xl font-black tracking-tight text-fg sm:text-4xl">
                {pickLang(lang, "تنظیمات حساب", "إعدادات الحساب", "Account Settings")}
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-7 text-muted">
                {pickLang(
                  lang,
                  "اتصال‌ها، کلیدهای دسترسی، وضعیت سرویس‌ها و تنظیمات امنیتی حساب Idea2App AI را از یک پنل مدیریت کنید.",
                  "أدِر الاتصالات ومفاتيح الوصول وحالة الخدمات وإعدادات أمان حساب Idea2App AI من لوحة واحدة.",
                  "Manage your Idea2App AI connections, API credentials, service health, and account security from one control center.",
                )}
              </p>
            </div>

            <Link
              href="/dashboard"
              className="btn-secondary self-start"
            >
              <span aria-hidden="true">←</span>
              {pickLang(
                lang,
                "بازگشت به داشبورد",
                "العودة إلى لوحة التحكم",
                "Back to Dashboard",
              )}
            </Link>
          </div>
        </header>

        {/* User Price Display Currency Preference (Toman / USDT) */}
        <section
          id="billing-currency"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary-line/70 bg-surface p-5 shadow-xs"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-extrabold text-fg">
              <Icon name="credit-card" size={16} className="text-primary" />
              {pickLang(lang, "واحد نمایش قیمت‌ها (تومان / تتر)", "عملة عرض الأسعار (تومان / تيثر)", "Price display currency (Toman / USDT)")}
            </div>
            <p className="mt-1 text-xs leading-6 text-muted">
              {pickLang(
                lang,
                "انتخاب کنید قیمت مدل‌های هوش مصنوعی، بسته‌ها و کیف پول به تومان نمایش داده شود یا به تتر (USDT).",
                "اختر ما إذا كنت تريد عرض أسعار النماذج والباقات والمحفظة بالتومان الإيراني أو بالتيثر (USDT).",
                "Choose whether AI model rates, packs, and wallet amounts display in Iranian Toman or Tether (USDT).",
              )}
            </p>
          </div>
          <CurrencyToggle initialCurrency={displayCurrency} />
        </section>

        {/* Monthly Spend Cap & 50/80/100% Budget Alerts */}
        <SpendCapCard
          initialStatus={spendCapStatus}
          currency={displayCurrency}
          usdToTomanRate={usdToTomanRate}
        />

        {/* Account summary */}
        <section className="mb-6 grid gap-4 md:grid-cols-[1.5fr_1fr_1fr]">
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-lg font-black text-primary-soft-fg">
                {(user.name ?? user.email).slice(0, 1).toUpperCase()}
              </div>

              <div className="min-w-0">
                <p className="text-xs font-semibold text-faint">
                  {pickLang(lang, "حساب کاربری", "حساب المستخدم", "Account")}
                </p>

                <p
                  dir="ltr"
                  className="mt-1 truncate text-sm font-bold text-fg"
                >
                  {user.email}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold text-success-fg">
                {pickLang(lang, "حساب فعال", "حساب نشط", "Active account")}
              </span>

              {user.githubLogin && (
                <span
                  dir="ltr"
                  className="rounded-full bg-surface-3 px-2.5 py-1 text-[10px] font-semibold text-fg-2"
                >
                  @{user.githubLogin}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <p className="text-xs font-semibold text-faint">
              {pickLang(lang, "اتصال GitHub", "ربط GitHub", "GitHub Connection")}
            </p>

            <div className="mt-3 flex items-center gap-2">
              <span
                className={`size-2 rounded-full ${
                  githubConnected ? "bg-success" : "bg-warning"
                }`}
              />

              <span className="text-lg font-extrabold text-fg">
                {githubConnected
                  ? pickLang(lang, "متصل", "متصل", "Connected")
                  : pickLang(lang, "نیازمند اتصال", "يتطلب الربط", "Not connected")}
              </span>
            </div>

            <p className="mt-2 text-xs text-muted">
              {githubConnected
                ? pickLang(
                    lang,
                    "امکان استفاده از مخازن و Build",
                    "إمكانية استخدام المستودعات والبناء",
                    "Ready for repositories and builds",
                  )
                : pickLang(
                    lang,
                    "برای ساخت و ذخیره کد متصل شوید",
                    "اربط حسابك لبناء وحفظ الكود",
                    "Connect to store code and run builds",
                  )}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <p className="text-xs font-semibold text-faint">
              {pickLang(
                lang,
                "اتصال‌های ذخیره‌شده",
                "الاتصالات المحفوظة",
                "Saved Connections",
              )}
            </p>

            <p className="mt-2 text-2xl font-black tabular-nums text-fg">
              {formatLocalizedNumber(integrations.length, lang)}
            </p>

            <p className="mt-2 text-xs text-muted">
              {pickLang(
                lang,
                "شامل GitHub و کلیدهای سرویس",
                "يشمل GitHub ومفاتيح الخدمات",
                "Includes GitHub and service keys",
              )}
            </p>
          </div>
        </section>

        {/* Section navigation */}
        <div className="mb-8">
          <SettingsNav lang={lang} />
        </div>

        {/* OAuth feedback */}
        {message && (
          <div
            role="status"
            className={`mb-8 rounded-2xl border p-4 ${
              message.ok
                ? "border-success-line bg-success-soft text-success-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
            }`}
          >
            <div className="flex items-start gap-3">
              <span className="text-lg" aria-hidden="true">
                {message.ok ? "✓" : "!"}
              </span>

              <div>
                <p className="text-sm font-bold">
                  {message.ok
                    ? pickLang(lang, "اتصال موفق", "تم الربط بنجاح", "Connection successful")
                    : pickLang(lang, "اتصال ناموفق", "فشل الربط", "Connection failed")}
                </p>

                <p className="mt-1 text-xs leading-6">
                  {message.text}

                  {!message.ok &&
                    detail &&
                    /^[a-z0-9_]{1,60}$/.test(detail) && (
                      <>
                        {" "}
                        (<span dir="ltr">{detail}</span>)
                      </>
                    )}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-10">
          {/* GitHub */}
          <section id="github" className="scroll-mt-24">
            <SectionHeading
              eyebrow={pickLang(lang, "کنترل نسخه", "التحكم بالإصدارات", "SOURCE CONTROL")}
              title={pickLang(lang, "اتصال GitHub", "ربط GitHub", "GitHub Connection")}
              description={pickLang(
                lang,
                "حساب GitHub برای ذخیره کد پروژه‌ها، ساخت Repository خصوصی و اجرای گردش کار Build استفاده می‌شود.",
                "يُستخدم حساب GitHub لحفظ كود المشاريع وإنشاء مستودعات خاصة وتشغيل مسارات البناء.",
                "Your GitHub account is used to store project code, create private repositories, and run build workflows.",
              )}
            />

            <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
              <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="flex items-center gap-4">
                  <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface-3 text-fg">
                    <Icon name="github" size={24} />
                  </div>

                  <div>
                    <h3 className="text-base font-extrabold text-fg">
                      {pickLang(lang, "حساب GitHub", "حساب GitHub", "GitHub Account")}
                    </h3>

                    <p className="mt-1 text-xs text-muted">
                      {githubConnected
                        ? pickLang(
                            lang,
                            "حساب GitHub به Idea2App متصل است.",
                            "حساب GitHub مرتبط بـ Idea2App.",
                            "Your GitHub account is connected to Idea2App.",
                          )
                        : pickLang(
                            lang,
                            "هنوز حساب GitHub متصل نشده است.",
                            "لم يتم ربط حساب GitHub بعد.",
                            "No GitHub account is connected yet.",
                          )}
                    </p>

                    {githubConnected && user.githubLogin && (
                      <p
                        dir="ltr"
                        className="mt-2 text-sm font-bold text-fg"
                      >
                        @{user.githubLogin}
                      </p>
                    )}
                  </div>
                </div>

                <span
                  className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ${
                    githubConnected
                      ? "bg-success-soft text-success-fg"
                      : "bg-warning-soft text-warning-fg"
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      githubConnected ? "bg-success" : "bg-warning"
                    }`}
                  />

                  {githubConnected
                    ? pickLang(lang, "متصل", "متصل", "Connected")
                    : pickLang(lang, "متصل نیست", "غير متصل", "Disconnected")}
                </span>
              </div>

              <div className="border-t border-line bg-surface-2 px-5 py-4 sm:px-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-2xl text-xs leading-6 text-muted">
                    {pickLang(
                      lang,
                      "برای اتصال یا تغییر حساب، فرایند رسمی OAuth اجرا می‌شود. مجوزهای دسترسی توسط GitHub مدیریت می‌شوند.",
                      "لربط الحساب أو تغييره، تُستخدم عملية OAuth الرسمية وتُدار صلاحيات الوصول عبر GitHub.",
                      "Connecting or switching accounts uses official GitHub OAuth. Access permissions are managed by GitHub.",
                    )}
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href="/api/auth/github"
                      className="btn-primary"
                    >
                      {githubConnected
                        ? pickLang(
                            lang,
                            "اتصال مجدد / تغییر حساب",
                            "إعادة الربط / تغيير الحساب",
                            "Reconnect / Switch Account",
                          )
                        : pickLang(
                            lang,
                            "اتصال حساب GitHub",
                            "ربط حساب GitHub",
                            "Connect GitHub Account",
                          )}
                    </a>

                    <GuideToggle
                      id="github"
                      label={pickLang(
                        lang,
                        "راهنمای اتصال GitHub",
                        "دليل ربط GitHub",
                        "GitHub Connection Guide",
                      )}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* API keys */}
          <section id="api-keys" className="scroll-mt-24">
            <SectionHeading
              eyebrow={pickLang(lang, "کلیدهای دسترسی", "بيانات اعتماد API", "API CREDENTIALS")}
              title={pickLang(
                lang,
                "کلیدهای API و زیرساخت",
                "مفاتيح API والبنية التحتية",
                "API & Infrastructure Keys",
              )}
              description={pickLang(
                lang,
                "کلیدهای اختصاصی سرویس‌های انتشار و هوش مصنوعی را مدیریت کنید. مقدار کلید ذخیره‌شده قابل مشاهده نیست و برای جایگزینی باید کلید جدید وارد شود.",
                "أدِر المفاتيح الخاصة لخدمات النشر والذكاء الاصطناعي. لا يمكن عرض قيمة المفتاح المحفوظ، ولاستبداله يجب إدخال مفتاح جديد.",
                "Manage personal API keys for deployment and AI providers. Stored keys cannot be viewed again—enter a new key to replace one.",
              )}
            />

            <div className="mb-4 rounded-2xl border border-info-line bg-info-soft p-4">
              <div className="flex items-start gap-3">
                <span className="text-lg" aria-hidden="true">
                  ⓘ
                </span>

                <div>
                  <p className="text-sm font-bold text-info-fg">
                    {pickLang(
                      lang,
                      "مدیریت اتصال‌های شخصی",
                      "إدارة الاتصالات الشخصية",
                      "Personal Key Priority",
                    )}
                  </p>

                  <p className="mt-1 text-xs leading-6 text-info-fg">
                    {pickLang(
                      lang,
                      "اگر کلید شخصی ثبت کنید، سیستم مطابق منطق فعلی از آن استفاده می‌کند. در صورت نبود کلید شخصی، کلید مرکزی پلتفرم در صورت پیکربندی در دسترس خواهد بود.",
                      "إذا قمت بحفظ مفتاح شخصي، سيستخدمه النظام تلقائياً. وفي حال عدم وجود مفتاح شخصي، سيُستخدم المفتاح المركزي للمنصة إن كان مهيّأً.",
                      "When you save a personal key, the platform uses it for your requests. Otherwise, the shared platform key is used when configured.",
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="mb-6">
              <h3 className="mb-3 text-sm font-extrabold text-fg">
                {pickLang(
                  lang,
                  "زیرساخت و انتشار",
                  "البنية التحتية والنشر",
                  "Infrastructure & Deployment",
                )}
              </h3>

              <SettingsForm
                initial={infrastructureIntegrations.map((integration) => ({
                  provider: integration.provider,
                  secretHint: integration.secretHint,
                  metadata: integration.metadata,
                }))}
                providers={providers}
                serviceGroup="infrastructure"
              />
            </div>

            <div>
              <h3 className="mb-3 text-sm font-extrabold text-fg">
                {pickLang(
                  lang,
                  "ارائه‌دهندگان هوش مصنوعی",
                  "مزوّدو الذكاء الاصطناعي",
                  "AI Providers",
                )}
              </h3>

              <SettingsForm
                initial={aiIntegrations.map((integration) => ({
                  provider: integration.provider,
                  secretHint: integration.secretHint,
                  metadata: integration.metadata,
                }))}
                providers={providers}
                serviceGroup="ai"
              />
            </div>
          </section>

          {/* Service status */}
          <section id="services" className="scroll-mt-24">
            <SectionHeading
              eyebrow={pickLang(lang, "سلامت سیستم", "صحة النظام", "SYSTEM HEALTH")}
              title={pickLang(lang, "وضعیت سرویس‌ها", "حالة الخدمات", "Service Status")}
              description={pickLang(
                lang,
                "وضعیت پیکربندی سرویس‌های اصلی و دسترسی پایگاه داده را مشاهده کنید.",
                "اطّلع على حالة تهيئة الخدمات الأساسية والاتصال بقاعدة البيانات.",
                "Inspect core service configuration and database connectivity status.",
              )}
            />

            <ServiceHealthPanel />
          </section>

          {/* Security */}
          <section id="security" className="scroll-mt-24">
            <SectionHeading
              eyebrow={pickLang(lang, "امنیت حساب", "أمان الحساب", "ACCOUNT SECURITY")}
              title={pickLang(lang, "امنیت حساب", "أمان الحساب", "Account Security")}
              description={pickLang(
                lang,
                "اطلاعات مربوط به نشست ورود و حفاظت از اطلاعات حساس حساب.",
                "معلومات حول جلسة تسجيل الدخول وحماية بيانات الحساب الحساسة.",
                "Details about your login session and how sensitive credentials are protected.",
              )}
            />

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-xl bg-success-soft text-success-fg">
                    <Icon name="key" />
                  </div>

                  <div>
                    <h3 className="text-sm font-extrabold text-fg">
                      {pickLang(lang, "حفاظت از کلیدها", "حماية المفاتيح", "Key Protection")}
                    </h3>

                    <p className="mt-1 text-xs text-success-fg">
                      {pickLang(
                        lang,
                        "رمزنگاری در سمت سرور",
                        "تشفير على جانب الخادم",
                        "Server-side encryption",
                      )}
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-xs leading-7 text-muted">
                  {pickLang(
                    lang,
                    "کلیدهای API با AES-256-GCM رمزنگاری می‌شوند. مقدار کامل کلید ذخیره‌شده به مرورگر بازگردانده نمی‌شود و فقط نشانه ماسک‌شده آن در رابط کاربری نمایش داده می‌شود.",
                    "يتم تشفير مفاتيح API باستخدام AES-256-GCM. لا تُعاد القيمة الكاملة للمفتاح إلى المتصفح، ويُعرض فقط تلميح مخفي في الواجهة.",
                    "API keys are encrypted at rest with AES-256-GCM. Full secret values are never returned to the browser—only a masked hint is displayed.",
                  )}
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
                    <Icon name="shield" />
                  </div>

                  <div>
                    <h3 className="text-sm font-extrabold text-fg">
                      {pickLang(lang, "نشست ورود", "جلسة الدخول", "Sign-In Session")}
                    </h3>

                    <p className="mt-1 text-xs text-muted">
                      {pickLang(
                        lang,
                        "کوکی امن و HttpOnly",
                        "ملف تعريف ارتباط آمن وHttpOnly",
                        "Secure HttpOnly cookie",
                      )}
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-xs leading-7 text-muted">
                  {pickLang(
                    lang,
                    "نشست حساب در کوکی HttpOnly نگهداری می‌شود. زمان اعتبار نشست فعلی طبق تنظیمات سیستم هفت روز است. در محیط Production، ویژگی Secure نیز فعال می‌شود.",
                    "تُحفظ جلسة الحساب داخل ملف تعريف ارتباط HttpOnly، وتبقى صالحة لمدة سبعة أيام وفق إعدادات النظام. وفي بيئة الإنتاج تُفعّل خاصية Secure تلقائياً.",
                    "Your session is stored in an HttpOnly cookie valid for 7 days by default. In production, the Secure flag is automatically enforced.",
                  )}
                </p>

                <form action="/api/auth/logout" method="post" className="mt-4">
                  <button
                    type="submit"
                    className="btn-danger btn-sm"
                  >
                    {pickLang(
                      lang,
                      "خروج از حساب کاربری",
                      "تسجيل الخروج",
                      "Sign out",
                    )}
                  </button>
                </form>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-line bg-surface-2 p-4">
              <p className="text-xs leading-7 text-muted">
                {pickLang(
                  lang,
                  "در نسخه فعلی، امکان تغییر رمز عبور، مشاهده نشست‌های فعال دیگر یا لغو دسترسی GitHub از داخل این صفحه پیاده‌سازی نشده است. این بخش صرفاً وضعیت و سازوکارهای موجود را نمایش می‌دهد.",
                  "في الإصدار الحالي، لا تتوفر ميزة تغيير كلمة المرور أو عرض الجلسات النشطة الأخرى أو إلغاء صلاحية GitHub من هذه الصفحة. يعرض هذا القسم الوضع والآليات المتوفرة حالياً فقط.",
                  "Changing passwords, viewing other active sessions, or revoking GitHub access from this page is not yet implemented. This section summarizes the current security mechanisms.",
                )}
              </p>
            </div>
          </section>

          {/* Usage */}
          <section id="usage" className="scroll-mt-24">
            <SectionHeading
              eyebrow={pickLang(lang, "طرح و مصرف", "الباقة والاستخدام", "PLAN & USAGE")}
              title={pickLang(lang, "مصرف و سهمیه", "الاستخدام والحصة", "Plan & Usage")}
              description={pickLang(
                lang,
                "میزان استفاده از سرویس‌های هوش مصنوعی و محدودیت‌های طرح فعال.",
                "حجم استخدامك لخدمات الذكاء الاصطناعي وحدود باقتك الحالية.",
                "Track your AI service usage and active plan limits.",
              )}
            />

            <UsageMeter usage={usage} />
          </section>

          {/* Guides */}
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="text-sm font-extrabold text-fg">
              {pickLang(
                lang,
                "راهنما و مستندات اتصال",
                "أدلة ومستندات الربط",
                "Setup Guides & Documentation",
              )}
            </h3>

            <p className="mt-2 text-xs leading-6 text-muted">
              {pickLang(
                lang,
                "برای دریافت توکن‌های زیرساخت و راه‌اندازی سرویس‌ها از راهنماهای مربوط استفاده کنید.",
                "استخدم الأدلة التالية للحصول على رموز البنية التحتية وتهيئة الخدمات.",
                "Use the step-by-step guides below to obtain infrastructure tokens and configure services.",
              )}
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              <GuideToggle
                id="vercel-neon"
                label={pickLang(
                  lang,
                  "آموزش دریافت توکن Vercel و کلید Neon",
                  "دليل الحصول على رمز Vercel ومفتاح Neon",
                  "How to get Vercel token & Neon key",
                )}
              />

              <GuideToggle
                id="github"
                label={pickLang(
                  lang,
                  "راهنمای اتصال GitHub",
                  "دليل ربط GitHub",
                  "GitHub Connection Guide",
                )}
              />
            </div>
          </section>
        </div>

        <footer className="mt-12 border-t border-line py-6 text-center text-[11px] text-faint">
          {pickLang(
            lang,
            "Idea2App AI · تنظیمات حساب",
            "Idea2App AI · إعدادات الحساب",
            "Idea2App AI · Account Settings",
          )}
        </footer>
      </main>
    </div>
  );
}
