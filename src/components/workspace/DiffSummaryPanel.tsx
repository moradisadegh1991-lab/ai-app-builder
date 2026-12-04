"use client";

import { useEffect, useState } from "react";
import type { DiffFileStatus, FileDiffEntry } from "@/lib/diff";
import type { GenerationDiffResponse } from "@/lib/projects";
import { Icon } from "../ui/Icon";

const STATUS_META: Record<DiffFileStatus, { label: string; className: string }> = {
  added: {
    label: "جدید",
    className: "border-success-line bg-success-soft text-success-fg",
  },
  modified: {
    label: "ویرایش‌شده",
    className: "border-primary-line bg-primary-soft text-primary-soft-fg",
  },
  removed: {
    label: "حذف‌شده",
    className: "border-danger-line bg-danger-soft text-danger-fg",
  },
};

export function DiffSummaryPanel({
  projectId,
  generationId,
  versionNumber,
  baseGenerationId,
  onOpenFile,
  onClose,
}: {
  projectId: string;
  generationId: string;
  versionNumber?: number;
  baseGenerationId?: string | null;
  onOpenFile?: (path: string) => void;
  onClose?: () => void;
}) {
  const [data, setData] = useState<GenerationDiffResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [showCodeDiff, setShowCodeDiff] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const qs = baseGenerationId ? `?baseId=${encodeURIComponent(baseGenerationId)}` : "";
    fetch(`/api/projects/${projectId}/generations/${generationId}/diff${qs}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json()) as GenerationDiffResponse & { error?: string };
        if (!res.ok) {
          throw new Error(body.error ?? "دریافت خلاصهٔ تغییرات ناموفق بود.");
        }
        if (controller.signal.aborted) return;
        setData(body);
        setSelectedPath(body.files[0]?.path ?? null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "خطا در بارگذاری خلاصهٔ تغییرات.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [projectId, generationId, baseGenerationId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-4 text-xs text-muted">
        <span className="spinner !size-4" aria-hidden="true" />
        در حال محاسبهٔ فایل‌ها و تغییرات این نسخه…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-4 text-xs text-muted">
        <span>{error ?? "خلاصهٔ تغییرات در دسترس نیست."}</span>
        {onClose && (
          <button type="button" className="btn-ghost btn-sm" onClick={onClose}>
            بستن
          </button>
        )}
      </div>
    );
  }

  const { summary, files, baseGeneration } = data;
  const activeFile: FileDiffEntry | null =
    files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="git-branch" size={16} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-extrabold text-fg sm:text-sm">
                خلاصهٔ فایل‌ها و تغییرات
                {versionNumber ? ` (نسخهٔ ${versionNumber.toLocaleString("fa-IR")})` : ""}
              </h4>
              <span className="badge !py-0 !text-[10px]">
                {baseGeneration ? "مقایسه با نسخهٔ قبلی" : "نسخهٔ اولیه پروژه"}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted">
              {summary.totalChangedFiles > 0
                ? `${summary.totalChangedFiles.toLocaleString("fa-IR")} فایل تغییر کرده و ${summary.unchangedFiles.toLocaleString("fa-IR")} فایل دست‌نخورده باقی مانده است.`
                : "هیچ تغییر متنی نسبت به نسخهٔ قبلی ثبت نشده است."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          {summary.addedFiles > 0 && (
            <span className="rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-success-fg">
              {summary.addedFiles.toLocaleString("fa-IR")} فایل جدید
            </span>
          )}
          {summary.modifiedFiles > 0 && (
            <span className="rounded-full border border-primary-line bg-primary-soft px-2.5 py-0.5 text-primary-soft-fg">
              {summary.modifiedFiles.toLocaleString("fa-IR")} ویرایش‌شده
            </span>
          )}
          {summary.removedFiles > 0 && (
            <span className="rounded-full border border-danger-line bg-danger-soft px-2.5 py-0.5 text-danger-fg">
              {summary.removedFiles.toLocaleString("fa-IR")} حذف‌شده
            </span>
          )}
          <span className="ltr rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-success-fg">
            +{summary.totalAdditions}
          </span>
          <span className="ltr rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-danger-fg">
            -{summary.totalDeletions}
          </span>
          {files.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCodeDiff((cur) => !cur)}
              className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
            >
              <Icon name="code" size={12} />
              {showCodeDiff ? "بستن مقایسهٔ خط‌به‌خط" : "مقایسهٔ خط‌به‌خط"}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن خلاصه تغییرات"
              className="btn-ghost btn-sm !min-h-7 !px-1.5"
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Changed files strip */}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-line bg-surface px-4 py-3">
          {files.map((file) => {
            const meta = STATUS_META[file.status];
            const isSelected = activeFile?.path === file.path && showCodeDiff;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => {
                  setSelectedPath(file.path);
                  setShowCodeDiff(true);
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition ${
                  isSelected
                    ? "border-primary bg-primary-soft/60 ring-1 ring-primary-line"
                    : "border-line bg-surface-2 hover:border-primary-line"
                }`}
              >
                <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.className}`}>
                  {meta.label}
                </span>
                <span className="ltr max-w-[16rem] truncate font-mono text-[11px] font-semibold text-fg" title={file.path}>
                  {file.path}
                </span>
                <span className="ltr flex items-center gap-1 font-mono text-[10px]">
                  {file.additions > 0 && <span className="text-success-fg">+{file.additions}</span>}
                  {file.deletions > 0 && <span className="text-danger-fg">-{file.deletions}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Line-by-line Unified Diff Viewer */}
      {showCodeDiff && activeFile && (
        <div className="bg-code-bg text-code-fg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-code-line px-4 py-2" dir="ltr">
            <div className="flex min-w-0 items-center gap-2">
              <Icon name="file" size={13} className="shrink-0 text-code-fg/60" />
              <span className="truncate font-mono text-xs font-semibold text-code-fg">{activeFile.path}</span>
              <span className="font-mono text-[11px] text-emerald-400">+{activeFile.additions}</span>
              <span className="font-mono text-[11px] text-rose-400">-{activeFile.deletions}</span>
            </div>
            {onOpenFile && activeFile.status !== "removed" && (
              <button
                type="button"
                onClick={() => onOpenFile(activeFile.path)}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 font-sans text-[11px] font-semibold text-code-fg transition hover:bg-white/15"
                dir="rtl"
              >
                <Icon name="code" size={12} />
                مشاهده فایل کامل
              </button>
            )}
          </div>

          <div className="scroll-thin max-h-[24rem] overflow-auto" dir="ltr">
            <pre className="min-w-max py-2 text-left font-mono text-[11px] leading-5">
              <code>
                {activeFile.hunks.map((hunk, hIdx) => (
                  <div key={`${hunk.oldStart}-${hunk.newStart}-${hIdx}`} className="mb-1">
                    <div className="bg-white/5 px-3 py-1 text-[10px] text-sky-300/90">
                      @@ -{hunk.oldStart},{hunk.oldCount} +{hunk.newStart},{hunk.newCount} @@
                    </div>
                    {hunk.lines.map((line, lIdx) => {
                      const rowClass =
                        line.type === "add"
                          ? "bg-emerald-500/15 text-emerald-200"
                          : line.type === "del"
                            ? "bg-rose-500/15 text-rose-200"
                            : "text-code-fg/80";
                      const sign = line.type === "add" ? "+" : line.type === "del" ? "-" : " ";
                      return (
                        <span key={`${hIdx}-${lIdx}`} className={`flex ${rowClass}`}>
                          <span className="w-10 shrink-0 select-none pe-2 text-right text-code-fg/35">
                            {line.oldLine ?? ""}
                          </span>
                          <span className="w-10 shrink-0 select-none pe-2 text-right text-code-fg/35">
                            {line.newLine ?? ""}
                          </span>
                          <span className="w-5 shrink-0 select-none text-center font-bold opacity-80">
                            {sign}
                          </span>
                          <span className="pe-6 whitespace-pre">{line.content || " "}</span>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </code>
            </pre>
            {activeFile.truncated && (
              <div className="border-t border-code-line bg-white/5 px-4 py-2 text-center font-sans text-[11px] text-code-fg/75" dir="rtl">
                بخش‌های اول تغییرات نمایش داده شده است؛ برای مشاهدهٔ کامل کد روی «مشاهده فایل کامل» کلیک کنید.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
