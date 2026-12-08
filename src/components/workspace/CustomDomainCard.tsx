"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import {
  MAX_CUSTOM_DOMAINS_PER_PROJECT,
  normalizeCustomDomain,
  validateCustomDomain,
  type DnsRecordInstruction,
} from "@/lib/custom-domains-shared";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { api } from "../api";
import { Icon } from "../ui/Icon";

function localizedDnsPurpose(rec: DnsRecordInstruction, lang: AppLanguage): string {
  if (lang === "fa") return rec.purpose;
  if (rec.type === "TXT") {
    return pickLang(lang, rec.purpose, "التحقق من ملكية النطاق (إلزامي)", "Verify domain ownership (required)");
  }
  if (rec.type === "A") {
    return pickLang(
      lang,
      rec.purpose,
      "توجيه النطاق الجذري إلى خادم استضافة المنصة",
      "Point root domain to platform hosting server",
    );
  }
  if (rec.host === "@") {
    return pickLang(
      lang,
      rec.purpose,
      "توجيه النطاق (سجّله كـ CNAME Flattening / ALIAS في لوحة Cloudflare أو ArvanCloud)",
      "Route apex domain (add via CNAME Flattening / ALIAS in Cloudflare or ArvanCloud)",
    );
  }
  return pickLang(
    lang,
    rec.purpose,
    "توجيه النطاق الفرعي إلى الاستضافة المُدارة للمشروع",
    "Route subdomain to your project's managed hosting",
  );
}

function localizedDomainError(raw: string, fallback: string, lang: AppLanguage): string {
  if (lang === "fa") return fallback;
  const domain = normalizeCustomDomain(raw);
  if (!domain) {
    return pickLang(
      lang,
      fallback,
      "يرجى إدخال اسم النطاق (مثلاً myshop.ir أو www.mybrand.com).",
      "Please enter a domain name (e.g. myshop.com or www.mybrand.com).",
    );
  }
  return pickLang(
    lang,
    fallback,
    "اسم النطاق غير صالح. أدخل نطاقاً مخصصاً صالحاً مثل mybrand.com أو www.mybrand.com.",
    "Invalid custom domain. Enter a valid domain such as mybrand.com or www.mybrand.com.",
  );
}

/**
 * Custom Domain Attachment & DNS Verification Card (`.ir` / `.com`, P3-3):
 * Lets site owners attach their own domain, copy exact TXT + CNAME/A DNS records,
 * and verify live DNS ownership with 1 click.
 */
