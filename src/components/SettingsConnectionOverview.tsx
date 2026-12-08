"use client";

import Link from "next/link";
import type { ProviderInfo } from "@/components/api";
import { useLanguage } from "@/components/LanguageProvider";
import {
  formatLocalizedNumber,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";

type IntegrationView = {
  provider: string;
  secretHint: string;
  metadata: Record<string, string>;
};

type ServiceItem = {
  id: string;
  name: string;
  category: string;
  href: string;
  status: string;
  detail: string;
  tone: "success" | "info" | "warning" | "neutral";
};

function StatusPill({
  tone,
  children,
}: {
  tone: ServiceItem["tone"];
  children: React.ReactNode;
}) {
  const styles = {
    success:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    info: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300",
    warning:
      "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
    neutral:
      "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  };

  return (
    <span
      className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

function ServiceCard({
  item,
  lang,
}: {
  item: ServiceItem;
  lang: AppLanguage;
}) {
  const dotStyles = {
    success: "bg-emerald-500",
    info: "bg-sky-500",
    warning: "bg-amber-500",
    neutral: "bg-slate-400",
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`size-2 shrink-0 rounded-full ${dotStyles[item.tone]}`} />
            <h3 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
              {item.name}
            </h3>
          </div>

          <p className="mt-1 ps-4 text-[10px] font-medium uppercase tracking-wider text-slate-400">
            {item.category}
          </p>
        </div>

        <StatusPill tone={item.tone}>{item.status}</StatusPill>
      </div>

      <p className="mt-4 min-h-10 text-xs leading-6 text-slate-500 dark:text-slate-400">
        {item.detail}
      </p>

      <Link
        href={item.href}
        className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-brand-600 transition hover:text-brand-700 dark:text-brand-400"
      >
        {pickLang(lang, "مدیریت اتصال", "إدارة الاتصال", "Manage connection")}
        <span aria-hidden="true">{lang === "en" ? "→" : "←"}</span>
      </Link>
    </article>
  );
}

export function SettingsConnectionOverview({
  integrations,
  providers,
  githubConnected,
}: {
  integrations: IntegrationView[];
  providers: ProviderInfo[];
  githubConnected: boolean;
}) {
  const { lang } = useLanguage();

  const hasPersonalKey = (provider: string) =>
    integrations.some((item) => item.provider === provider);

  const aiServices: ServiceItem[] = providers.map((provider) => {
    const source = provider.source;
    const category = pickLang(
      lang,
      "ارائه‌دهنده هوش مصنوعی",
      "مزوّد ذكاء اصطناعي",
      "AI PROVIDER",
    );

    if (source === "user") {
      return {
        id: provider.id,
        name: provider.label,
        category,
        href: "#api-keys",
        status: pickLang(lang, "کلید شخصی", "مفتاح شخصي", "Personal key"),
        detail: pickLang(
          lang,
          `کلید اختصاصی ثبت شده · مدل ${provider.model}`,
          `مفتاح خاص محفوظ · النموذج ${provider.model}`,
          `Personal key saved · Model ${provider.model}`,
        ),
        tone: "success",
      };
    }

    if (source === "platform") {
      return {
        id: provider.id,
        name: provider.label,
        category,
        href: "#api-keys",
        status: pickLang(lang, "کلید مرکزی", "مفتاح المنصة", "Platform key"),
        detail: pickLang(
          lang,
          `استفاده از اعتبار پلتفرم · مدل ${provider.model}`,
          `يستخدم رصيد المنصة · النموذج ${provider.model}`,
          `Using platform credit · Model ${provider.model}`,
        ),
        tone: "info",
      };
    }

    return {
      id: provider.id,
      name: provider.label,
      category,
      href: "#api-keys",
      status: pickLang(lang, "نیازمند تنظیم", "يتطلب الإعداد", "Needs setup"),
      detail: pickLang(
        lang,
        "برای استفاده از این مدل، یک کلید API ثبت کنید.",
        "لاستخدام هذا النموذج، أضف مفتاح API.",
        "Add an API key to use this model.",
      ),
      tone: "warning",
    };
  });

  const infrastructureServices: ServiceItem[] = [
    {
      id: "vercel",
      name: "Vercel",
      category: pickLang(lang, "انتشار و استقرار", "النشر والاستضافة", "DEPLOYMENT"),
      href: "#api-keys",
      status: hasPersonalKey("vercel")
        ? pickLang(lang, "کلید شخصی ثبت شده", "مفتاح شخصي محفوظ", "Personal key saved")
        : pickLang(lang, "بررسی نشده", "غير مضاف", "Not configured"),
      detail: hasPersonalKey("vercel")
        ? pickLang(
            lang,
            "توکن اختصاصی Vercel در حساب ذخیره شده است.",
            "رمز Vercel الشخصي محفوظ في حسابك.",
            "Your personal Vercel token is saved in this account.",
          )
        : pickLang(
            lang,
            "توکن شخصی Vercel در تنظیمات حساب ثبت نشده است.",
            "لم يتم حفظ رمز Vercel الشخصي في إعدادات الحساب.",
            "No personal Vercel token is saved in account settings.",
          ),
      tone: hasPersonalKey("vercel") ? "success" : "neutral",
    },
    {
      id: "neon",
      name: "Neon",
      category: pickLang(lang, "پلتفرم دیتابیس", "منصة قاعدة البيانات", "DATABASE PLATFORM"),
      href: "#api-keys",
      status: hasPersonalKey("neon")
        ? pickLang(lang, "کلید شخصی ثبت شده", "مفتاح شخصي محفوظ", "Personal key saved")
        : pickLang(lang, "بررسی نشده", "غير مضاف", "Not configured"),
      detail: hasPersonalKey("neon")
        ? pickLang(
            lang,
            "کلید اختصاصی Neon در حساب ذخیره شده است.",
            "مفتاح Neon الشخصي محفوظ في حسابك.",
            "Your personal Neon API key is saved in this account.",
          )
        : pickLang(
            lang,
            "توکن شخصی Neon در تنظیمات حساب ثبت نشده است.",
            "لم يتم حفظ رمز Neon الشخصي في إعدادات الحساب.",
            "No personal Neon token is saved in account settings.",
          ),
      tone: hasPersonalKey("neon") ? "success" : "neutral",
    },
  ];

  const githubService: ServiceItem = {
    id: "github",
    name: "GitHub",
    category: pickLang(lang, "کنترل نسخه", "التحكم بالإصدارات", "SOURCE CONTROL"),
    href: "#github",
    status: githubConnected
      ? pickLang(lang, "متصل", "متصل", "Connected")
      : pickLang(lang, "متصل نیست", "غير متصل", "Disconnected"),
    detail: githubConnected
      ? pickLang(
          lang,
          "اتصال OAuth برای دسترسی به مخازن GitHub برقرار است.",
          "اتصال OAuth للوصول إلى مستودعات GitHub نشط.",
          "OAuth connection is active for accessing GitHub repositories.",
        )
      : pickLang(
          lang,
          "برای ذخیره و مدیریت کد پروژه‌ها، GitHub را متصل کنید.",
          "اربط GitHub لحفظ وإدارة كود مشاريعك.",
          "Connect GitHub to store and manage project code.",
        ),
    tone: githubConnected ? "success" : "warning",
  };

  const allServices = [
    githubService,
    ...infrastructureServices,
    ...aiServices,
  ];

  const connectedCount = allServices.filter(
    (item) => item.tone === "success" || item.tone === "info",
  ).length;

  return (
    <section className="mb-8">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-600">
            {pickLang(
              lang,
              "نمای کلی اتصال‌ها",
              "نظرة عامة على الاتصالات",
              "CONNECTION OVERVIEW",
            )}
          </p>

          <h2 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
            {pickLang(
              lang,
              "نمای کلی اتصال‌ها",
              "نظرة عامة على الاتصالات",
              "Connections Overview",
            )}
          </h2>

          <p className="mt-1 text-xs leading-6 text-slate-500 dark:text-slate-400">
            {pickLang(
              lang,
              "وضعیت اتصال حساب و منبع تأمین سرویس‌های پلتفرم",
              "حالة ربط الحساب ومصدر تزويد خدمات المنصة",
              "Account connection status and provider key sources",
            )}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
          <span className="font-black tabular-nums text-slate-900 dark:text-white">
            {formatLocalizedNumber(connectedCount, lang)}
          </span>
          <span className="mx-1 text-slate-400">
            {pickLang(lang, "از", "من", "of")}
          </span>
          <span className="font-semibold tabular-nums text-slate-600 dark:text-slate-300">
            {formatLocalizedNumber(allServices.length, lang)}
          </span>
          <span className="ms-1 text-slate-500">
            {pickLang(
              lang,
              "اتصال فعال یا آماده",
              "اتصالات نشطة أو جاهزة",
              "active or ready",
            )}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {allServices.map((item) => (
          <ServiceCard key={item.id} item={item} lang={lang} />
        ))}
      </div>

      <p className="mt-3 text-[10px] leading-6 text-slate-400">
        {pickLang(
          lang,
          "وضعیت «کلید ثبت شده» نشان‌دهنده ذخیره بودن اطلاعات اتصال است، نه تأیید اعتبار یا موفقیت درخواست واقعی به سرویس خارجی. وضعیت عملیاتی دیتابیس و پیکربندی سرور در بخش سلامت سیستم نمایش داده می‌شود.",
          "تعني حالة «مفتاح محفوظ» أن بيانات الاتصال مخزّنة فقط، ولا تعني التحقق الفعلي من صلاحيتها أو نجاح طلب خارجي. تظهر الحالة التشغيلية لقاعدة البيانات وتهيئة الخادم في قسم صحة النظام.",
          "A saved-key status indicates credentials are stored, not that a live external API call succeeded. Operational database and server configuration checks appear in the System Health section.",
        )}
      </p>
    </section>
  );
}