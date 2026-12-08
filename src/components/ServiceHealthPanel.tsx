
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import {
  formatLocalizedDateTime,
  formatLocalizedNumber,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";

type HealthChecks = Record<string, boolean>;

interface HealthResponse {
  ok: boolean;
  checks: HealthChecks;
}

type CheckKind = "required" | "optional" | "platform";
type GroupId = "infrastructure" | "security" | "integrations" | "ai";

interface CheckDefinition {
  key: string;
  label: string;
  description: string;
  group: GroupId;
  kind: CheckKind;
}

const GROUPS: readonly GroupId[] = [
  "infrastructure",
  "security",
  "integrations",
  "ai",
] as const;

function getGroupLabel(group: GroupId, lang: AppLanguage): string {
  switch (group) {
    case "infrastructure":
      return pickLang(lang, "زیرساخت", "البنية التحتية", "Infrastructure");
    case "security":
      return pickLang(
        lang,
        "امنیت و پیکربندی",
        "الأمان والتهيئة",
        "Security & Configuration",
      );
    case "integrations":
      return pickLang(lang, "اتصال‌ها", "الاتصالات", "Integrations");
    case "ai":
      return pickLang(lang, "هوش مصنوعی", "الذكاء الاصطناعي", "Artificial Intelligence");
  }
}

function getChecks(lang: AppLanguage): CheckDefinition[] {
  return [
    {
      key: "database",
      label: pickLang(lang, "پایگاه داده PostgreSQL", "قاعدة بيانات PostgreSQL", "PostgreSQL"),
      description: pickLang(
        lang,
        "برقراری ارتباط پایه با پایگاه داده",
        "الاتصال الأساسي بقاعدة البيانات",
        "Core connection to the database",
      ),
      group: "infrastructure",
      kind: "required",
    },
    {
      key: "schema",
      label: pickLang(
        lang,
        "ساختار دیتابیس (Schema)",
        "مخطط قاعدة البيانات (Schema)",
        "Database Schema",
      ),
      description: pickLang(
        lang,
        "وجود ساختار موردنیاز دیتابیس و Migration",
        "وجود الجداول المطلوبة والترحيلات (Migrations)",
        "Required database tables and migrations are present",
      ),
      group: "infrastructure",
      kind: "required",
    },
    {
      key: "appUrl",
      label: pickLang(
        lang,
        "نشانی اصلی برنامه (App URL)",
        "عنوان التطبيق الرئيسي (App URL)",
        "Application URL",
      ),
      description: pickLang(
        lang,
        "تنظیم آدرس اصلی برنامه",
        "تهيئة العنوان الأساسي للتطبيق",
        "Base application URL is configured",
      ),
      group: "security",
      kind: "required",
    },
    {
      key: "encryptionKey",
      label: pickLang(
        lang,
        "کلید رمزنگاری (Encryption Key)",
        "مفتاح التشفير (Encryption Key)",
        "Encryption Key",
      ),
      description: pickLang(
        lang,
        "اعتبار کلید رمزنگاری اطلاعات حساس",
        "صلاحية مفتاح تشفير البيانات الحساسة",
        "Valid key for encrypting sensitive secrets",
      ),
      group: "security",
      kind: "required",
    },
    {
      key: "sessionSecret",
      label: pickLang(
        lang,
        "کلید امضای نشست (Session Secret)",
        "سر الجلسات (Session Secret)",
        "Session Secret",
      ),
      description: pickLang(
        lang,
        "اعتبار کلید امضای نشست کاربران",
        "صلاحية مفتاح توقيع جلسات المستخدمين",
        "Valid signing secret for user sessions",
      ),
      group: "security",
      kind: "required",
    },
    {
      key: "githubOAuth",
      label: pickLang(lang, "احراز هویت GitHub OAuth", "مصادقة GitHub OAuth", "GitHub OAuth"),
      description: pickLang(
        lang,
        "وجود Client ID و Client Secret",
        "توفر Client ID وClient Secret",
        "Client ID and Client Secret are configured",
      ),
      group: "integrations",
      kind: "required",
    },
    {
      key: "googleLogin",
      label: pickLang(lang, "ورود با Google", "تسجيل الدخول عبر Google", "Google Login"),
      description: pickLang(
        lang,
        "پیکربندی ورود با حساب Google",
        "تهيئة تسجيل الدخول بحساب Google",
        "Sign in with Google OAuth configuration",
      ),
      group: "integrations",
      kind: "optional",
    },
    {
      key: "openai",
      label: pickLang(lang, "کلید مرکزی OpenAI", "مفتاح OpenAI للمنصة", "OpenAI Platform Key"),
      description: pickLang(
        lang,
        "وجود کلید مرکزی OpenAI در سرور",
        "توفر مفتاح OpenAI المركزي على الخادم",
        "Shared OpenAI key configured on the server",
      ),
      group: "ai",
      kind: "platform",
    },
    {
      key: "anthropic",
      label: pickLang(
        lang,
        "کلید مرکزی Anthropic",
        "مفتاح Anthropic للمنصة",
        "Anthropic Platform Key",
      ),
      description: pickLang(
        lang,
        "وجود کلید مرکزی Anthropic در سرور",
        "توفر مفتاح Anthropic المركزي على الخادم",
        "Shared Anthropic key configured on the server",
      ),
      group: "ai",
      kind: "platform",
    },
    {
      key: "gemini",
      label: pickLang(lang, "کلید مرکزی Gemini", "مفتاح Gemini للمنصة", "Gemini Platform Key"),
      description: pickLang(
        lang,
        "وجود کلید مرکزی Gemini در سرور",
        "توفر مفتاح Gemini المركزي على الخادم",
        "Shared Gemini key configured on the server",
      ),
      group: "ai",
      kind: "platform",
    },
    {
      key: "aiGateway",
      label: pickLang(
        lang,
        "درگاه هوش مصنوعی (AI Gateway)",
        "بوابة الذكاء الاصطناعي (AI Gateway)",
        "AI Gateway",
      ),
      description: pickLang(
        lang,
        "پیکربندی آدرس و کلید Gateway مرکزی",
        "تهيئة عنوان ومفتاح البوابة المركزية",
        "Central AI Gateway URL and key configuration",
      ),
      group: "ai",
      kind: "optional",
    },
  ];
}

function StatusBadge({
  status,
  lang,
}: {
  status: "success" | "danger" | "neutral" | "loading";
  lang: AppLanguage;
}) {
  const config = {
    success: {
      label: pickLang(lang, "فعال", "نشط", "Active"),
      className:
        "bg-success-soft text-success-fg",
      dot: "bg-success",
    },
    danger: {
      label: pickLang(lang, "نیازمند تنظیم", "يتطلب الإعداد", "Needs setup"),
      className:
        "bg-danger-soft text-danger-fg",
      dot: "bg-danger",
    },
    neutral: {
      label: pickLang(lang, "اختیاری", "اختياري", "Optional"),
      className:
        "bg-surface-3 text-fg-2",
      dot: "bg-line-strong",
    },
    loading: {
      label: pickLang(lang, "در حال بررسی", "جارٍ الفحص", "Checking"),
      className:
        "bg-info-soft text-info-fg",
      dot: "bg-info",
    },
  }[status];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold ${config.className}`}
    >
      <span className={`size-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}

function getCheckStatus(
  item: CheckDefinition,
  data: HealthResponse | null,
  loading: boolean,
) {
  if (!data) {
    return loading ? "loading" : "neutral";
  }

  const known = Object.prototype.hasOwnProperty.call(
    data.checks,
    item.key,
  );

  if (!known || typeof data.checks[item.key] !== "boolean") {
    return "neutral";
  }

  if (data.checks[item.key]) {
    return "success";
  }

  if (item.kind === "optional" || item.kind === "platform") {
    return "neutral";
  }

  return "danger";
}

function CheckCard({
  item,
  data,
  loading,
  lang,
}: {
  item: CheckDefinition;
  data: HealthResponse | null;
  loading: boolean;
  lang: AppLanguage;
}) {
  const status = getCheckStatus(item, data, loading);

  const extraDescription =
    data &&
    data.checks[item.key] === false &&
    item.kind === "platform"
      ? pickLang(
          lang,
          "در صورت ثبت کلید شخصی کاربر، امکان استفاده از ارائه‌دهنده همچنان وجود دارد.",
          "لا يزال بالإمكان استخدام هذا المزوّد عند حفظ مفتاح شخصي في إعدادات الحساب.",
          "Users can still use this provider by saving a personal API key.",
        )
      : data &&
          data.checks[item.key] === false &&
          item.kind === "optional"
        ? pickLang(
            lang,
            "فعال‌سازی این قابلیت الزامی نیست.",
            "تفعيل هذه الميزة ليس إلزامياً.",
            "Enabling this feature is optional.",
          )
        : null;

  return (
    <div className="rounded-xl border border-line bg-surface-2 p-4 transition hover:border-line">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-fg">
            {item.label}
          </p>

          <p className="mt-1 text-[11px] leading-5 text-muted">
            {item.description}
          </p>
        </div>

        <StatusBadge status={status} lang={lang} />
      </div>

      {extraDescription && (
        <p className="mt-3 border-t border-line pt-2 text-[10px] leading-5 text-muted">
          {extraDescription}
        </p>
      )}

      {data &&
        item.kind === "required" &&
        data.checks[item.key] === false && (
          <p className="mt-3 border-t border-danger-line pt-2 text-[10px] leading-5 text-danger-fg">
            {pickLang(
              lang,
              "این مورد در وضعیت سلامت اصلی سیستم تأثیر دارد.",
              "يؤثر هذا العنصر على حالة الصحة الأساسية للنظام.",
              "This check affects core system health.",
            )}
          </p>
        )}
    </div>
  );
}

type FetchErrorState =
  | { kind: "invalid_response" }
  | { kind: "fetch_failed"; detail?: string }
  | null;

export function ServiceHealthPanel() {
  const { lang } = useLanguage();
  const checks = useMemo(() => getChecks(lang), [lang]);

  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<FetchErrorState>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorState(null);

    try {
      const response = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
      });

      const result: unknown = await response.json();

      if (
        !result ||
        typeof result !== "object" ||
        !("checks" in result) ||
        !result.checks ||
        typeof result.checks !== "object"
      ) {
        setErrorState({ kind: "invalid_response" });
        return;
      }

      const healthResult = result as HealthResponse;

      setData(healthResult);
      setLastChecked(new Date());

      // The health endpoint intentionally returns 503 when
      // required configuration is missing. Its checks are still useful.
    } catch (err) {
      setErrorState({
        kind: "fetch_failed",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const errorMessage = errorState
    ? errorState.kind === "invalid_response"
      ? pickLang(
          lang,
          "پاسخ سرویس سلامت معتبر نیست.",
          "استجابة خدمة فحص الصحة غير صالحة.",
          "Health service returned an invalid response.",
        )
      : errorState.detail ??
        pickLang(
          lang,
          "دریافت وضعیت سرویس‌ها ناموفق بود.",
          "تعذّر جلب حالة الخدمات.",
          "Failed to load service health status.",
        )
    : null;

  const summary = useMemo(() => {
    if (!data) {
      return {
        passed: 0,
        failed: 0,
        total: 0,
        optionalMissing: 0,
        platformMissing: 0,
      };
    }

    const requiredChecks = checks.filter(
      (item) => item.kind === "required",
    );

    const passed = requiredChecks.filter(
      (item) => data.checks[item.key] === true,
    ).length;

    const failed = requiredChecks.filter(
      (item) => data.checks[item.key] === false,
    ).length;

    const optionalMissing = checks.filter(
      (item) =>
        item.kind === "optional" &&
        data.checks[item.key] === false,
    ).length;

    const platformMissing = checks.filter(
      (item) =>
        item.kind === "platform" &&
        data.checks[item.key] === false,
    ).length;

    return {
      passed,
      failed,
      total: requiredChecks.length,
      optionalMissing,
      platformMissing,
    };
  }, [checks, data]);

  const healthPercentage =
    summary.total > 0
      ? (summary.passed / summary.total) * 100
      : 0;

  return (
    <div className="space-y-5">
      {/* Overview */}
      <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div
                className={`grid size-12 shrink-0 place-items-center rounded-2xl ${
                  !data
                    ? "bg-surface-3 text-muted"
                    : data.ok
                      ? "bg-success-soft text-success-fg"
                      : "bg-warning-soft text-warning-fg"
                }`}
              >
                <span className="text-xl" aria-hidden="true">
                  {!data ? "◷" : data.ok ? "✓" : "!"}
                </span>
              </div>

              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-faint">
                  {pickLang(lang, "سلامت سیستم", "صحة النظام", "SYSTEM HEALTH")}
                </p>

                <h3 className="mt-2 text-lg font-extrabold text-fg">
                  {pickLang(
                    lang,
                    "سلامت پیکربندی سیستم",
                    "صحة تهيئة النظام",
                    "System Configuration Health",
                  )}
                </h3>

                <p className="mt-2 text-xs leading-6 text-muted">
                  {data
                    ? data.ok
                      ? pickLang(
                          lang,
                          "تمام بررسی‌های ضروری سیستم موفق بوده‌اند.",
                          "نجحت جميع فحوصات النظام الأساسية.",
                          "All required system checks are passing.",
                        )
                      : pickLang(
                          lang,
                          "برخی از تنظیمات ضروری سیستم نیازمند بررسی هستند.",
                          "تحتاج بعض إعدادات النظام الأساسية إلى مراجعة.",
                          "Some required system settings need attention.",
                        )
                    : pickLang(
                        lang,
                        "در انتظار دریافت اطلاعات وضعیت سیستم...",
                        "بانتظار جلب معلومات حالة النظام...",
                        "Waiting for system health information...",
                      )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="btn-secondary shrink-0"
            >
              <span
                className={loading ? "animate-spin" : ""}
                aria-hidden="true"
              >
                ↻
              </span>

              {loading
                ? pickLang(lang, "در حال بررسی...", "جارٍ الفحص...", "Checking...")
                : pickLang(lang, "بررسی مجدد", "إعادة الفحص", "Re-check")}
            </button>
          </div>

          {/* Progress */}
          {data && (
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-fg-2">
                  {pickLang(lang, "بررسی‌های ضروری", "الفحوصات الأساسية", "Required checks")}
                </span>

                <span className="text-xs font-bold tabular-nums text-fg-2">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(summary.passed, lang)} از ${formatLocalizedNumber(summary.total, lang)}`,
                    `${formatLocalizedNumber(summary.passed, lang)} من ${formatLocalizedNumber(summary.total, lang)}`,
                    `${formatLocalizedNumber(summary.passed, lang)} of ${formatLocalizedNumber(summary.total, lang)}`,
                  )}
                </span>
              </div>

              <div
                className="h-2 overflow-hidden rounded-full bg-surface-3"
                role="progressbar"
                aria-label={pickLang(
                  lang,
                  "درصد بررسی‌های ضروری موفق",
                  "نسبة الفحوصات الأساسية الناجحة",
                  "Percentage of passing required checks",
                )}
                aria-valuenow={Math.round(healthPercentage)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    summary.failed > 0
                      ? "bg-warning"
                      : "bg-success"
                  }`}
                  style={{ width: `${healthPercentage}%` }}
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[10px]">
                <span className="text-success-fg">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(summary.passed, lang)} مورد موفق`,
                    `${formatLocalizedNumber(summary.passed, lang)} ناجح`,
                    `${formatLocalizedNumber(summary.passed, lang)} passed`,
                  )}
                </span>

                <span className="text-danger-fg">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(summary.failed, lang)} مورد نیازمند تنظیم`,
                    `${formatLocalizedNumber(summary.failed, lang)} يتطلب الإعداد`,
                    `${formatLocalizedNumber(summary.failed, lang)} needs setup`,
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Last checked */}
          {lastChecked && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-[10px] text-faint">
                {pickLang(lang, "آخرین بررسی:", "آخر فحص:", "Last checked:")}{" "}
                <span className="font-semibold tabular-nums">
                  {formatLocalizedDateTime(lastChecked, lang)}
                </span>
              </p>
            </div>
          )}

          {/* Error */}
          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-danger-line bg-danger-soft p-3 text-xs leading-6 text-danger-fg"
            >
              <p className="font-bold">
                {pickLang(
                  lang,
                  "خطا در دریافت وضعیت سرویس‌ها",
                  "خطأ في جلب حالة الخدمات",
                  "Error loading service status",
                )}
              </p>
              <p className="mt-1">{errorMessage}</p>
            </div>
          )}
        </div>
      </section>

      {/* Groups */}
      {GROUPS.map((group) => {
        const items = checks.filter(
          (item) => item.group === group,
        );

        const groupPassed = data
          ? items.filter(
              (item) => data.checks[item.key] === true,
            ).length
          : 0;

        return (
          <section
            key={group}
            className="rounded-2xl border border-line bg-surface p-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-extrabold text-fg">
                {getGroupLabel(group, lang)}
              </h4>

              {data && (
                <span className="text-[10px] font-semibold text-faint">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(groupPassed, lang)} از ${formatLocalizedNumber(items.length, lang)} فعال`,
                    `${formatLocalizedNumber(groupPassed, lang)} من ${formatLocalizedNumber(items.length, lang)} نشط`,
                    `${formatLocalizedNumber(groupPassed, lang)} of ${formatLocalizedNumber(items.length, lang)} active`,
                  )}
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => (
                <CheckCard
                  key={item.key}
                  item={item}
                  data={data}
                  loading={loading}
                  lang={lang}
                />
              ))}
            </div>
          </section>
        );
      })}

      {/* AI configuration note */}
      {data && summary.platformMissing > 0 && (
        <div className="rounded-2xl border border-info-line bg-info-soft p-4">
          <p className="text-xs font-bold text-info-fg">
            {pickLang(
              lang,
              "درباره کلیدهای مرکزی هوش مصنوعی",
              "حول مفاتيح الذكاء الاصطناعي المركزية",
              "About Shared AI Platform Keys",
            )}
          </p>

          <p className="mt-2 text-xs leading-6 text-info-fg">
            {pickLang(
              lang,
              "نبود کلید مرکزی در متغیرهای محیطی سرور، به‌تنهایی به معنی غیرفعال بودن ارائه‌دهنده نیست. اگر کاربر کلید شخصی ثبت کرده باشد، سیستم می‌تواند مطابق منطق فعلی از کلید شخصی او استفاده کند.",
              "لا يعني غياب المفتاح المركزي في متغيرات بيئة الخادم أن المزوّد معطّل؛ إذ يمكن للنظام استخدام المفتاح الشخصي للمستخدم عند حفظه في الإعدادات.",
              "A missing shared platform key in server environment variables does not disable a provider. Users who save a personal API key can still use that provider normally.",
            )}
          </p>
        </div>
      )}

      {/* Technical note */}
      <div className="rounded-xl border border-line bg-surface-2 p-4">
        <p className="text-[11px] font-bold text-fg-2">
          {pickLang(
            lang,
            "محدوده بررسی سلامت",
            "نطاق فحص الصحة",
            "Health Check Scope",
          )}
        </p>

        <p className="mt-2 text-[11px] leading-7 text-muted">
          {pickLang(
            lang,
            "این پنل وضعیت پیکربندی و دسترسی پایه پایگاه داده را از API سلامت سیستم دریافت می‌کند. فعال بودن یک مورد به معنی آزمایش واقعی API خارجی، اعتبارسنجی توکن سرویس یا موفقیت عملیات انتشار و تولید کد نیست. برای چنین آزمایش‌هایی باید Endpointهای اختصاصی و امن جداگانه پیاده‌سازی شوند.",
            "تعرض هذه اللوحة حالة التهيئة والاتصال الأساسي بقاعدة البيانات من واجهة فحص صحة النظام. لا يعني ظهور عنصر بحالة نشطة إجراء اختبار فعلي لواجهة برمجية خارجية أو التحقق من صلاحية الرمز أو نجاح النشر وتوليد الكود؛ فمثل هذه الاختبارات تتطلب نقاط نهاية مخصّصة وآمنة.",
            "This panel reads configuration state and core database connectivity from the system health API. An active status does not validate live third-party tokens or test external deployment and code-generation endpoints.",
          )}
        </p>
      </div>
    </div>
  );
}
