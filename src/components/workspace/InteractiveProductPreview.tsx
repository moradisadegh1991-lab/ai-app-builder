"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parsePreviewEditTarget, type PreviewEditTarget } from "@/lib/edit-target";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";

type PreviewDevice = "mobile" | "tablet" | "desktop";
type PreviewMode = "live" | "blueprint";

interface LivePreviewPayload {
  ok: boolean;
  html?: string;
  generationId?: string | null;
  reason?: string;
  error?: string;
  warnings?: string[];
}

const FRAME_MAX_WIDTH: Record<PreviewDevice, string> = {
  mobile: "24rem",
  tablet: "46rem",
  desktop: "100%",
};

const FRAME_HEIGHT: Record<PreviewDevice, string> = {
  mobile: "40rem",
  tablet: "42rem",
  desktop: "42rem",
};

/**
 * Instant Live Sandboxed Preview + Interactive Blueprint Simulator:
 * - For Web and Capacitor projects with generated code, compiles the actual React/Tailwind
 *   source on the server (zero CDN) and runs it inside `<iframe sandbox="allow-scripts" />`.
 * - Reloads automatically whenever the active generation changes (new build, edit, or rollback).
 * - Gracefully falls back to the Blueprint screen simulator for Expo native apps or runtime issues.
 */