export function CustomDomainCard({
  project,
  disabled = false,
  onProjectUpdate,
}: {
  project: ProjectView;
  disabled?: boolean;
  onProjectUpdate: (nextProject: ProjectView) => void;
}) {
  const { lang } = useLanguage();
  const [domainInput, setDomainInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger" | "warning"; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (project.template === "expo") return null;

  const domains = project.customDomains ?? [];
  const isPublishedLive = project.managedPublish?.status === "live";
  const limitReached = domains.length >= MAX_CUSTOM_DOMAINS_PER_PROJECT;

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    });
  }

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    if (disabled || adding || limitReached) return;
    const normalized = normalizeCustomDomain(domainInput);
    const check = validateCustomDomain(normalized);
    if (!check.ok) {
      setFeedback({ tone: "danger", text: localizedDomainError(domainInput, check.error, lang) });
      return;
    }

    setAdding(true);
    setFeedback(null);
    try {
      const res = await api<{ project: ProjectView }>(`/api/projects/${project.id}/domains`, {
        method: "POST",
        body: JSON.stringify({ domain: check.domain }),
      });
      onProjectUpdate(res.project);
      setDomainInput("");
      setFeedback({
        tone: "success",
        text: pickLang(
          lang,
          `دامنهٔ ${check.domain} ثبت شد. رکوردهای DNS زیر را در پنل دامنه (آروان‌کلود، کلودفلر یا ثبت‌کننده) اضافه کرده و روی «بررسی و تأیید DNS» بزنید.`,
          `تم تسجيل النطاق ${check.domain}. أضف سجلات DNS أدناه في لوحة النطاق (Cloudflare أو ArvanCloud أو المسجّل) ثم انقر على «فحص وتأكيد DNS».`,
          `Domain ${check.domain} added. Create the DNS records below in your DNS panel (Cloudflare, ArvanCloud, or registrar), then click "Verify DNS".`,
        ),
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: (error as Error).message });
    } finally {
      setAdding(false);
    }
  }

  async function handleVerify(domainId: string) {
    if (disabled || verifyingId) return;
    setVerifyingId(domainId);
    setFeedback(null);
    try {
      const res = await api<{
        verification: { status: string; txtMatched: boolean; routingMatched: boolean; message: string };
        project: ProjectView;
      }>(`/api/projects/${project.id}/domains/${domainId}/verify`, { method: "POST" });
      onProjectUpdate(res.project);
      setFeedback({
        tone: res.verification.status === "verified" ? "success" : "warning",
        text: res.verification.message,
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: (error as Error).message });
    } finally {
      setVerifyingId(null);
    }
  }

  async function handleRemove(domainId: string, domainName: string) {
    if (disabled || removingId) return;
    setRemovingId(domainId);
    setFeedback(null);
    try {
      const res = await api<{ project: ProjectView }>(
        `/api/projects/${project.id}/domains/${domainId}`,
        { method: "DELETE" },
      );
      onProjectUpdate(res.project);
      setFeedback({
        tone: "success",
        text: pickLang(
          lang,
          `دامنهٔ ${domainName} از این پروژه جدا شد.`,
          `تم فصل النطاق ${domainName} عن هذا المشروع.`,
          `Domain ${domainName} was disconnected from this project.`,
        ),
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: (error as Error).message });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="link" size={18} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-extrabold text-fg">
                {pickLang(
                  lang,
                  "اتصال دامنهٔ اختصاصی (.ir / .com)",
                  "ربط نطاق مخصص (.ir / .com)",
                  "Connect Custom Domain (.com / .ir)",
                )}
              </h4>
              <span className="badge !py-0 !text-[10px]">
                {pickLang(
                  lang,
                  `${formatLocalizedNumber(domains.length, lang)} از ${formatLocalizedNumber(MAX_CUSTOM_DOMAINS_PER_PROJECT, lang)} دامنه`,
                  `${formatLocalizedNumber(domains.length, lang)} من ${formatLocalizedNumber(MAX_CUSTOM_DOMAINS_PER_PROJECT, lang)} نطاقات`,
                  `${formatLocalizedNumber(domains.length, lang)} of ${formatLocalizedNumber(MAX_CUSTOM_DOMAINS_PER_PROJECT, lang)} domains`,
                )}
              </span>
            </div>
            <p className="mt-1 text-xs leading-6 text-muted">
              {pickLang(
                lang,
                <>
                  دامنهٔ برند خودتان (مثلاً <span className="ltr font-mono">myshop.ir</span> یا{" "}
                  <span className="ltr font-mono">www.mybrand.com</span>) را مستقیم به نسخهٔ منتشرشدهٔ پروژه متصل کنید.
                </>,
                <>
                  اربط نطاق علامتك التجارية (مثل <span className="ltr font-mono">myshop.ir</span> أو{" "}
                  <span className="ltr font-mono">www.mybrand.com</span>) مباشرةً بالنسخة المنشورة من مشروعك.
                </>,
                <>
                  Connect your own brand domain (e.g. <span className="ltr font-mono">myshop.com</span> or{" "}
                  <span className="ltr font-mono">www.mybrand.com</span>) directly to your published project.
                </>,
              )}
            </p>
          </div>
        </div>
      </div>

      {!isPublishedLive && (
        <div className="alert alert-warning mt-3 text-xs">
          <Icon name="alert" className="mt-0.5 shrink-0" size={15} />
          <span>
            {pickLang(
              lang,
              "می‌توانید همین الان دامنه را ثبت و تأیید کنید، اما برای نمایش سایت روی دامنهٔ اختصاصی، «انتشار فوری» بالا را نیز فعال نمایید.",
              "يمكنك تسجيل النطاق والتحقق منه الآن، ولكن لعرض الموقع عليه فعّل «النشر الفوري» أعلاه أيضاً.",
              'You can add and verify your domain now, but enable "Instant Publish" above to serve your live site on it.',
            )}
          </span>
        </div>
      )}

      {/* Add domain form */}
      <form onSubmit={handleAdd} className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div
          className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-line bg-surface-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary-line/40"
          dir="ltr"
        >
          <span className="shrink-0 bg-surface-3 px-2.5 py-2.5 font-mono text-xs text-muted">
            https://
          </span>
          <input
            type="text"
            aria-label={pickLang(lang, "دامنهٔ اختصاصی", "النطاق المخصص", "Custom domain")}
            disabled={disabled || adding || limitReached}
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder={pickLang(
              lang,
              "mybrand.ir یا www.mybrand.com",
              "mybrand.com أو www.mybrand.com",
              "mybrand.com or www.mybrand.com",
            )}
            maxLength={120}
            className="min-w-0 flex-1 bg-transparent px-2.5 py-2 font-mono text-xs font-semibold text-fg outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={disabled || adding || limitReached || !domainInput.trim()}
          className="btn-primary shrink-0"
        >
          <Icon name="plus" size={15} />
          {adding
            ? pickLang(lang, "در حال ثبت…", "جارٍ التسجيل…", "Adding…")
            : pickLang(lang, "افزودن دامنه", "إضافة نطاق", "Add domain")}
        </button>
      </form>

      {feedback && (
        <div
          role="status"
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs leading-6 ${
            feedback.tone === "success"
              ? "border-success-line bg-success-soft text-success-fg"
              : feedback.tone === "warning"
                ? "border-warning-line bg-warning-soft text-warning-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Attached Domains List */}
      {domains.length > 0 && (
        <div className="mt-4 space-y-3">
          {domains.map((item) => {
            const isVerified = item.status === "verified";
            const isFailed = item.status === "failed";
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 ${
                  isVerified
                    ? "border-success-line bg-success-soft/30"
                    : isFailed
                      ? "border-warning-line bg-warning-soft/20"
                      : "border-line bg-surface-2"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ltr truncate font-mono text-sm font-bold text-fg hover:text-primary hover:underline"
                    >
                      {item.domain}
                    </a>
                    <span
                      className={
                        isVerified
                          ? "badge badge-success badge-dot !py-0 !text-[10px]"
                          : isFailed
                            ? "badge badge-warning !py-0 !text-[10px]"
                            : "badge !py-0 !text-[10px]"
                      }
                    >
                      {isVerified
                        ? pickLang(lang, "متصل و تأییدشده", "متصل ومؤكد", "Connected & Verified")
                        : isFailed
                          ? pickLang(lang, "نیاز به بررسی DNS", "يحتاج مراجعة DNS", "DNS Check Needed")
                          : pickLang(lang, "در انتظار تأیید DNS", "بانتظار التحقق من DNS", "Pending DNS Verification")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isVerified && (
                      <button
                        type="button"
                        disabled={disabled || verifyingId !== null}
                        onClick={() => void handleVerify(item.id)}
                        className="btn-primary btn-sm !min-h-8 text-xs"
                      >
                        <Icon name="refresh" size={13} />
                        {verifyingId === item.id
                          ? pickLang(lang, "در حال بررسی DNS…", "جارٍ فحص DNS…", "Verifying DNS…")
                          : pickLang(lang, "بررسی و تأیید DNS", "فحص وتأكيد DNS", "Verify DNS")}
                      </button>
                    )}
                    {isVerified && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary btn-sm !min-h-8 text-xs"
                      >
                        <Icon name="external" size={13} />
                        {pickLang(lang, "باز کردن سایت", "فتح الموقع", "Open site")}
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={disabled || removingId !== null}
                      onClick={() => void handleRemove(item.id, item.domain)}
                      className="btn-ghost btn-sm !min-h-8 text-xs text-danger-fg"
                      aria-label={pickLang(
                        lang,
                        `حذف دامنه ${item.domain}`,
                        `حذف النطاق ${item.domain}`,
                        `Remove domain ${item.domain}`,
                      )}
                    >
                      <Icon name="x" size={13} />
                      {removingId === item.id
                        ? pickLang(lang, "در حال حذف…", "جارٍ الحذف…", "Removing…")
                        : pickLang(lang, "حذف", "حذف", "Remove")}
                    </button>
                  </div>
                </div>

                {item.lastError && !isVerified && (
                  <p className="mt-2 text-[11px] leading-5 text-warning-fg">{item.lastError}</p>
                )}

                {/* DNS Records Table */}
                {!isVerified && item.dnsRecords.length > 0 && (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface">
                    <table className="w-full min-w-[480px] text-start text-[11px]">
                      <thead>
                        <tr className="border-b border-line bg-surface-2 text-muted">
                          <th className="px-2.5 py-2 font-bold">{pickLang(lang, "نوع", "النوع", "Type")}</th>
                          <th className="px-2.5 py-2 font-bold">
                            {pickLang(lang, "میزبان (Host / Name)", "المضيف (Host / Name)", "Host / Name")}
                          </th>
                          <th className="px-2.5 py-2 font-bold">
                            {pickLang(lang, "مقدار (Value / Target)", "القيمة (Value / Target)", "Value / Target")}
                          </th>
                          <th className="px-2.5 py-2 font-bold">{pickLang(lang, "کاربرد", "الغرض", "Purpose")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {item.dnsRecords.map((rec, idx) => {
                          const hostKey = `${item.id}-h-${idx}`;
                          const valKey = `${item.id}-v-${idx}`;
                          return (
                            <tr key={`${rec.type}-${rec.host}`}>
                              <td className="px-2.5 py-2 font-mono font-bold text-primary">
                                {rec.type}
                              </td>
                              <td className="px-2.5 py-2">
                                <button
                                  type="button"
                                  onClick={() => copyValue(hostKey, rec.host)}
                                  className="ltr inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-fg hover:bg-primary-soft"
                                  title={pickLang(lang, "کپی Host", "نسخ Host", "Copy Host")}
                                >
                                  <span>{rec.host}</span>
                                  <Icon name={copiedKey === hostKey ? "check" : "copy"} size={11} />
                                </button>
                              </td>
                              <td className="px-2.5 py-2">
                                <button
                                  type="button"
                                  onClick={() => copyValue(valKey, rec.value)}
                                  className="ltr inline-flex max-w-[240px] items-center gap-1 truncate rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-fg hover:bg-primary-soft"
                                  title={rec.value}
                                >
                                  <span className="truncate">{rec.value}</span>
                                  <Icon name={copiedKey === valKey ? "check" : "copy"} size={11} />
                                </button>
                              </td>
                              <td className="px-2.5 py-2 text-muted">{localizedDnsPurpose(rec, lang)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
