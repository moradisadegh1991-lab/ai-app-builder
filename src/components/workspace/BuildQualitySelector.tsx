"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildAdvisorReport,
  type BuildAdvisorInput,
  type BuildAdvisorReport,
  type BuildProfileOption,
  type BuildQualityProfileId,
  type ComplexityLevel,
} from "@/lib/ai/build-advisor";
import { useLanguage } from "@/components/LanguageProvider";
import { pickLang } from "@/lib/i18n";
import { Icon, type IconName } from "../ui/Icon";

const COMPLEXITY_STYLE: Record<ComplexityLevel, { badge: string; bar: string }> = {
  simple: { badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", bar: "bg-emerald-500" },
  standard: { badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300", bar: "bg-sky-500" },
  complex: { badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300", bar: "bg-amber-500" },
  critical: { badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300", bar: "bg-rose-500" },
};

const PROFILE_ICON: Record<BuildQualityProfileId, IconName> = {
  economy: "zap",
  balanced: "sparkles",
  precise: "shield",
  flagship: "rocket",
};

function fmt(n: number): string {
  return n.toLocaleString("fa-IR");
}

function calibrationBadgeText(summary: BuildAdvisorReport["calibrationSummary"]): string {
  if (summary.source === "empirical") {
    return `کالیبره‌شده بر اساس ${fmt(summary.totalSamples)} اجرای واقعی`;
  }
  if (summary.source === "blended") {
    return `کالیبره‌شده با ${fmt(summary.totalSamples)} اجرای واقعی + مرجع`;
  }
  return "برآورد مرجع اولیه (تعرفهٔ رسمی)";
}

function savingsPercentVsFlagship(option: BuildProfileOption, flagship: BuildProfileOption | undefined): number | null {
  if (!flagship || option.id === "flagship") return null;
  const flagMid = (flagship.estimatedCostToman[0] + flagship.estimatedCostToman[1]) / 2;
  const optMid = (option.estimatedCostToman[0] + option.estimatedCostToman[1]) / 2;
  if (flagMid <= 0 || optMid >= flagMid) return null;
  const pct = Math.round(((flagMid - optMid) / flagMid) * 100);
  return pct >= 5 ? pct : null;
}

export function BuildQualitySelector({
  input,
  base,
  selected,
  onSelect,
  disabled,
}: {
  input: BuildAdvisorInput;
  /** Optional project API base (`/api/projects/:id`) to hydrate server-authoritative policy flags. */
  base?: string;
  selected: BuildQualityProfileId;
  onSelect: (profile: BuildQualityProfileId) => void;
  disabled?: boolean;
}) {
  const { lang } = useLanguage();
  const localReport = useMemo(() => buildAdvisorReport(input), [input]);
  const [serverReport, setServerReport] = useState<(BuildAdvisorReport & { routingEnabled?: boolean }) | null>(null);

  useEffect(() => {
    if (!base) return;
    const ctrl = new AbortController();
    fetch(`${base}/build-options?kind=${encodeURIComponent(input.kind)}`, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<BuildAdvisorReport & { routingEnabled?: boolean }>) : null))
      .then((data) => {
        if (data && Array.isArray(data.options) && data.options.length === 4) {
          setServerReport(data);
        }
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [base, input.kind, input.screens, input.needsBackend, input.attachments, input.textLength]);

  const report = serverReport ?? localReport;
  const { complexity, options } = report;
  const flagshipOption = options.find((o) => o.id === "flagship");
  const levelStyle = COMPLEXITY_STYLE[complexity.level];

  return (
    <div className="space-y-4 text-start" aria-label="انتخاب سطح کیفیت و بودجهٔ ساخت">
      {!serverReport?.routingEnabled && (
        <p className="text-xs text-muted">
          {pickLang(lang, "این کارت‌ها برای مقایسه‌اند. اجرا با تنظیمات فعلی مدل انجام می‌شود.",
            "هذه البطاقات للمقارنة. يستخدم البناء إعدادات النموذج الحالية.",
            "These profiles are for comparison. Builds use the current model settings.")}
        </p>
      )}
      {/* Complexity Meter Banner */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
              <Icon name="activity" size={16} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-fg">سطح پیچیدگی پروژه</h4>
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${levelStyle.badge}`}>
                  {complexity.levelLabel} ({fmt(complexity.score)} از ۱۰۰)
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    report.calibrationSummary.source === "empirical"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : report.calibrationSummary.source === "blended"
                        ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                        : "border-line bg-bg text-muted"
                  }`}
                >
                  {calibrationBadgeText(report.calibrationSummary)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted">{complexity.summary}</p>
            </div>
          </div>
        </div>

        {/* Visual Complexity Bar */}
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-line/60">
          <div
            className={`h-full rounded-full transition-all duration-300 ${levelStyle.bar}`}
            style={{ width: `${complexity.score}%` }}
          />
        </div>

        {complexity.reasons.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {complexity.reasons.map((reason) => (
              <span
                key={reason}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg px-2 py-0.5 text-[11px] text-fg-2"
              >
                <Icon name="check" size={11} className="text-primary" />
                {reason}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4 Selectable Quality/Budget Option Cards */}
      <div role="radiogroup" aria-label="پروفایل کیفیت و بودجه" className="grid gap-3 sm:grid-cols-2">
        {options.map((opt) => {
          const isSelected = selected === opt.id;
          const midAccuracy = Math.round((opt.accuracyRange[0] + opt.accuracyRange[1]) / 2);
          const savingsPct = savingsPercentVsFlagship(opt, flagshipOption);
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => onSelect(opt.id)}
              className={`group flex flex-col justify-between rounded-2xl border p-4 text-start transition-all ${
                isSelected
                  ? "border-primary bg-primary-soft/40 ring-2 ring-primary/25 shadow-xs"
                  : "border-line bg-surface hover:border-primary/50 hover:bg-surface/80"
              } disabled:opacity-60`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-xl transition-colors ${
                        isSelected
                          ? "bg-primary text-white"
                          : "bg-primary-soft/70 text-primary-soft-fg group-hover:bg-primary/15"
                      }`}
                    >
                      <Icon name={PROFILE_ICON[opt.id]} size={15} />
                    </span>
                    <div>
                      <div className="text-sm font-bold text-fg">{opt.title}</div>
                      <div className="text-[11px] text-muted">{opt.subtitle}</div>
                    </div>
                  </div>
                  {opt.badge && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        opt.recommended
                          ? "bg-primary text-white"
                          : "border border-line bg-bg text-fg-2"
                      }`}
                    >
                      {opt.badge}
                    </span>
                  )}
                </div>

                {/* Key Metrics: Toman Cost, Tokens, Accuracy Fit */}
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-line/80 bg-bg/70 p-2.5">
                    <div className="text-[10px] text-muted">هزینهٔ معمول تخمینی</div>
                    <div className="mt-0.5 text-xs font-extrabold text-fg">
                      {fmt(opt.estimatedCostToman[0])} تا {fmt(opt.estimatedCostToman[1])} تومان
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted">
                      رزرو ایمنی: {fmt(opt.estimatedReservationToman)} تومان
                      {savingsPct !== null && (
                        <span className="ms-1 font-semibold text-emerald-700 dark:text-emerald-300">
                          · صرفه‌جویی ~{fmt(savingsPct)}٪
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line/80 bg-bg/70 p-2.5">
                    <div className="text-[10px] text-muted">مصرف توکن تقریبی</div>
                    <div className="mt-0.5 text-xs font-extrabold text-fg">
                      {fmt(opt.estimatedTotalTokens[0])} تا {fmt(opt.estimatedTotalTokens[1])}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted">
                      {fmt(opt.stageCount)} {opt.stageCount === 1 ? "فراخوانی مدل" : "فراخوانی مرحله‌ای"}
                    </div>
                  </div>
                </div>

                {/* Calibrated Quality/Accuracy Fit Bar */}
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">تناسب دقت و کیفیت:</span>
                    <span className="font-bold text-fg">
                      {fmt(opt.accuracyRange[0])} تا {fmt(opt.accuracyRange[1])}٪ · {opt.qualityFitLabel}
                    </span>
                  </div>
                  {opt.calibration.sampleCount > 0 && (
                    <div className="mt-0.5 text-[10px] text-muted">
                      کالیبره‌شده با {fmt(opt.calibration.sampleCount)} اجرای مشابه
                      {opt.calibration.empiricalFirstPassRate !== undefined
                        ? ` (موفقیت دور اول: ${fmt(opt.calibration.empiricalFirstPassRate)}٪)`
                        : ""}
                    </div>
                  )}
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line/60">
                    <div
                      className={`h-full rounded-full transition-all ${
                        midAccuracy >= 88
                          ? "bg-emerald-500"
                          : midAccuracy >= 78
                            ? "bg-primary"
                            : "bg-amber-500"
                      }`}
                      style={{ width: `${midAccuracy}%` }}
                    />
                  </div>
                </div>

                {opt.warning && (
                  <div className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-5 text-amber-800 dark:text-amber-200">
                    <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
                    <span>{opt.warning}</span>
                  </div>
                )}
              </div>

              <div className="mt-3 w-full space-y-1 border-t border-line/70 pt-2 text-[11px]">
                <div className="font-semibold text-fg">
                  {pickLang(lang, "مدل پیشنهادی هر مرحله", "النموذج المقترح لكل مرحلة", "Suggested model by stage")}
                </div>
                {opt.stages.map((stage) => (
                  <div key={stage.step} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-muted">{stage.label}</span>
                    <bdi className="font-mono text-fg" dir="ltr">{stage.model}</bdi>
                  </div>
                ))}
                {input.kind !== "spec" && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-muted">
                      {pickLang(lang, "رفع خطای کد (در صورت نیاز)", "إصلاح الشيفرة عند الحاجة", "Code repair if needed")}
                    </span>
                    <bdi className="font-mono text-fg" dir="ltr">{opt.roleModels.debugger}</bdi>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-5 text-muted">
        <Icon name="info" size={13} className="mt-0.5 shrink-0" />
        <span>{report.disclaimer}</span>
      </p>
    </div>
  );
}
