"use client";

import { useState } from "react";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";

type PreviewDevice = "mobile" | "tablet" | "desktop";

const FRAME_MAX_WIDTH: Record<PreviewDevice, string> = {
  mobile: "22rem",
  tablet: "42rem",
  desktop: "100%",
};

/**
 * Instant interactive prototype preview for non-technical users right after code generation
 * (before GitHub push / Vercel / VPS deployment). Lets users switch device frames and click
 * through every generated screen from the approved specification.
 */
export function InteractiveProductPreview({
  project,
  onContinue,
}: {
  project: ProjectView;
  onContinue?: () => void;
}) {
  const screens = project.spec?.screens ?? [];
  const [device, setDevice] = useState<PreviewDevice>(project.kind === "app" ? "mobile" : "desktop");
  const [activeIndex, setActiveIndex] = useState(0);

  if (screens.length === 0) return null;

  const current = screens[Math.min(activeIndex, screens.length - 1)]!;
  const isWebsite = project.kind === "website";
  const features = project.spec?.features ?? [];
  const dataModel = project.spec?.dataModel ?? [];
  const accentColor = project.spec?.primaryColor ?? undefined;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="eye" size={16} />
          </span>
          <div>
            <h4 className="text-xs font-extrabold text-fg sm:text-sm">شبیه‌ساز تعاملی صفحات محصول</h4>
            <p className="text-[11px] text-muted">
              پیش‌نمایش ساختار صفحات ساخته‌شده پیش از انتشار نهایی — روی صفحات زیر کلیک کنید
            </p>
          </div>
        </div>

        <div className="segmented" role="group" aria-label="نمای دستگاه در پیش‌نمایش">
          {(
            [
              ["mobile", "smartphone", "موبایل"],
              ["tablet", "grid", "تبلت"],
              ["desktop", "monitor", "دسکتاپ"],
            ] as const
          ).map(([value, icon, label]) => (
            <button key={value} type="button" aria-pressed={device === value} onClick={() => setDevice(value)}>
              <Icon name={icon} size={14} />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Screen tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-line bg-surface px-4 py-2.5">
        {screens.map((screen, index) => {
          const active = index === activeIndex;
          return (
            <button
              key={`${screen.name}-${index}`}
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-pressed={active}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? "border-primary bg-primary text-primary-fg shadow-xs"
                  : "border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-fg"
              }`}
            >
              {(index + 1).toLocaleString("fa-IR")}. {screen.name}
            </button>
          );
        })}
      </div>

      {/* Interactive Device Frame */}
      <div className="bg-surface-2/60 p-4 sm:p-6">
        <div
          className="mx-auto overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-card transition-[max-width] duration-300"
          style={{ maxWidth: FRAME_MAX_WIDTH[device] }}
        >
          {/* Mock browser / phone top chrome */}
          <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-2 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-danger/60" />
              <span className="size-2.5 rounded-full bg-warning/60" />
              <span className="size-2.5 rounded-full bg-success/60" />
            </div>
            <div className="truncate rounded-md bg-surface px-3 py-0.5 text-[11px] font-semibold text-muted" dir="ltr">
              {isWebsite ? `https://${project.slug}.app/${activeIndex === 0 ? "" : `screen-${activeIndex + 1}`}` : `${project.spec?.appName ?? project.name} · Android`}
            </div>
            <span className="badge !py-0 !text-[10px]">RTL فارسی</span>
          </div>

          {/* Interactive Screen Body */}
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-primary-line/60 bg-primary-soft/40 p-4">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-primary-soft-fg">
                  صفحهٔ {(activeIndex + 1).toLocaleString("fa-IR")} از {screens.length.toLocaleString("fa-IR")}
                </span>
                <h5 className="mt-1 text-base font-black text-fg">{current.name}</h5>
                <p className="mt-1 text-xs leading-6 text-fg-2">{current.purpose}</p>
              </div>
              <span
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-fg"
                style={accentColor ? { backgroundColor: accentColor } : undefined}
              >
                <Icon name={isWebsite ? "globe" : "smartphone"} size={18} />
              </span>
            </div>

            {current.elements.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-bold text-muted">اجزا و کنترل‌های تعاملی این صفحه:</div>
                <div className={`grid gap-2 ${device === "mobile" ? "grid-cols-1" : "sm:grid-cols-2"}`}>
                  {current.elements.map((el, idx) => (
                    <div
                      key={`${el}-${idx}`}
                      className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg"
                    >
                      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-success-soft text-success-fg">
                        <Icon name="check" size={11} strokeWidth={3} />
                      </span>
                      <span className="truncate">{el}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Navigation Footer inside the mock app */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-muted">
              <span>
                {features.length.toLocaleString("fa-IR")} قابلیت فعال ·{" "}
                {dataModel.length > 0
                  ? `${dataModel.length.toLocaleString("fa-IR")} مدل داده`
                  : "ذخیره‌سازی سبک داخلی"}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                >
                  صفحه قبلی
                </button>
                <button
                  type="button"
                  disabled={activeIndex >= screens.length - 1}
                  onClick={() => setActiveIndex((i) => Math.min(screens.length - 1, i + 1))}
                  className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                >
                  صفحه بعدی
                </button>
              </div>
            </div>
          </div>
        </div>

        {onContinue && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>برای مشاهدهٔ نسخهٔ زنده روی دامنه واقعی یا دریافت فایل نصب APK به مرحلهٔ بعد بروید.</span>
            <button type="button" onClick={onContinue} className="font-bold text-primary hover:underline">
              {isWebsite ? "انتشار و دریافت لینک زنده ←" : "ساخت فایل نصب APK ←"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
