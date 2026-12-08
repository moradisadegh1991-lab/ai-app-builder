"use client";

import { useState } from "react";
import { Button, Dialog } from "glisse";
import { api, type ProviderInfo } from "./api";
import { useLanguage } from "@/components/LanguageProvider";
import { pickLang, type AppLanguage } from "@/lib/i18n";

interface IntegrationSummary {
  provider: string;
  secretHint: string;
  metadata: Record<string, string>;
}

type MetaField = "teamId" | "orgId" | "model";
type ServiceGroup = "infrastructure" | "ai";

interface ServiceConfig {
  id: "vercel" | "neon" | "openai" | "anthropic" | "gemini";
  title: string;
  subtitle: string;
  description: string;
  secretLabel: string;
  helpUrl: string;
  meta?: {
    field: MetaField;
    label: string;
    placeholder: string;
  };
}

function getServices(lang: AppLanguage): ServiceConfig[] {
  return [
    {
      id: "vercel",
      title: "Vercel",
      subtitle: pickLang(lang, "پلتفرم انتشار", "منصة النشر", "Deployment Platform"),
      description: pickLang(
        lang,
        "برای استقرار نسخه وب اپلیکیشن و اجرای فرآیند انتشار پروژه‌ها.",
        "لنشر نسخة الويب من التطبيقات وتشغيل عملية نشر المشاريع.",
        "Deploy web applications and run automated project releases.",
      ),
      secretLabel: pickLang(
        lang,
        "توکن دسترسی Vercel",
        "رمز وصول Vercel",
        "Vercel Access Token",
      ),
      helpUrl: "https://vercel.com/account/settings/tokens",
      meta: {
        field: "teamId",
        label: pickLang(
          lang,
          "شناسه تیم — Team ID (اختیاری)",
          "معرّف الفريق — Team ID (اختياري)",
          "Team ID (optional)",
        ),
        placeholder: "team_xxx",
      },
    },
    {
      id: "neon",
      title: "Neon",
      subtitle: pickLang(
        lang,
        "دیتابیس PostgreSQL",
        "قاعدة بيانات PostgreSQL",
        "PostgreSQL Database",
      ),
      description: pickLang(
        lang,
        "برای ایجاد و مدیریت دیتابیس PostgreSQL اختصاصی پروژه‌ها.",
        "لإنشاء وإدارة قواعد بيانات PostgreSQL مخصّصة للمشاريع.",
        "Provision and manage dedicated PostgreSQL databases for projects.",
      ),
      secretLabel: pickLang(lang, "کلید API نئون (Neon)", "مفتاح Neon API", "Neon API Key"),
      helpUrl: "https://console.neon.tech/app/settings/api-keys",
      meta: {
        field: "orgId",
        label: pickLang(
          lang,
          "شناسه سازمان — Organization ID (اختیاری)",
          "معرّف المؤسسة — Organization ID (اختياري)",
          "Organization ID (optional)",
        ),
        placeholder: "org-xxx",
      },
    },
    {
      id: "openai",
      title: "OpenAI",
      subtitle: pickLang(lang, "ارائه‌دهنده هوش مصنوعی", "مزوّد ذكاء اصطناعي", "AI Provider"),
      description: pickLang(
        lang,
        "استفاده از کلید شخصی OpenAI برای تولید مشخصات و کد پروژه.",
        "استخدم مفتاح OpenAI الشخصي لتوليد مواصفات وكود المشروع.",
        "Use your personal OpenAI API key for specs and code generation.",
      ),
      secretLabel: pickLang(
        lang,
        "کلید API اوپن‌ای‌آی (OpenAI)",
        "مفتاح OpenAI API",
        "OpenAI API Key",
      ),
      helpUrl: "https://platform.openai.com/api-keys",
      meta: {
        field: "model",
        label: pickLang(
          lang,
          "مدل اختصاصی (اختیاری)",
          "نموذج مخصّص (اختياري)",
          "Custom model (optional)",
        ),
        placeholder: "gpt-5",
      },
    },
    {
      id: "anthropic",
      title: "Anthropic Claude",
      subtitle: pickLang(lang, "ارائه‌دهنده هوش مصنوعی", "مزوّد ذكاء اصطناعي", "AI Provider"),
      description: pickLang(
        lang,
        "اتصال مستقیم به مدل‌های Claude با کلید API شخصی.",
        "اتصال مباشر بنماذج Claude باستخدام مفتاح API شخصي.",
        "Connect directly to Claude models with your personal API key.",
      ),
      secretLabel: pickLang(
        lang,
        "کلید API آنتروپیک (Anthropic)",
        "مفتاح Anthropic API",
        "Anthropic API Key",
      ),
      helpUrl: "https://console.anthropic.com/settings/keys",
      meta: {
        field: "model",
        label: pickLang(
          lang,
          "مدل اختصاصی (اختیاری)",
          "نموذج مخصّص (اختياري)",
          "Custom model (optional)",
        ),
        placeholder: "claude-opus-5-5",
      },
    },
    {
      id: "gemini",
      title: "Google Gemini",
      subtitle: pickLang(lang, "ارائه‌دهنده هوش مصنوعی", "مزوّد ذكاء اصطناعي", "AI Provider"),
      description: pickLang(
        lang,
        "اتصال به مدل‌های Gemini با کلید اختصاصی Google AI Studio.",
        "اتصال بنماذج Gemini باستخدام مفتاح Google AI Studio الشخصي.",
        "Connect to Gemini models using your Google AI Studio API key.",
      ),
      secretLabel: pickLang(
        lang,
        "کلید API جمنای (Gemini)",
        "مفتاح Gemini API",
        "Gemini API Key",
      ),
      helpUrl: "https://aistudio.google.com/apikey",
      meta: {
        field: "model",
        label: pickLang(
          lang,
          "مدل اختصاصی (اختیاری)",
          "نموذج مخصّص (اختياري)",
          "Custom model (optional)",
        ),
        placeholder: "gemini-2.5-pro",
      },
    },
  ];
}

