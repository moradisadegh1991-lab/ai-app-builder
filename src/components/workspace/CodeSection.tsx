"use client";

import { useEffect, useMemo, useState } from "react";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";
import { InteractiveProductPreview } from "./InteractiveProductPreview";
import { Section } from "./parts";

type GeneratedFile = { path: string; content: string };
type ViewMode = "product" | "source";

function groupByFolder(files: GeneratedFile[]) {
  const groups = new Map<string, GeneratedFile[]>();
  for (const file of files) {
    const slash = file.path.lastIndexOf("/");
    const folder = slash === -1 ? "" : file.path.slice(0, slash);
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  return [...groups.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
}

function fileName(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * Product & Code section: defaults to a friendly non-technical Product Summary (screens built,
 * real verification screenshots, next-step CTA) with a 1-click toggle into the full source viewer.
 */
export function CodeSection({
  project,
  base,
  disabled,
  onGenerate,
  onContinue,
}: {
  project: ProjectView;
  base?: string;
  disabled: boolean;
  onGenerate: () => void;
  onContinue?: () => void;
}) {
  const files = useMemo(() => project.generation?.files ?? [], [project.generation?.files]);
  const [viewMode, setViewMode] = useState<ViewMode>("product");
  const [selectedPath, setSelectedPath] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedPath((current) => {
      if (files.some((file) => file.path === current)) return current;
      return (files.find((file) => /(^|\/)App\.tsx$/.test(file.path)) ?? files[0])?.path ?? "";
    });
  }, [files]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? files.filter((file) => file.path.toLowerCase().includes(q)) : files;
  }, [files, query]);

  const current = files.find((file) => file.path === selectedPath) ?? files[0];
  const isWebsite = project.kind === "website";

  if (files.length === 0 || !current) {
    return (
      <Section
        icon="sparkles"
        title="ساخت خودکار برنامه توسط تیم هوشمند"
        description="تیم ۶ نفرهٔ هوش مصنوعی طراحی ظاهر، کدنویسی و آزمایش محصول شما را انجام می‌دهد."
      >
        <div className="empty-state">
          <span className="empty-state-icon">
            <Icon name="sparkles" />
          </span>
          <p className="font-semibold text-fg">همه‌چیز برای ساخت {isWebsite ? "وب‌سایت" : "اپلیکیشن"} آماده است</p>
          <p className="max-w-lg text-sm leading-7">
            نیازی به هیچ دانش برنامه‌نویسی نیست؛ با زدن دکمهٔ زیر، معمار، طراح رابط کاربری، برنامه‌نویسان و ارزیاب کیفیت به‌ترتیب دست‌به‌کار می‌شوند و محصول کامل و آزمایش‌شده را تحویل می‌دهند.
          </p>
          <button type="button" className="btn-primary btn-lg mt-2" disabled={disabled} onClick={onGenerate}>
            <Icon name="sparkles" size={16} />
            شروع ساخت خودکار توسط تیم هوشمند
          </button>
        </div>
      </Section>
    );
  }

  const lines = current.content.split("\n");
  const generation = project.generation;
  const spec = project.spec;
  const screenshots = project.workflow?.screenshots ?? [];
  const projectBase = base ?? `/api/projects/${project.id}`;

  function downloadProjectBundle() {
    const payload = {
      project: {
        id: project.id,
        name: project.name,
        slug: project.slug,
        kind: project.kind,
        template: project.template,
      },
      generatedAt: generation?.createdAt ?? new Date().toISOString(),
      model: generation?.model ?? null,
      files,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
    try {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${project.slug || "idea2app"}-source.json`;
      anchor.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <Section
      icon="code"
      title={viewMode === "product" ? "محصول ساخته‌شده" : "فایل‌های کد پروژه"}
      description={
        <>
          {files.length.toLocaleString("fa-IR")} فایل آماده و بررسی‌شده
          {generation?.model && (
            <>
              {" · "}
              <span className="ltr">{generation.model}</span>
            </>
          )}
        </>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group" aria-label="حالت نمایش بخش کد">
            <button
              type="button"
              aria-pressed={viewMode === "product"}
              onClick={() => setViewMode("product")}
            >
              <Icon name="eye" size={14} />
              نمای ساده محصول
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "source"}
              onClick={() => setViewMode("source")}
            >
              <Icon name="code" size={14} />
              مشاهده کدها ({files.length.toLocaleString("fa-IR")})
            </button>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={downloadProjectBundle}>
            <Icon name="download" size={14} />
            دانلود سورس
          </button>
          <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={onGenerate}>
            <Icon name="refresh" size={14} />
            ساخت مجدد از اول
          </button>
        </div>
      }
    >
      {viewMode === "product" ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-4 rounded-2xl border border-success-line bg-success-soft/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-success-fg">
                <Icon name="check-circle" size={15} />
                ساخت و بازبینی فنی با موفقیت انجام شد
              </div>
              <h3 className="mt-1 text-base font-bold text-fg">
                {spec?.appName ?? project.name} آمادهٔ مرحلهٔ دریافت خروجی و انتشار است
              </h3>
              <p className="mt-1 text-xs leading-6 text-fg-2">
                نیازی به دست زدن به کدها ندارید! برای تغییر رنگ، متن یا افزودن قابلیت جدید از کادر «گفت‌وگو با تیم ساخت» استفاده کنید، یا مستقیم سراغ دریافت خروجی بروید.
              </p>
            </div>
            {onContinue && (
              <button type="button" className="btn-primary shrink-0" onClick={onContinue}>
                {isWebsite ? "مرحلهٔ بعد: ساخت و انتشار سایت" : "مرحلهٔ بعد: ساخت فایل نصب APK"}
                <Icon name="arrow-left" size={16} />
              </button>
            )}
          </div>

          <InteractiveProductPreview project={project} onContinue={onContinue} />

          {screenshots.length > 0 && (
            <div>
              <h4 className="mb-2.5 text-sm font-bold text-fg">تصاویر واقعی برنامه از آزمایش خودکار تیم</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                {screenshots.map((s) => (
                  <a
                    key={`${s.taskId}-${s.name}`}
                    href={`${projectBase}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group overflow-hidden rounded-xl border border-line bg-surface-2 transition hover:border-primary-line"
                  >
                    <img
                      loading="lazy"
                      alt={s.name === "mobile" ? "تصویر واقعی در نمای موبایل" : "تصویر واقعی در نمای دسکتاپ"}
                      src={`${projectBase}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                      className="aspect-video w-full object-cover object-top"
                    />
                    <div className="flex items-center justify-between px-3 py-2 text-xs text-fg-2 group-hover:text-primary">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Icon name={s.name === "mobile" ? "smartphone" : "monitor"} size={14} />
                        {s.name === "mobile" ? "نمای موبایل" : "نمای دسکتاپ"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                        بزرگ‌نمایی
                        <Icon name="external" size={12} />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {spec && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="panel-muted p-4">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-fg">
                  <Icon name="layers" size={14} className="text-primary" />
                  صفحات پیاده‌سازی‌شده ({spec.screens.length.toLocaleString("fa-IR")})
                </h4>
                <ul className="space-y-1.5 text-xs text-fg-2">
                  {spec.screens.map((screen) => (
                    <li key={screen.name} className="flex items-center gap-2">
                      <Icon name="check" size={13} className="text-success" />
                      <span className="font-semibold">{screen.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="panel-muted p-4">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-fg">
                  <Icon name="sparkles" size={14} className="text-primary" />
                  امکانات اصلی ({spec.features.length.toLocaleString("fa-IR")})
                </h4>
                <ul className="space-y-1.5 text-xs text-fg-2">
                  {spec.features.slice(0, 6).map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Icon name="check" size={13} className="mt-0.5 text-success" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <nav
            aria-label="فایل‌های پروژه"
            className="panel-muted flex max-h-64 min-w-0 flex-col overflow-hidden lg:max-h-[34rem]"
          >
            <div className="border-b border-line p-2">
              <div className="relative">
                <Icon
                  name="search"
                  size={15}
                  className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  type="search"
                  className="input !py-1.5 !ps-8 text-xs"
                  placeholder="جست‌وجوی فایل"
                  aria-label="جست‌وجوی فایل"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  dir="ltr"
                />
              </div>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-1.5" dir="ltr">
              {filtered.length === 0 && <p className="p-3 text-center text-xs text-muted">فایلی پیدا نشد.</p>}
              {groupByFolder(filtered).map(([folder, items]) => (
                <div key={folder || "/"} className="mb-1">
                  {folder && (
                    <div className="flex items-center gap-1.5 px-2 pb-0.5 pt-2 font-mono text-[11px] text-faint">
                      <Icon name="folder" size={13} />
                      <span className="truncate">{folder}/</span>
                    </div>
                  )}
                  {items.map((file) => {
                    const selected = file.path === current.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        aria-current={selected ? "true" : undefined}
                        title={file.path}
                        className={`touch-target flex w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-start font-mono text-xs transition ${
                          folder ? "ps-5" : ""
                        } ${selected ? "bg-primary-soft font-semibold text-primary-soft-fg" : "text-fg-2 hover:bg-surface-3"}`}
                      >
                        <Icon name="file" size={13} className={selected ? "" : "text-faint"} />
                        <span className="truncate">{fileName(file.path)}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>

          <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-code-line bg-code-bg">
            <div className="flex items-center justify-between gap-3 border-b border-code-line px-4 py-2.5" dir="ltr">
              <span className="min-w-0 truncate font-mono text-xs text-code-fg" title={current.path}>
                {current.path}
              </span>
              <div className="flex shrink-0 items-center gap-3 text-[11px] text-code-fg/60">
                <span>{lines.length.toLocaleString("en-US")} lines</span>
                <button
                  type="button"
                  className="touch-target inline-flex items-center gap-1 rounded-md px-2 py-1 text-code-fg/80 transition hover:bg-white/10 hover:text-code-fg"
                  onClick={() =>
                    navigator.clipboard.writeText(current.content).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    })
                  }
                >
                  <Icon name={copied ? "check" : "copy"} size={13} />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <div className="scroll-thin max-h-[34rem] min-h-[18rem] overflow-auto" dir="ltr">
              <pre className="min-w-max py-3 text-left font-mono text-xs leading-6 text-code-fg">
                <code>
                  {lines.map((line, index) => (
                    <span key={index} className="flex">
                      <span className="sticky left-0 w-12 shrink-0 select-none bg-code-bg pe-3 text-right text-code-fg/30">
                        {index + 1}
                      </span>
                      <span className="pe-6 whitespace-pre">{line || " "}</span>
                    </span>
                  ))}
                </code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
