"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { pickLang } from "@/lib/i18n";
import { Icon } from "../ui/Icon";
import type { SectionId, WorkspaceSection } from "./model";
import { StepMarker } from "./parts";

/**
 * Section navigation: a vertical list on large screens, and a spacious wrapping grid on mobile
 * (no second horizontal scroller, comfortable 44px touch targets).
 * Uses ordinary navigation buttons with aria-current="true" so Tab/Enter/Space work natively.
 */
export function WorkspaceNav({
  sections,
  active,
  onSelect,
  variant,
}: {
  sections: WorkspaceSection[];
  active: SectionId;
  onSelect: (id: SectionId) => void;
  variant: "sidebar" | "tabs";
}) {
  const { lang } = useLanguage();
  const navAriaLabel = pickLang(lang, "بخش‌های پروژه", "أقسام المشروع", "Project sections");

  if (variant === "sidebar") {
    return (
      <nav aria-label={navAriaLabel} className="workspace-sidebar-nav">
        <p className="eyebrow px-3 pb-3 pt-2">
          {pickLang(lang, "مسیر ساخت پروژه", "مسار بناء المشروع", "Build journey")}
        </p>
        <ul className="flex flex-col gap-1">
          {sections.map((section, index) => {
            const selected = section.id === active;
            return (
              <li key={section.id}>
                <button
                  type="button"
                  onClick={() => onSelect(section.id)}
                  aria-current={selected ? "true" : undefined}
                  className={`workspace-nav-button flex w-full items-center gap-3 rounded-lg border border-transparent px-3 py-3 text-start transition ${
                    selected ? "border-primary-line bg-primary-soft" : "hover:bg-surface-3"
                  }`}
                >
                  {section.id === "overview" || section.id === "preview" ? (
                    <span className={`grid size-6 place-items-center ${selected ? "text-primary" : "text-muted"}`}>
                      <Icon name={section.icon} size={17} />
                    </span>
                  ) : (
                    <StepMarker state={section.state} number={index} />
                  )}
                  <span className="min-w-0">
                    <span className={`block truncate text-sm font-semibold ${selected ? "text-fg" : "text-fg-2"}`}>
                      {section.label}
                    </span>
                    <span className="block truncate text-xs text-muted">{section.hint}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={navAriaLabel} className="lg:hidden">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {sections.map((section, index) => {
          const selected = section.id === active;
          return (
            <li key={section.id} className="min-w-0">
              <button
                type="button"
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(section.id)}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-start transition ${
                  selected
                    ? "border-primary bg-primary-soft text-primary-soft-fg shadow-xs"
                    : "border-line bg-surface text-fg-2 hover:border-line-strong hover:bg-surface-2"
                }`}
              >
                {section.id === "overview" || section.id === "preview" ? (
                  <span className={`grid size-6 shrink-0 place-items-center ${selected ? "text-primary" : "text-muted"}`}>
                    <Icon name={section.icon} size={16} />
                  </span>
                ) : (
                  <StepMarker state={section.state} number={index} />
                )}
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-xs font-bold ${selected ? "text-fg" : "text-fg-2"}`}>
                    {section.label}
                  </span>
                  <span className="block truncate text-[11px] text-muted">{section.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