export function SettingsForm({
  initial,
  providers,
  serviceGroup,
}: {
  initial: IntegrationSummary[];
  providers: ProviderInfo[];
  serviceGroup: ServiceGroup;
}) {
  const { lang } = useLanguage();
  const [integrations, setIntegrations] = useState(initial);

  const services = getServices(lang).filter((service) =>
    serviceGroup === "infrastructure"
      ? service.id === "vercel" || service.id === "neon"
      : service.id === "openai" ||
        service.id === "anthropic" ||
        service.id === "gemini",
  );

  function updateIntegrations(next: IntegrationSummary[]) {
    setIntegrations((previous) => {
      const relevantIds = services.map((service) => service.id);

      return [
        ...previous.filter(
          (item) => !relevantIds.includes(item.provider as ServiceConfig["id"]),
        ),
        ...next.filter(
          (item) => relevantIds.includes(item.provider as ServiceConfig["id"]),
        ),
      ];
    });
  }

  return (
    <div className="grid gap-4">
      {services.map((service) => (
        <ServiceCard
          key={service.id}
          service={service}
          lang={lang}
          current={integrations.find(
            (item) => item.provider === service.id,
          )}
          platformAvailable={
            providers.find((provider) => provider.id === service.id)
              ?.source === "platform"
          }
          onChange={updateIntegrations}
        />
      ))}
    </div>
  );
}

