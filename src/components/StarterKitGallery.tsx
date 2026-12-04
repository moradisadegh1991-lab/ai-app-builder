"use client";

import { useEffect, useState } from "react";
import { resolveDesignTokens } from "@/lib/design-presets";
import { STARTER_KIT_CATALOG, type StarterKitId } from "@/lib/starter-kits/catalog";
import type { StarterKitCategory, StarterKitMeta } from "@/lib/starter-kits/types";
import { Icon } from "./ui/Icon";

const CATEGORY_TABS: { id: "all" | StarterKitCategory; label: string }[] = [
  { id: "all", label: "همه تمپلیت‌ها" },
  { id: "commerce", label: "فروشگاه و کافه" },
  { id: "booking", label: "نوبت‌دهی" },
  { id: "business", label: "شرکتی و CRM" },
  { id: "mobile", label: "اپ موبایل (APK)" },
];

interface PreviewState {
  kit: StarterKitMeta;
  loading: boolean;
  html: string | null;
  error: string | null;
  device: "desktop" | "mobile";
}

export function StarterKitGallery({
  selectedId,
  disabled = false,
  onSelect,
  onClear,
}: {
  selectedId: StarterKitId | null;
  disabled?: boolean;
  onSelect: (kit: StarterKitMeta) => void;
  onClear: () => void;
}) {
  const [category, setCategory] = useState<"all" | StarterKitCategory>("all");
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const visibleKits =
    category === "all"
      ? STARTER_KIT_CATALOG
      : STARTER_KIT_CATALOG.filter((kit) => kit.category === category);

  const selectedKit = selectedId ? STARTER_KIT_CATALOG.find((k) => k.id === selectedId) ?? null : null;

  async function openPreview(kit: StarterKitMeta) {
    setPreview({
      kit,
      loading: true,
      html: null,
      error: null,
      device: kit.kind === "app" ? "mobile" : "desktop",
    });

    try {
      const res = await fetch(`/api/starter-kits/${kit.id}/preview`, { cache: "force-cache" });
      const data = (await res.json()) as { ok?: boolean; html?: string; error?: string };
      if (!res.ok || !data.ok || !data.html) {
        setPreview((cur) =>
          cur && cur.kit.id === kit.id
            ? { ...cur, loading: false, error: data.error ?? "بارگذاری پیش‌نمایش زنده ناموفق بود." }
            : cur,
        );
        return;
      }
      setPreview((cur) => (cur && cur.kit.id === kit.id ? { ...cur, loading: false, html: data.html! } : cur));
    } catch {
      setPreview((cur) =>
        cur && cur.kit.id === kit.id
          ? { ...cur, loading: false, error: "ارتباط برای دریافت پیش‌نمایش زنده برقرار نشد." }
          : cur,
      );
    }
  }

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-fg sm:text-sm">
              <Icon name="zap" size={15} className="text-primary" />
              کتابخانهٔ تمپلیت‌های کد واقعی و قابل‌ریمیکس (Real Starter Kits)
            </h3>
            <span className="badge badge-success !text-[10px]">تحویل آنی در ۱ ثانیه · ۰ توکن اولیه</span>
          </div>
          <p className="mt-1 text-xs leading-6 text-muted">
            هر تمپلیت دارای کد واقعیِ مهندسی‌شده و تست‌شده است؛ پیش‌نمایش زنده را امتحان کنید، با ۱ کلیک ریمیکس کنید و سپس هر بخشش را با هوش مصنوعی شخصی‌سازی کنید.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="فیلتر دسته تمپلیت‌ها">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? "border-primary bg-primary text-primary-fg"
                    : "border-line bg-surface text-fg-2 hover:border-primary-line"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visibleKits.map((kit) => {
          const isSelected = selectedId === kit.id;
          const { palette } = resolveDesignTokens(kit.designStyle, kit.primaryColor);
          return (
            <div
              key={kit.id}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition ${
                isSelected
                  ? "border-primary bg-primary-soft/50 ring-2 ring-primary-line"
                  : "border-line bg-surface hover:border-primary-line"
              }`}
            >
              <div className="space-y-2.5">
                {/* Mini themed visual header bar */}
                <div
                  className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2"
                  style={{
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-lg text-white"
                      style={{ backgroundColor: palette.primary }}
                    >
                      <Icon name={kit.icon} size={14} />
                    </span>
                    <span className="truncate text-xs font-extrabold" style={{ color: palette.text }}>
                      {kit.title}
                    </span>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: palette.mutedSurface, color: palette.mutedText }}
                  >
                    {kit.kind === "website" ? "وب‌سایت" : "اپ APK"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="badge badge-brand !px-2 !py-0 !text-[10px]">{kit.badge}</span>
                  <span className="badge !px-2 !py-0 !text-[10px]">
                    {kit.screenNames.length.toLocaleString("fa-IR")} صفحهٔ کامل
                  </span>
                </div>

                <p className="text-[11px] leading-5 text-muted">{kit.subtitle}</p>

                <ul className="space-y-1 text-[11px] text-fg-2">
                  {kit.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <Icon name="check" size={12} className="mt-0.5 shrink-0 text-success" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 border-t border-line pt-2.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void openPreview(kit)}
                  className="btn-secondary btn-sm flex-1 !min-h-8 !text-[11px]"
                >
                  <Icon name="eye" size={13} />
                  پیش‌نمایش زنده
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => (isSelected ? onClear() : onSelect(kit))}
                  aria-pressed={isSelected}
                  className={`btn-sm flex-1 !min-h-8 !text-[11px] ${isSelected ? "btn-primary" : "btn-secondary"}`}
                >
                  <Icon name={isSelected ? "check" : "sparkles"} size={13} />
                  {isSelected ? "انتخاب‌شده" : "ریمیکس ۱-کلیکی"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {selectedKit && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-line bg-primary-soft/60 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Icon name="check-circle" size={16} className="shrink-0 text-primary" />
            <span className="leading-6 text-fg">
              حالت <strong>ریمیکس سریع</strong> روی تمپلیت <strong>«{selectedKit.title}»</strong> فعال است — پروژه بلافاصله با کد کامل و پیش‌نمایش زنده ساخته می‌شود و می‌توانید نام برند یا امکانات را پایین شخصی‌سازی کنید.
            </span>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={onClear}
            className="btn-ghost btn-sm shrink-0 text-[11px]"
          >
            <Icon name="x" size={13} />
            لغو تمپلیت (شروع از صفر)
          </button>
        </div>
      )}

      {/* Interactive Live Sandboxed Starter Kit Preview Modal */}
      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`پیش‌نمایش زنده ${preview.kit.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPreview(null);
          }}
        >
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="grid size-8 place-items-center rounded-lg text-white"
                  style={{ backgroundColor: preview.kit.primaryColor }}
                >
                  <Icon name={preview.kit.icon} size={16} />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-fg">
                    پیش‌نمایش زنده: {preview.kit.title}
                  </h4>
                  <p className="text-[11px] text-muted">
                    این نسخهٔ واقعیِ کامپایل‌شدهٔ تمپلیت است — روی دکمه‌ها، تب‌ها و فرم‌ها کلیک کنید.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="segmented" role="group" aria-label="اندازه نمایش">
                  <button
                    type="button"
                    aria-pressed={preview.device === "mobile"}
                    onClick={() => setPreview((cur) => (cur ? { ...cur, device: "mobile" } : cur))}
                  >
                    <Icon name="smartphone" size={13} />
                    موبایل
                  </button>
                  <button
                    type="button"
                    aria-pressed={preview.device === "desktop"}
                    onClick={() => setPreview((cur) => (cur ? { ...cur, device: "desktop" } : cur))}
                  >
                    <Icon name="monitor" size={13} />
                    دسکتاپ
                  </button>
                </div>

                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => {
                    onSelect(preview.kit);
                    setPreview(null);
                  }}
                >
                  <Icon name="sparkles" size={14} />
                  انتخاب و ریمیکس این تمپلیت
                </button>

                <button
                  type="button"
                  aria-label="بستن پیش‌نمایش"
                  onClick={() => setPreview(null)}
                  className="btn-ghost btn-sm !px-2"
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-surface-2/80 p-3 sm:p-5">
              <div
                className="mx-auto h-full overflow-hidden rounded-xl border border-line-strong bg-white shadow-card transition-[max-width] duration-300"
                style={{ maxWidth: preview.device === "mobile" ? "24rem" : "100%" }}
              >
                {preview.loading ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <span className="spinner !size-6" aria-hidden="true" />
                    <div className="text-xs font-bold text-fg">در حال کامپایل پیش‌نمایش زندهٔ تمپلیت…</div>
                  </div>
                ) : preview.error ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <Icon name="alert-circle" size={24} className="text-warning" />
                    <p className="text-xs text-fg-2">{preview.error}</p>
                  </div>
                ) : preview.html ? (
                  <iframe
                    title={`پیش‌نمایش زنده ${preview.kit.title}`}
                    srcDoc={preview.html}
                    sandbox="allow-scripts"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
