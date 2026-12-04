"use client";

import { useEffect, useState } from "react";
import {
  BUSINESS_MODULE_CATALOG,
  type BusinessModuleId,
} from "@/lib/business-modules/catalog";
import { Icon } from "../ui/Icon";

/**
 * Reusable Plug-and-Play Business Modules Selector (P2-3):
 * - In Stage 1 (Requirements): toggles modules directly on `AppSpec.businessModules` via `onChange`.
 * - In Stage 2 (Code Studio): installs selected modules with 1 click (0-token instant install or AI UI wire-up) via `onApply`.
 */
export function BusinessModulesPicker({
  selected,
  disabled = false,
  mode = "spec",
  onChange,
  onApply,
}: {
  selected: readonly BusinessModuleId[];
  disabled?: boolean;
  mode?: "spec" | "code";
  onChange?: (next: BusinessModuleId[]) => void;
  onApply?: (modules: BusinessModuleId[], applyWithAi: boolean) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<BusinessModuleId[]>([...selected]);
  const [busyMode, setBusyMode] = useState<"instant" | "ai" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft([...selected]);
  }, [selected]);

  const activeList = mode === "spec" ? [...selected] : draft;
  const hasUnsaved =
    mode === "code" &&
    (draft.length !== selected.length || draft.some((id) => !selected.includes(id)));

  function toggleModule(id: BusinessModuleId) {
    if (disabled || busyMode) return;
    const exists = activeList.includes(id);
    const next = exists ? activeList.filter((m) => m !== id) : [...activeList, id];
    if (mode === "spec") {
      onChange?.(next);
    } else {
      setDraft(next);
      setStatusMessage(null);
    }
  }

  async function applyModules(applyWithAi: boolean) {
    if (!onApply || disabled || busyMode) return;
    setBusyMode(applyWithAi ? "ai" : "instant");
    setStatusMessage(null);
    try {
      const ok = await onApply(draft, applyWithAi);
      if (ok) {
        setStatusMessage(
          applyWithAi
            ? "ماژول‌ها نصب شدند و اتصال هوشمند به صفحات در صف اجرا قرار گرفت."
            : draft.length > 0
              ? `${draft.length.toLocaleString("fa-IR")} ماژول کسب‌وکار با موفقیت نصب و تأیید شد.`
              : "ماژول‌های کسب‌وکار غیرفعال شدند.",
        );
      }
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="zap" size={16} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-extrabold text-fg sm:text-sm">
                ماژول‌های آمادهٔ کسب‌وکار (Plug-and-Play)
              </h4>
              {activeList.length > 0 && (
                <span className="badge badge-success !py-0 !text-[10px]">
                  {activeList.length.toLocaleString("fa-IR")} ماژول فعال
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              {mode === "spec"
                ? "قابلیت‌های پول‌ساز آماده را همین‌جا انتخاب کنید تا با کد استاندارد و تأییدشده در پروژه قرار بگیرند."
                : "با ۱ کلیک ماژول‌های آمادهٔ فروش، اطلاع‌رسانی، ورود OTP و سئو را به پروژه اضافه کنید (نصب فوری ۰ توکن یا اتصال کامل با AI)."}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {BUSINESS_MODULE_CATALOG.map((mod) => {
          const isEnabled = activeList.includes(mod.id);
          return (
            <button
              key={mod.id}
              type="button"
              disabled={disabled || busyMode !== null}
              aria-pressed={isEnabled}
              onClick={() => toggleModule(mod.id)}
              className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-start transition ${
                isEnabled
                  ? "border-primary bg-primary-soft/45 ring-1 ring-primary-line"
                  : "border-line bg-surface-2 hover:border-primary-line"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-lg ${
                        isEnabled ? "bg-primary text-primary-fg" : "bg-surface text-fg-2 border border-line"
                      }`}
                    >
                      <Icon name={mod.icon} size={14} />
                    </span>
                    <span className="text-xs font-extrabold text-fg">{mod.title}</span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isEnabled ? "bg-primary text-primary-fg" : "bg-surface text-muted border border-line"
                    }`}
                  >
                    {isEnabled ? "فعال" : mod.badge}
                  </span>
                </div>

                <p className="text-[11px] leading-5 text-muted">{mod.subtitle}</p>

                <ul className="space-y-1 text-[11px] text-fg-2">
                  {mod.deliverables.map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <Icon
                        name="check"
                        size={12}
                        className={`mt-0.5 shrink-0 ${isEnabled ? "text-primary" : "text-success"}`}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-success-line bg-success-soft px-3.5 py-2 text-xs font-semibold text-success-fg"
        >
          <span className="inline-flex items-center gap-1.5">
            <Icon name="check-circle" size={14} />
            {statusMessage}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="بستن پیام"
            className="btn-ghost btn-sm !min-h-6 !px-1.5 !text-success-fg"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      )}

      {mode === "code" && onApply && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-line pt-3.5">
          <span className="text-[11px] text-muted">
            {hasUnsaved
              ? "تغییرات انتخاب ماژول‌ها آمادهٔ اعمال است — نصب فوری رایگان (۰ توکن) است."
              : draft.length > 0
                ? "می‌توانید ماژول‌های فعال را با AI به دکمه‌ها و فرم‌های صفحات متصل کنید."
                : "برای شروع، یک یا چند ماژول بالا را انتخاب کنید."}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || busyMode !== null || !hasUnsaved}
              onClick={() => void applyModules(false)}
              className="btn-secondary btn-sm"
            >
              <Icon name="zap" size={13} />
              {busyMode === "instant" ? "در حال نصب فوری…" : "نصب فوری ماژول‌ها (۰ توکن)"}
            </button>
            <button
              type="button"
              disabled={disabled || busyMode !== null || draft.length === 0}
              onClick={() => void applyModules(true)}
              className="btn-primary btn-sm"
            >
              <Icon name="sparkles" size={13} />
              {busyMode === "ai" ? "در حال اتصال هوشمند…" : "نصب و اتصال به صفحات با AI"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
