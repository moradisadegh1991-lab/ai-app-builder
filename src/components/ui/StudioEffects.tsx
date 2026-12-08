"use client";

import type { ReactNode } from "react";
import { useCallback, useRef } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { pickLang } from "@/lib/i18n";
import { Icon, type IconName } from "./Icon";

/**
 * Interactive cursor-tracked spotlight glass card.
 * Updates CSS variables (--mx, --my) without triggering React re-renders (60fps GPU-friendly).
 */
export function SpotlightCard({
  children,
  className = "",
  beam = false,
  as = "div",
  ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  beam?: boolean;
  as?: "div" | "section" | "article";
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || event.pointerType === "touch") return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${Math.round(event.clientX - rect.left)}px`);
    el.style.setProperty("--my", `${Math.round(event.clientY - rect.top)}px`);
  }, []);

  const combinedClass = `spotlight-card ${beam ? "beam-surface beam-active" : ""} ${className}`.trim();

  if (as === "section") {
    return (
      <section
        ref={ref as React.RefObject<HTMLElement>}
        aria-label={ariaLabel}
        onPointerMove={handlePointerMove}
        className={combinedClass}
      >
        {children}
      </section>
    );
  }
  if (as === "article") {
    return (
      <article
        ref={ref as React.RefObject<HTMLElement>}
        aria-label={ariaLabel}
        onPointerMove={handlePointerMove}
        className={combinedClass}
      >
        {children}
      </article>
    );
  }
  return (
    <div ref={ref} aria-label={ariaLabel} onPointerMove={handlePointerMove} className={combinedClass}>
      {children}
    </div>
  );
}

/**
 * Ambient living aurora + architectural dot-grid backdrop for studio hero containers.
 */
export function StudioAuraCanvas({ className = "" }: { className?: string }) {
  return (
    <div className={`studio-aura-canvas pointer-events-none ${className}`} aria-hidden="true">
      <div className="studio-dot-grid" />
      <div className="studio-orb studio-orb-emerald" />
      <div className="studio-orb studio-orb-teal" />
      <div className="studio-orb studio-orb-gold" />
    </div>
  );
}

export interface JourneyStepItem {
  id: string;
  label: string;
  icon: IconName;
  state: "done" | "current" | "active" | "upcoming" | "error";
  disabled?: boolean;
}

/**
 * Interactive 4-stage visual stepper with animated progress connectors.
 */
export function StepJourneyStrip({
  steps,
  onSelect,
  ariaLabel,
}: {
  steps: JourneyStepItem[];
  onSelect?: (id: string) => void;
  ariaLabel?: string;
}) {
  const { lang } = useLanguage();
  const resolvedAriaLabel =
    ariaLabel ?? pickLang(lang, "مراحل ساخت محصول", "مراحل بناء المنتج", "Product build steps");
  return (
    <ol className="journey-strip" aria-label={resolvedAriaLabel}>
      {steps.map((step, idx) => {
        const isDone = step.state === "done";
        const isLive = step.state === "active" || step.state === "current";
        const isError = step.state === "error";
        return (
          <li key={step.id} className="journey-step-item">
            <button
              type="button"
              disabled={step.disabled || !onSelect}
              onClick={() => onSelect?.(step.id)}
              className={`journey-pill ${
                isDone
                  ? "journey-pill-done"
                  : isError
                    ? "journey-pill-error"
                    : isLive
                      ? "journey-pill-live"
                      : "journey-pill-upcoming"
              }`}
            >
              <span className="journey-pill-dot">
                {isDone ? (
                  <Icon name="check" size={12} />
                ) : (
                  <Icon name={step.icon} size={12} />
                )}
              </span>
              <span className="truncate">{step.label}</span>
            </button>
            {idx < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`journey-connector ${
                  isDone ? "journey-connector-done" : isLive ? "journey-connector-live" : ""
                }`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
