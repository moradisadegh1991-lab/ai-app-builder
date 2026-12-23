"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import {
  RESERVED_SUBDOMAINS,
  managedHostingDomain,
  normalizeSubdomain,
  validateSubdomain,
} from "@/lib/managed-hosting-domain";
import { SHOWCASE_CATEGORIES, type ShowcaseCategory } from "@/lib/showcase-shared";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";

function showcaseCategoryLabel(id: ShowcaseCategory, lang: AppLanguage): string {
  switch (id) {
    case "commerce":
      return pickLang(lang, "فروشگاه و کافه", "متجر ومقهى", "Shop & Café");
    case "booking":
      return pickLang(lang, "نوبت‌دهی و خدمات", "حجز المواعيد والخدمات", "Booking & Services");
    case "business":
      return pickLang(lang, "شرکتی و CRM", "شركات و CRM", "Business & CRM");
    case "mobile":
      return pickLang(lang, "اپ اندروید (APK)", "تطبيق أندرويد (APK)", "Android App (APK)");
    case "game":
      return pickLang(lang, "بازی (Phaser 3)", "لعبة (Phaser 3)", "Game (Phaser 3)");
    case "content":
      return pickLang(lang, "آموزش و محتوا", "التعليم والمحتوى", "Education & Content");
  }
}

function localizedSubdomainError(raw: string, fallback: string, lang: AppLanguage): string {
  if (lang === "fa") return fallback;
  const sub = normalizeSubdomain(raw);
  if (sub.length < 3) {
    return pickLang(
      lang,
      fallback,
      "يجب أن يتكون اسم النطاق الفرعي من ٣ أحرف أو أرقام إنجليزية على الأقل.",
      "Subdomain must be at least 3 English letters or digits.",
    );
  }
  if (RESERVED_SUBDOMAINS.has(sub)) {
    return pickLang(
      lang,
      fallback,
      `الاسم «${sub}» محجوز؛ اختر اسماً آخر.`,
      `"${sub}" is reserved; please choose another subdomain.`,
    );
  }
  return pickLang(
    lang,
    fallback,
    "يُسمح فقط بالأحرف الإنجليزية الصغيرة والأرقام والشرطة (-) دون أن يبدأ أو ينتهي بشرطة.",
    "Use only lowercase letters, numbers, and hyphens (-) without leading or trailing hyphens.",
  );
}

/**
 * 1-Click Managed Instant Subdomain Publisher (`*.idea2app.ir`, P3-1):
 * Lets non-technical founders publish their generated app/website live in ~1 second
 * without needing GitHub, Vercel, or a VPS.
 */