function ServiceCard({
  service,
  lang,
  current,
  platformAvailable,
  onChange,
}: {
  service: ServiceConfig;
  lang: AppLanguage;
  current?: IntegrationSummary;
  platformAvailable: boolean;
  onChange: (integrations: IntegrationSummary[]) => void;
}) {
  const [secret, setSecret] = useState("");
  const [meta, setMeta] = useState(
    current?.metadata[service.meta?.field ?? ""] ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    ok: boolean;
  } | null>(null);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (secret.trim().length < 8) {
      setMessage({
        text: pickLang(
          lang,
          "کلید واردشده معتبر نیست.",
          "المفتاح المُدخل غير صالح.",
          "The entered API key is not valid.",
        ),
        ok: false,
      });
      return;
    }

    setBusy(true);
    setMessage(null);

    try {
      const data = await api<{
        integrations: IntegrationSummary[];
      }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          provider: service.id,
          secret,
          metadata: service.meta
            ? { [service.meta.field]: meta }
            : {},
        }),
      });

      onChange(data.integrations);
      setSecret("");

      setMessage({
        text: pickLang(
          lang,
          "اتصال با موفقیت ذخیره شد.",
          "تم حفظ الاتصال بنجاح.",
          "Connection saved successfully.",
        ),
        ok: true,
      });
    } catch (error) {
      setMessage({
        text:
          error instanceof Error
            ? error.message
            : pickLang(
                lang,
                "ذخیره اطلاعات ناموفق بود.",
                "فشل حفظ البيانات.",
                "Failed to save credentials.",
              ),
        ok: false,
      });
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    setConfirmRemoveOpen(false);
    setBusy(true);
    setMessage(null);

    try {
      const data = await api<{
        integrations: IntegrationSummary[];
      }>(`/api/settings?provider=${service.id}`, {
        method: "DELETE",
      });

      onChange(data.integrations);

      setSecret("");
      setMeta("");

      setMessage({
        text: pickLang(
          lang,
          "اتصال با موفقیت حذف شد.",
          "تم حذف الاتصال بنجاح.",
          "Connection removed successfully.",
        ),
        ok: true,
      });
    } catch (error) {
      setMessage({
        text:
          error instanceof Error
            ? error.message
            : pickLang(
                lang,
                "حذف اتصال ناموفق بود.",
                "فشل حذف الاتصال.",
                "Failed to remove connection.",
              ),
        ok: false,
      });
    } finally {
      setBusy(false);
    }
  }

  const status = current
    ? {
        label: pickLang(
          lang,
          "کلید شخصی ثبت شده",
          "مفتاح شخصي محفوظ",
          "Personal key saved",
        ),
        className:
          "bg-success-soft text-success-fg",
      }
    : platformAvailable
      ? {
          label: pickLang(
            lang,
            "کلید مرکزی فعال",
            "مفتاح المنصة نشط",
            "Platform key active",
          ),
          className:
            "bg-info-soft text-info-fg",
        }
      : {
          label: pickLang(lang, "بدون کلید", "بدون مفتاح", "No key"),
          className:
            "bg-surface-3 text-fg-2",
        };

  return (
    <form
      onSubmit={save}
      className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:border-line-strong"
    >
      <div className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-3 text-xs font-black text-fg-2">
              {service.id === "vercel"
                ? "V"
                : service.id === "neon"
                  ? "N"
                  : service.id === "openai"
                    ? "AI"
                    : service.id === "anthropic"
                      ? "CL"
                      : "G"}
            </div>

            <div className="min-w-0">
              <h4 className="text-sm font-extrabold text-fg">
                {service.title}
              </h4>

              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-faint">
                {service.subtitle}
              </p>

              <p className="mt-2 text-xs leading-6 text-muted">
                {service.description}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex w-fit shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${status.className}`}
          >
            {status.label}
          </span>
        </div>

        {current && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-success-soft px-3 py-2">
            <span className="text-[10px] font-semibold text-success-fg">
              {pickLang(lang, "کلید ذخیره‌شده:", "المفتاح المحفوظ:", "Saved key:")}
            </span>

            <code
              dir="ltr"
              className="text-xs font-bold text-success-fg"
            >
              {current.secretHint}
            </code>
          </div>
        )}

        {!current && platformAvailable && (
          <div className="mt-4 rounded-xl bg-info-soft px-3 py-2 text-[11px] leading-6 text-info-fg">
            {pickLang(
              lang,
              "در صورت نبود کلید شخصی، کلید مرکزی پلتفرم برای این ارائه‌دهنده قابل استفاده است.",
              "عند عدم وجود مفتاح شخصي، يمكن استخدام المفتاح المركزي للمنصة لهذا المزوّد.",
              "Without a personal key, the shared platform key is available for this provider.",
            )}
          </div>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${service.id}-secret`}
              className="mb-2 block text-xs font-bold text-fg-2"
            >
              {service.secretLabel}
            </label>

            <input
              id={`${service.id}-secret`}
              type="password"
              dir="ltr"
              autoComplete="new-password"
              className="input w-full"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder={
                current
                  ? pickLang(
                      lang,
                      "برای جایگزینی، کلید جدید را وارد کنید",
                      "أدخل مفتاحاً جديداً للاستبدال",
                      "Enter a new key to replace",
                    )
                  : pickLang(
                      lang,
                      "کلید API را وارد کنید",
                      "أدخل مفتاح API",
                      "Enter API key",
                    )
              }
              minLength={8}
              maxLength={500}
              required
            />
          </div>

          {service.meta && (
            <div>
              <label
                htmlFor={`${service.id}-meta`}
                className="mb-2 block text-xs font-bold text-fg-2"
              >
                {service.meta.label}
              </label>

              <input
                id={`${service.id}-meta`}
                dir="ltr"
                className="input w-full"
                value={meta}
                onChange={(event) => setMeta(event.target.value)}
                placeholder={service.meta.placeholder}
              />
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="filled"
            size="lg"
            loading={busy}
            disabled={busy || secret.trim().length < 8}
            className="min-h-11 text-xs font-bold"
          >
            {busy
              ? pickLang(lang, "در حال پردازش...", "جارٍ المعالجة...", "Saving...")
              : current
                ? pickLang(lang, "جایگزینی کلید", "استبدال المفتاح", "Replace Key")
                : pickLang(lang, "ذخیره کلید", "حفظ المفتاح", "Save Key")}
          </Button>

          {current && (
            <Button
              type="button"
              destructive
              size="lg"
              disabled={busy}
              onClick={() => setConfirmRemoveOpen(true)}
              className="min-h-11 text-xs font-bold"
            >
              {pickLang(lang, "حذف اتصال", "حذف الاتصال", "Remove Connection")}
            </Button>
          )}

          <a
            href={service.helpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-primary underline underline-offset-4 hover:text-primary-soft-fg"
          >
            {pickLang(
              lang,
              "دریافت کلید از سرویس",
              "الحصول على المفتاح من الخدمة",
              "Get API key",
            )}
          </a>
        </div>

        <Dialog
          open={confirmRemoveOpen}
          onOpenChange={setConfirmRemoveOpen}
          title={pickLang(
            lang,
            `حذف اتصال ${service.title}`,
            `حذف اتصال ${service.title}`,
            `Remove ${service.title} connection`,
          )}
          description={pickLang(
            lang,
            `آیا از حذف کلید شخصی ${service.title} مطمئن هستید؟ این عملیات قابل بازگشت نیست.`,
            `هل أنت متأكد من حذف مفتاح ${service.title} الشخصي؟ لا يمكن التراجع عن هذا الإجراء.`,
            `Are you sure you want to delete your personal ${service.title} key? This action cannot be undone.`,
          )}
          actions={
            <>
              <Button
                type="button"
                size="md"
                onClick={() => setConfirmRemoveOpen(false)}
              >
                {pickLang(lang, "انصراف", "إلغاء", "Cancel")}
              </Button>
              <Button
                type="button"
                destructive
                size="md"
                loading={busy}
                onClick={() => void confirmRemove()}
              >
                {pickLang(lang, "حذف اتصال", "حذف الاتصال", "Remove Connection")}
              </Button>
            </>
          }
        />

        {message && (
          <p
            role="status"
            className={`mt-4 rounded-xl px-3 py-2 text-xs leading-6 ${
              message.ok
                ? "bg-success-soft text-success-fg"
                : "bg-danger-soft text-danger-fg"
            }`}
          >
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}