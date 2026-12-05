"use client";

import { useEffect, useState } from "react";
import {
  managedHostingDomain,
  normalizeSubdomain,
  validateSubdomain,
} from "@/lib/managed-hosting-domain";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";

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
}: {
  project: ProjectView;
  disabled?: boolean;
  onPublish: (subdomain?: string) => Promise<boolean>;
  onUnpublish: () => Promise<boolean>;
}) {
  const publish = project.managedPublish ?? null;
  const domain = publish?.domain ?? managedHostingDomain();
  const isLive = publish?.status === "live";
  const canPublish = project.template !== "expo" && Boolean(project.generation?.files?.length);

  const [subdomainInput, setSubdomainInput] = useState(
    publish?.subdomain ?? normalizeSubdomain(project.slug),
  );
  const [busyAction, setBusyAction] = useState<"publish" | "unpublish" | null>(null);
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
      setLocalError(check.error);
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
                انتشار فوری ۱-کلیکی روی ساب‌دامین رایگان ({`*.${domain}`})
              </h4>
              {isLive ? (
                <span className="badge badge-success badge-dot !py-0 !text-[10px]">آنلاین و آمادهٔ اشتراک</span>
              ) : (
                <span className="badge badge-brand !py-0 !text-[10px]">بدون نیاز به GitHub و سرور</span>
              )}
              {isLive && publish.isOutdated && (
                <span className="badge badge-warning !py-0 !text-[10px]">نسخهٔ جدیدتری آماده است</span>
              )}
            </div>
            <p className="mt-1 text-xs leading-6 text-fg-2">
              {isLive
                ? "لینک زندهٔ پروژهٔ شما فعال است و می‌توانید همین الان برای مشتریان یا تیم خود ارسال کنید."
                : "بدون درگیری با GitHub، Vercel یا تنظیمات سرور، همین الان یک لینک زنده و قابل اشتراک دریافت کنید."}
            </p>
          </div>
        </div>

        {isLive && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted">
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-fg-2">
              {publish.viewsCount.toLocaleString("fa-IR")} بازدید
            </span>
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-fg-2">
              {Math.max(1, Math.round(publish.bundledBytes / 1024)).toLocaleString("fa-IR")} KB
            </span>
          </div>
        )}
      </div>

      {/* Subdomain input + Publish CTA */}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-line bg-surface focus-within:border-primary focus-within:ring-2 focus-within:ring-primary-line/40" dir="ltr">
          <span className="shrink-0 bg-surface-2 px-2.5 py-2.5 font-mono text-xs text-muted">https://</span>
          <input
            type="text"
            aria-label="نام ساب‌دامین"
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
              ? "در حال انتشار فوری…"
              : isLive
                ? subdomainChanged
                  ? "تغییر ساب‌دامین و انتشار"
                  : publish.isOutdated
                    ? "به‌روزرسانی به آخرین نسخه"
                    : "انتشار مجدد"
                : "انتشار فوری ۱-کلیکی"}
          </button>

          {isLive && (
            <button
              type="button"
              disabled={disabled || busyAction !== null}
              onClick={() => void handleUnpublish()}
              className="btn-secondary btn-sm shrink-0"
            >
              <Icon name="x" size={13} />
              {busyAction === "unpublish" ? "در حال توقف…" : "توقف انتشار"}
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
            <span className="text-[11px] font-semibold text-muted">لینک زندهٔ قابل اشتراک:</span>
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
              {copied ? "کپی شد" : "کپی لینک"}
            </button>
            <a
              href={publish.previewPath}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary btn-sm !min-h-8 text-xs"
            >
              <Icon name="external" size={13} />
              مشاهدهٔ سایت زنده
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