export function InteractiveProductPreview({
  project,
  onContinue,
  selectedTarget,
  onSelectTarget,
  onAutoFixRuntimeError,
  editDisabled = false,
}: {
  project: ProjectView;
  onContinue?: () => void;
  selectedTarget?: PreviewEditTarget | null;
  onSelectTarget?: (target: PreviewEditTarget | null) => void;
  onAutoFixRuntimeError?: (errorDetail: string) => Promise<boolean>;
  editDisabled?: boolean;
}) {
  const screens = project.spec?.screens ?? [];
  const generationId = project.generation?.id ?? null;
  const supportsLive = project.template !== "expo" && Boolean(generationId && project.generation?.files?.length);

  const [mode, setMode] = useState<PreviewMode>(supportsLive ? "live" : "blueprint");
  const [device, setDevice] = useState<PreviewDevice>(project.kind === "app" ? "mobile" : "desktop");
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectMode, setSelectMode] = useState(false);

  const [liveHtml, setLiveHtml] = useState<string | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveRuntimeDetail, setLiveRuntimeDetail] = useState<string | null>(null);
  const [fixingRuntimeError, setFixingRuntimeError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const postSelectModeToFrame = useCallback((enabled: boolean) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { type: "idea2app-preview-select-mode", enabled },
        "*",
      );
    } catch {
      /* Sandbox iframe may not be mounted yet. */
    }
  }, []);

  const loadLivePreview = useCallback(
    async (signal?: AbortSignal) => {
      if (!supportsLive) {
        setLiveHtml(null);
        setLiveError(null);
        return;
      }
      setLiveLoading(true);
      setLiveError(null);
      setLiveRuntimeDetail(null);
      try {
        const res = await fetch(`/api/projects/${project.id}/live-preview`, {
          cache: "no-store",
          signal,
        });
        const data = (await res.json()) as LivePreviewPayload;
        if (signal?.aborted) return;
        if (data.ok && data.html) {
          setLiveHtml(data.html);
          setLiveError(null);
          setLiveRuntimeDetail(null);
        } else {
          setLiveHtml(null);
          setLiveRuntimeDetail(data.reason === "compile-error" && data.error ? data.error.slice(0, 320) : null);
          setLiveError(
            data.reason === "native-expo"
              ? "اپلیکیشن‌های بومی Expo پس از ساخت فایل APK روی گوشی قابل اجرا هستند."
              : "امکان اجرای پیش‌نمایش زندهٔ این نسخه وجود نداشت؛ می‌توانید با یک کلیک خطا را با هوش مصنوعی اصلاح کنید یا نمای ساختار صفحات را ببینید.",
          );
        }
      } catch (err) {
        if (signal?.aborted) return;
        setLiveHtml(null);
        setLiveError(err instanceof Error ? "بارگذاری پیش‌نمایش زنده ناموفق بود." : "خطا در بارگذاری پیش‌نمایش.");
      } finally {
        if (!signal?.aborted) setLiveLoading(false);
      }
    },
    [project.id, supportsLive],
  );

  // Automatically re-compile live preview whenever active generationId changes (build / edit / rollback)
  useEffect(() => {
    if (!supportsLive) {
      setMode("blueprint");
      return;
    }
    const controller = new AbortController();
    void loadLivePreview(controller.signal);
    return () => controller.abort();
  }, [supportsLive, generationId, loadLivePreview]);

  // Sync Click-to-Edit selection mode with the sandboxed iframe
  useEffect(() => {
    postSelectModeToFrame(selectMode);
  }, [selectMode, postSelectModeToFrame]);

  // Turn off select mode whenever preview reloads, switches mode, or edits become disabled
  useEffect(() => {
    if (editDisabled || mode !== "live") {
      setSelectMode(false);
    }
  }, [editDisabled, mode, generationId]);

  // Listen for runtime error & Click-to-Edit messages from the sandboxed iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      if (!event.data || typeof event.data !== "object") return;
      const msg = event.data as { type?: string; message?: string; target?: unknown };
      if (msg.type === "idea2app-preview-ready") {
        postSelectModeToFrame(selectMode);
        return;
      }
      if (msg.type === "idea2app-preview-select-mode-exit") {
        setSelectMode(false);
        return;
      }
      if (msg.type === "idea2app-preview-element-selected") {
        const parsed = parsePreviewEditTarget(msg.target);
        setSelectMode(false);
        if (parsed) {
          onSelectTarget?.(parsed);
        }
        return;
      }
      if (msg.type === "idea2app-preview-error" && msg.message) {
        setLiveRuntimeDetail(String(msg.message).trim().slice(0, 320));
        setLiveError("در اجرای زندهٔ این نسخه یک خطای زمان اجرا رخ داد؛ می‌توانید با یک کلیک آن را به صورت خودکار اصلاح کنید.");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onSelectTarget, postSelectModeToFrame, selectMode]);

  if (screens.length === 0 && !supportsLive) return null;

  const current = screens.length > 0 ? screens[Math.min(activeIndex, screens.length - 1)]! : null;
  const isWebsite = project.kind === "website";
  const features = project.spec?.features ?? [];
  const dataModel = project.spec?.dataModel ?? [];
  const accentColor = project.spec?.primaryColor ?? undefined;
  const effectiveMode: PreviewMode = supportsLive && mode === "live" ? "live" : "blueprint";

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="eye" size={16} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-extrabold text-fg sm:text-sm">
                {effectiveMode === "live" ? "پیش‌نمایش زندهٔ واقعی محصول" : "شبیه‌ساز ساختار صفحات محصول"}
              </h4>
              {effectiveMode === "live" && liveHtml && !liveLoading && (
                <span className="badge badge-success badge-dot !py-0 !text-[10px]">اجرای زنده و ایزوله</span>
              )}
            </div>
            <p className="text-[11px] text-muted">
              {effectiveMode === "live"
                ? "کد واقعی ساخته‌شده در محیط ایمن اجرا شده است — روی دکمه‌ها، تب‌ها و فرم‌ها کلیک کنید"
                : "پیش‌نمایش ساختار صفحات تأییدشده — روی صفحات زیر کلیک کنید"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supportsLive && (
            <div className="segmented" role="group" aria-label="حالت پیش‌نمایش">
              <button
                type="button"
                aria-pressed={effectiveMode === "live"}
                onClick={() => setMode("live")}
              >
                <Icon name="sparkles" size={13} />
                اجرای زنده
              </button>
              <button
                type="button"
                aria-pressed={effectiveMode === "blueprint"}
                onClick={() => setMode("blueprint")}
              >
                <Icon name="layers" size={13} />
                نقشهٔ صفحات
              </button>
            </div>
          )}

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

          {effectiveMode === "live" && onSelectTarget && liveHtml && !liveLoading && !liveError && (
            <button
              type="button"
              disabled={editDisabled}
              aria-pressed={selectMode}
              onClick={() => setSelectMode((cur) => !cur)}
              title="حالت انتخاب مستقیم روی پیش‌نمایش برای ویرایش دقیق همان بخش"
              className={`btn-sm !min-h-8 !px-2.5 text-xs ${
                selectMode ? "btn-primary shadow-xs" : "btn-secondary"
              }`}
            >
              <Icon name="pencil" size={13} />
              <span>{selectMode ? "در حال انتخاب بخش… (لغو)" : "انتخاب روی صفحه برای ویرایش"}</span>
            </button>
          )}

          {effectiveMode === "live" && (
            <button
              type="button"
              className="btn-secondary btn-sm !min-h-8 !px-2.5 text-xs"
              disabled={liveLoading}
              title="بارگذاری مجدد پیش‌نمایش زنده"
              onClick={() => {
                setSelectMode(false);
                setReloadNonce((n) => n + 1);
                void loadLivePreview();
              }}
            >
              <Icon name="refresh" size={13} />
              <span className="hidden md:inline">تازه‌سازی</span>
            </button>
          )}
        </div>
      </div>

      {/* Click-to-Edit active banner */}
      {effectiveMode === "live" && selectMode && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-primary-line bg-primary-soft/80 px-4 py-2 text-xs text-primary-soft-fg"
        >
          <span className="flex items-center gap-2 font-semibold">
            <Icon name="sparkles" size={14} className="shrink-0 text-primary" />
            حالت ویرایش نقطه‌ای فعال است: روی هر عنوان، دکمه، فرم یا کارت در پیش‌نمایش زیر کلیک کنید تا دقیقاً همان بخش ویرایش شود.
          </span>
          <button
            type="button"
            onClick={() => setSelectMode(false)}
            className="btn-ghost btn-sm !min-h-6 !px-2 text-[11px]"
          >
            خروج (Esc)
          </button>
        </div>
      )}

      {/* Selected element confirmation strip */}
      {selectedTarget && !selectMode && onSelectTarget && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary-line/70 bg-primary-soft/45 px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="badge badge-brand !py-0 !text-[10px]">بخش انتخاب‌شده</span>
            <span className="truncate font-bold text-fg">{selectedTarget.label}</span>
            {selectedTarget.sectionHint && (
              <span className="hidden truncate text-[11px] text-muted sm:inline">
                ({selectedTarget.sectionHint})
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onSelectTarget(null)}
            className="btn-ghost btn-sm !min-h-6 !px-2 text-[11px]"
          >
            <Icon name="x" size={12} />
            پاک کردن انتخاب
          </button>
        </div>
      )}

      {/* Screen tabs (blueprint mode only) */}
      {effectiveMode === "blueprint" && screens.length > 0 && (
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
      )}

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
              {isWebsite
                ? `https://${project.slug}.app/${effectiveMode === "blueprint" && activeIndex > 0 ? `screen-${activeIndex + 1}` : ""}`
                : `${project.spec?.appName ?? project.name} · Android`}
            </div>
            <span className="badge !py-0 !text-[10px]">
              {effectiveMode === "live" ? "Sandbox زنده" : "RTL فارسی"}
            </span>
          </div>

          {effectiveMode === "live" ? (
            <div className="relative bg-white" style={{ height: FRAME_HEIGHT[device] }}>
              {liveLoading && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-surface/90 p-6 text-center">
                  <span className="spinner !size-6" aria-hidden="true" />
                  <div className="text-xs font-bold text-fg">در حال کامپایل و اجرای زندهٔ کد پروژه…</div>
                  <p className="max-w-xs text-[11px] text-muted">
                    کد React و استایل‌های Tailwind در محیط ایزوله و بدون وابستگی به اینترنت خارجی آماده می‌شوند.
                  </p>
                </div>
              )}

              {liveError && !liveLoading ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 bg-surface p-6 text-center">
                  <span className="grid size-11 place-items-center rounded-2xl bg-warning-soft text-warning-fg">
                    <Icon name="alert-circle" size={20} />
                  </span>
                  <p className="max-w-md text-xs leading-6 text-fg-2">{liveError}</p>
                  {liveRuntimeDetail && (
                    <code
                      dir="ltr"
                      className="max-w-md overflow-hidden text-ellipsis rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[11px] text-muted"
                    >
                      {liveRuntimeDetail}
                    </code>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {onAutoFixRuntimeError && liveRuntimeDetail && !editDisabled && (
                      <button
                        type="button"
                        disabled={fixingRuntimeError}
                        className="btn-primary btn-sm"
                        onClick={async () => {
                          if (!liveRuntimeDetail || fixingRuntimeError) return;
                          setFixingRuntimeError(true);
                          try {
                            await onAutoFixRuntimeError(liveRuntimeDetail);
                          } finally {
                            setFixingRuntimeError(false);
                          }
                        }}
                      >
                        <Icon name="sparkles" size={14} />
                        {fixingRuntimeError ? "در حال ارسال برای اصلاح…" : "اصلاح خودکار این خطا با هوش مصنوعی"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void loadLivePreview()}
                    >
                      <Icon name="refresh" size={14} />
                      تلاش مجدد
                    </button>
                    {screens.length > 0 && (
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => setMode("blueprint")}
                      >
                        <Icon name="layers" size={14} />
                        مشاهده نقشهٔ تعاملی صفحات
                      </button>
                    )}
                  </div>
                </div>
              ) : liveHtml ? (
                <iframe
                  ref={iframeRef}
                  key={`${generationId ?? "gen"}-${reloadNonce}`}
                  title={`پیش‌نمایش زنده ${project.spec?.appName ?? project.name}`}
                  srcDoc={liveHtml}
                  sandbox="allow-scripts"
                  className="h-full w-full border-0 bg-white"
                />
              ) : null}
            </div>
          ) : current ? (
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
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-bold text-muted">
                    <span>اجزا و کنترل‌های تعاملی این صفحه:</span>
                    {onSelectTarget && !editDisabled && (
                      <span className="font-normal">برای ویرایش نقطه‌ای روی هر مورد کلیک کنید</span>
                    )}
                  </div>
                  <div className={`grid gap-2 ${device === "mobile" ? "grid-cols-1" : "sm:grid-cols-2"}`}>
                    {current.elements.map((el, idx) => {
                      const isPicked = selectedTarget?.text === el && selectedTarget?.sectionHint === current.name;
                      return (
                        <button
                          key={`${el}-${idx}`}
                          type="button"
                          disabled={!onSelectTarget || editDisabled}
                          onClick={() =>
                            onSelectTarget?.({
                              tag: "section",
                              label: `بخش «${el}»`,
                              text: el,
                              selector: `screen:${current.name}`,
                              sectionHint: current.name,
                              classes: "",
                            })
                          }
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start text-xs transition ${
                            isPicked
                              ? "border-primary bg-primary-soft/60 text-fg ring-1 ring-primary-line"
                              : "border-line bg-surface-2 text-fg hover:border-primary-line"
                          } ${!onSelectTarget ? "cursor-default" : ""}`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="grid size-5 shrink-0 place-items-center rounded-md bg-success-soft text-success-fg">
                              <Icon name="check" size={11} strokeWidth={3} />
                            </span>
                            <span className="truncate">{el}</span>
                          </span>
                          {onSelectTarget && !editDisabled && (
                            <Icon name="pencil" size={12} className="shrink-0 text-muted" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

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
          ) : null}
        </div>

        {onContinue && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {effectiveMode === "live"
                ? "این پیش‌نمایش به‌صورت ایزوله با داده‌های نمونه اجرا می‌شود؛ برای انتشار آنلاین روی دامنه یا دریافت APK به مرحلهٔ بعد بروید."
                : "برای مشاهدهٔ نسخهٔ زنده روی دامنه واقعی یا دریافت فایل نصب APK به مرحلهٔ بعد بروید."}
            </span>
            <button type="button" onClick={onContinue} className="font-bold text-primary hover:underline">
              {isWebsite ? "انتشار و دریافت لینک زنده ←" : "ساخت فایل نصب APK ←"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