export function InstantPublishCard({
  project,
  disabled = false,
  onPublish,
  onUnpublish,
  onToggleShowcase,
}: {
  project: ProjectView;
  disabled?: boolean;
  onPublish: (subdomain?: string) => Promise<boolean>;
  onUnpublish: () => Promise<boolean>;
  onToggleShowcase?: (input: { enabled: boolean; category?: ShowcaseCategory; tagline?: string }) => Promise<boolean>;
}) {
  const { lang } = useLanguage();
  const publish = project.managedPublish ?? null;
  const domain = publish?.domain ?? managedHostingDomain();
  const isLive = publish?.status === "live";
  const canPublish = project.template !== "expo" && Boolean(project.generation?.files?.length);

  const [subdomainInput, setSubdomainInput] = useState(
    publish?.subdomain ?? normalizeSubdomain(project.slug),
  );
  const [taglineInput, setTaglineInput] = useState(publish?.showcaseTagline ?? "");
  const [busyAction, setBusyAction] = useState<"publish" | "unpublish" | "showcase" | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (publish?.subdomain) {
      setSubdomainInput(publish.subdomain);
    }
  }, [publish?.subdomain]);

  if (!canPublish) return null;

  const trimmed = normalizeSubdomain(subdomainInput);
  const check = validateSubdomain(trimmed);
  const subdomainChanged = Boolean(publish && check.ok && check.subdomain !== publish.subdomain);

  async function handlePublish() {
    if (disabled || busyAction) return;
    if (!check.ok) {
      setLocalError(localizedSubdomainError(subdomainInput, check.error, lang));
      return;
    }
    setLocalError(null);
    setBusyAction("publish");
    try {
      await onPublish(check.subdomain);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUnpublish() {
    if (disabled || busyAction) return;
    setLocalError(null);
    setBusyAction("unpublish");
    try {
      await onUnpublish();
    } finally {
      setBusyAction(null);
    }
  }

  function copyPublicUrl() {
    if (!publish) return;
    const directUrl =
      typeof window !== "undefined" && window.location.origin
        ? `${window.location.origin}${publish.previewPath}`
        : publish.url;
    void navigator.clipboard?.writeText(directUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div
      className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${
        isLive
          ? "border-success-line bg-success-soft/45"
          : "border-primary-line/70 bg-primary-soft/30"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            className={`grid size-9 shrink-0 place-items-center rounded-xl ${
              isLive ? "bg-success text-white" : "bg-primary text-primary-fg"
            }`}
          >
            <Icon name="globe" size={18} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-extrabold text-fg">
                {pickLang(
                  lang,
                  `انتشار فوری روی زیردامنهٔ اختصاصی (*.${domain})`,
                  `نشر فوري على النطاق الفرعي المخصّص (*.${domain})`,
                  `Instant Publish on Managed Subdomain (*.${domain})`,
                )}
              </h4>
              {isLive ? (
                <span className="badge badge-success badge-dot !py-0 !text-[10px]">
                  {pickLang(lang, "آنلاین و آمادهٔ اشتراک", "متصل وجاهز للمشاركة", "Live & Shareable")}
                </span>
              ) : (
                <span className="badge badge-brand !py-0 !text-[10px]">
                  {pickLang(lang, "میزبانی مدیریت‌شده", "استضافة مُدارة", "Managed Hosting")}
                </span>
              )}
              {isLive && publish.isOutdated && (
                <span className="badge badge-warning !py-0 !text-[10px]">
                  {pickLang(lang, "نسخهٔ جدیدتری آماده است", "تتوفر نسخة أحدث", "Newer version ready")}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-6 text-fg-2">
              {isLive
                ? pickLang(
                    lang,
                    "لینک زندهٔ پروژهٔ شما فعال است و می‌توانید همین الان برای مشتریان یا تیم خود ارسال کنید.",
                    "الرابط المباشر لمشروعك نشط ويمكنك مشاركته الآن مع عملائك أو فريقك.",
                    "Your live project URL is active and ready to share with customers or teammates right now.",
                  )
                : pickLang(
                    lang,
                    "پس از فعال‌سازی دورهٔ میزبانی، زیردامنهٔ اختصاصی خود را انتخاب و با یک کلیک منتشر کنید.",
                    "بعد تفعيل باقة الاستضافة، اختر نطاقك الفرعي وانشر المشروع بنقرة واحدة.",
                    "Once your hosting plan is active, pick your subdomain and publish with one click.",
                  )}
            </p>
          </div>
        </div>

        {isLive && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted">
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-fg-2">
              {pickLang(
                lang,
                `${formatLocalizedNumber(publish.viewsCount, lang)} بازدید`,
                `${formatLocalizedNumber(publish.viewsCount, lang)} زيارة`,
                `${formatLocalizedNumber(publish.viewsCount, lang)} views`,
              )}
            </span>
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-fg-2">
              {formatLocalizedNumber(Math.max(1, Math.round(publish.bundledBytes / 1024)), lang)} KB
            </span>
          </div>
        )}
      </div>

      {/* Subdomain input + Publish CTA */}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div
          className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-line bg-surface focus-within:border-primary focus-within:ring-2 focus-within:ring-primary-line/40"
          dir="ltr"
        >
          <span className="shrink-0 bg-surface-2 px-2.5 py-2.5 font-mono text-xs text-muted">https://</span>
          <input
            type="text"
            aria-label={pickLang(lang, "نام ساب‌دامین", "اسم النطاق الفرعي", "Subdomain name")}
            disabled={disabled || busyAction !== null}
            value={subdomainInput}
            onChange={(e) => {
              setSubdomainInput(e.target.value);
              setLocalError(null);
            }}
            placeholder="my-brand"
            maxLength={40}
            className="min-w-0 flex-1 bg-transparent px-2 py-2 font-mono text-xs font-semibold text-fg outline-none"
          />
          <span className="shrink-0 border-s border-line bg-surface-2 px-2.5 py-2.5 font-mono text-xs text-muted">
            .{domain}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || busyAction !== null}
            onClick={() => void handlePublish()}
            className="btn-primary shrink-0"
          >
            <Icon name={isLive ? "refresh" : "rocket"} size={15} />
            {busyAction === "publish"
              ? pickLang(lang, "در حال انتشار فوری…", "جارٍ النشر الفوري…", "Publishing…")
              : isLive
                ? subdomainChanged
                  ? pickLang(lang, "تغییر ساب‌دامین و انتشار", "تغيير النطاق الفرعي والنشر", "Update subdomain & publish")
                  : publish.isOutdated
                    ? pickLang(lang, "به‌روزرسانی به آخرین نسخه", "التحديث إلى أحدث نسخة", "Update to latest version")
                    : pickLang(lang, "انتشار مجدد", "إعادة النشر", "Republish")
                : pickLang(lang, "انتشار فوری ۱-کلیکی", "نشر فوري بنقرة واحدة", "Publish in 1 Click")}
          </button>

          {isLive && (
            <button
              type="button"
              disabled={disabled || busyAction !== null}
              onClick={() => void handleUnpublish()}
              className="btn-secondary btn-sm shrink-0"
            >
              <Icon name="x" size={13} />
              {busyAction === "unpublish"
                ? pickLang(lang, "در حال توقف…", "جارٍ الإيقاف…", "Unpublishing…")
                : pickLang(lang, "توقف انتشار", "إيقاف النشر", "Unpublish")}
            </button>
          )}
        </div>
      </div>

      {localError && (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger-fg">
          {localError}
        </p>
      )}

      {/* Live Links Strip */}
      {isLive && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-semibold text-muted">
              {pickLang(lang, "لینک زندهٔ قابل اشتراک:", "الرابط المباشر للمشاركة:", "Shareable live link:")}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={publish.previewPath}
                target="_blank"
                rel="noopener noreferrer"
                className="ltr truncate font-mono font-bold text-primary hover:underline"
              >
                {publish.url}
              </a>
              <span className="ltr text-[10px] text-muted">({publish.previewPath})</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={copyPublicUrl}
              className="btn-secondary btn-sm !min-h-8 text-xs"
            >
              <Icon name={copied ? "check" : "copy"} size={13} />
              {copied
                ? pickLang(lang, "کپی شد", "تم النسخ", "Copied")
                : pickLang(lang, "کپی لینک", "نسخ الرابط", "Copy link")}
            </button>
            <a
              href={publish.previewPath}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary btn-sm !min-h-8 text-xs"
            >
              <Icon name="external" size={13} />
              {pickLang(lang, "مشاهدهٔ سایت زنده", "فتح الموقع المباشر", "Open live site")}
            </a>
          </div>
        </div>
      )}

      {/* Public Showcase Opt-In Toggle (PLG Loop) */}
      {isLive && onToggleShowcase && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-fg">
                <Icon name="sparkles" size={14} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-bold text-fg">
                  <span>
                    {pickLang(lang, "نمایش در گالری عمومی نمونه‌کارها", "العرض في معرض النماذج العام", "Feature in Public Showcase Gallery")}
                  </span>
                  {publish.showcaseEnabled && (
                    <span className="badge badge-success !py-0 !text-[10px]">
                      {pickLang(lang, "فعال در گالری", "منشور في المعرض", "Listed in Showcase")}
                    </span>
                  )}
                  {(publish.remixCount ?? 0) > 0 && (
                    <span className="badge badge-brand !py-0 !text-[10px]">
                      {pickLang(
                        lang,
                        `${formatLocalizedNumber(publish.remixCount ?? 0, lang)} ریمیکس`,
                        `${formatLocalizedNumber(publish.remixCount ?? 0, lang)} ريمكس`,
                        `${formatLocalizedNumber(publish.remixCount ?? 0, lang)} remixes`,
                      )}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted">
                  {pickLang(
                    lang,
                    <>
                      اجازه دهید سایر کاربران این پروژه را در{" "}
                      <Link href="/showcase" className="text-primary hover:underline">
                        گالری عمومی
                      </Link>{" "}
                      ببینند و نسخهٔ مشابه آن را ریمیکس کنند.
                    </>,
                    <>
                      اسمح للمستخدمين الآخرين بمشاهدة هذا المشروع في{" "}
                      <Link href="/showcase" className="text-primary hover:underline">
                        المعرض العام
                      </Link>{" "}
                      وعمل ريمكس مشابه له.
                    </>,
                    <>
                      Let others discover this project in the{" "}
                      <Link href="/showcase" className="text-primary hover:underline">
                        Public Showcase
                      </Link>{" "}
                      and remix their own version.
                    </>,
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {publish.showcaseEnabled && (
                <select
                  aria-label={pickLang(lang, "دسته‌بندی گالری", "فئة المعرض", "Showcase category")}
                  disabled={disabled || busyAction !== null}
                  value={publish.showcaseCategory ?? "business"}
                  onChange={async (e) => {
                    setBusyAction("showcase");
                    try {
                      await onToggleShowcase({
                        enabled: true,
                        category: e.target.value as ShowcaseCategory,
                      });
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="input !min-h-8 !py-1 text-xs"
                >
                  {SHOWCASE_CATEGORIES.filter((c) => c.id !== "all").map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {showcaseCategoryLabel(cat.id as ShowcaseCategory, lang)}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                disabled={disabled || busyAction !== null}
                onClick={async () => {
                  setBusyAction("showcase");
                  try {
                    await onToggleShowcase({
                      enabled: !publish.showcaseEnabled,
                      category: (publish.showcaseCategory as ShowcaseCategory) || (project.kind === "app" ? "mobile" : "business"),
                      tagline: taglineInput.trim() || undefined,
                    });
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className={`btn-sm !min-h-8 text-xs ${
                  publish.showcaseEnabled ? "btn-secondary" : "btn-primary"
                }`}
              >
                {busyAction === "showcase"
                  ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
                  : publish.showcaseEnabled
                    ? pickLang(lang, "حذف از گالری عمومی", "إزالة من المعرض العام", "Remove from Showcase")
                    : pickLang(lang, "افزودن به گالری عمومی", "إضافة إلى المعرض العام", "Add to Showcase")}
              </button>
            </div>
          </div>

          {publish.showcaseEnabled && (
            <form
              className="flex flex-wrap items-center gap-2 border-t border-line pt-2"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusyAction("showcase");
                try {
                  await onToggleShowcase({
                    enabled: true,
                    category: (publish.showcaseCategory as ShowcaseCategory) || (project.kind === "app" ? "mobile" : "business"),
                    tagline: taglineInput.trim(),
                  });
                } finally {
                  setBusyAction(null);
                }
              }}
            >
              <input
                type="text"
                maxLength={180}
                value={taglineInput}
                onChange={(e) => setTaglineInput(e.target.value)}
                placeholder={pickLang(
                  lang,
                  "توضیح کوتاه برای کارت گالری (اختیاری)…",
                  "وصف مختصر لبطاقة المعرض (اختياري)…",
                  "Short tagline for the showcase card (optional)…",
                )}
                aria-label={pickLang(lang, "توضیح کوتاه برای کارت گالری", "وصف مختصر لبطاقة المعرض", "Showcase card tagline")}
                disabled={disabled || busyAction !== null}
                className="input !min-h-8 flex-1 !py-1 text-xs"
              />
              <button
                type="submit"
                disabled={disabled || busyAction !== null}
                className="btn-secondary btn-sm !min-h-8 shrink-0 text-xs"
              >
                {pickLang(lang, "ذخیره توضیح", "حفظ الوصف", "Save tagline")}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
