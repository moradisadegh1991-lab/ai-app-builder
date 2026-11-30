"use client";

import { useState } from "react";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";
import type { NextAction, SectionId } from "./model";

const QUICK_EDIT_IDEAS = [
  "ظاهر برنامه خلوت‌تر و مدرن‌تر شود",
  "فونت‌ها و دکمه‌ها خواناتر و بزرگ‌تر شوند",
  "امکان جست‌وجو به صفحهٔ اصلی اضافه کن",
  "چند دادهٔ نمونه واقعی به فارسی اضافه کن",
];

/** "Edit with AI": describe a change in plain words; only the needed files are rewritten and a new build starts. */
function EditWithAi({ disabled, onEdit }: { disabled: boolean; onEdit: (instruction: string) => Promise<boolean> }) {
  const [instruction, setInstruction] = useState("");
  const ready = instruction.trim().length >= 5;

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (ready && (await onEdit(instruction))) setInstruction("");
      }}
    >
      <label htmlFor="ai-edit" className="text-sm font-semibold text-fg">
        گفت‌وگو با تیم ساخت برای تغییر برنامه
      </label>
      <p className="text-xs leading-6 text-muted">
        بدون نیاز به کدنویسی، به فارسی ساده بنویسید چه چیزی عوض شود؛ تیم فقط بخش‌های لازم را ویرایش و آزمایش می‌کند.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {QUICK_EDIT_IDEAS.map((idea) => (
          <button
            key={idea}
            type="button"
            disabled={disabled}
            onClick={() =>
              setInstruction((cur) => (cur.includes(idea) ? cur : cur.trim() ? `${cur.trim()}؛ ${idea}` : idea))
            }
            className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-fg-2 transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
          >
            + {idea}
          </button>
        ))}
      </div>
      <textarea
        id="ai-edit"
        className="input min-h-24 resize-y text-sm leading-7"
        placeholder="مثلاً: رنگ دکمه‌ها را سبز کن یا یک صفحهٔ سؤالات متداول اضافه کن…"
        value={instruction}
        maxLength={3000}
        onChange={(event) => setInstruction(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit();
        }}
        disabled={disabled}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-faint">
          <span dir="ltr" className="inline-flex items-center gap-1">
            <kbd className="kbd">Ctrl</kbd>+<kbd className="kbd">Enter</kbd>
          </span>
        </span>
        <button type="submit" className="btn-primary btn-sm" disabled={disabled || !ready}>
          <Icon name="sparkles" size={14} />
          اعمال تغییر با تیم هوشمند
        </button>
      </div>
    </form>
  );
}

/**
 * The assistant column: what is happening now, what to do next, the AI's notes
 * about the latest generation, and plain-language chat edits.
 */
export function ActivityPanel({
  project,
  busyMessage,
  next,
  activeSection,
  onNavigate,
  canEdit,
  editDisabled,
  onEdit,
}: {
  project: ProjectView;
  busyMessage: string | null;
  next: NextAction;
  /** The section on screen: a running operation shown there is not repeated in full here. */
  activeSection: SectionId;
  onNavigate: (id: SectionId) => void;
  canEdit: boolean;
  editDisabled: boolean;
  onEdit: (instruction: string) => Promise<boolean>;
}) {
  const generation = project.generation;
  const warnings = generation?.warnings ?? [];

  return (
    <aside aria-label="دستیار و راهنمای قدم‌به‌قدم" className="flex flex-col gap-4">
      <div className="panel overflow-hidden shadow-xs">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Icon name="activity" size={16} className="text-primary" />
          <h2 className="text-sm font-bold text-fg">راهنمای قدم بعدی</h2>
        </div>

        <div className="flex flex-col gap-3 p-4" aria-live="polite">
          {busyMessage ? (
            <div role="status" className="alert alert-brand">
              <span className="spinner mt-1" aria-hidden="true" />
              <span className="text-sm">{busyMessage}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(next.section)}
              className="group flex items-start gap-3 rounded-xl border border-primary-line bg-primary-soft/40 p-3 text-start transition hover:bg-primary-soft"
            >
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                  next.running ? "bg-info-soft text-info-fg" : "bg-primary text-primary-fg"
                }`}
              >
                {next.running ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow-left" size={16} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold text-primary-soft-fg">
                  {next.running ? "در حال انجام" : "پیشنهاد بعدی برای شما"}
                </span>
                <span className="block text-sm font-bold text-fg group-hover:text-primary">{next.title}</span>
                {!(next.running && next.section === activeSection) && (
                  <span className="mt-0.5 block text-xs leading-6 text-muted">{next.description}</span>
                )}
              </span>
            </button>
          )}

          {generation && (generation.notes || warnings.length > 0) && (
            <div className="rounded-xl border border-line p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                <span className="shrink-0">وضعیت آخرین نسخه</span>
                <span className="ltr min-w-0 truncate font-mono" title={generation.model}>
                  {generation.model}
                </span>
              </div>
              {generation.notes && <p className="text-xs leading-6 text-fg-2">نتیجهٔ ساخت و بررسی تیم ثبت شده است.</p>}
              {warnings.length > 0 && (
                <p className="mt-2 text-xs leading-5 text-muted">نکات بررسی کیفیت برای پیگیری تیم ثبت شده‌اند.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {canEdit && (
        <div className="panel p-4 shadow-xs">
          <EditWithAi disabled={editDisabled} onEdit={onEdit} />
        </div>
      )}
    </aside>
  );
}
