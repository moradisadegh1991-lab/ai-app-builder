"use client";

import { useState } from "react";
import { BLUEPRINT_SELECT_EVENT, COMMERCIAL_BLUEPRINTS, type BlueprintKind, type CommercialBlueprint } from "@/lib/blueprints";
import { Icon } from "./ui/Icon";

export function SolutionsGrid() {
  const [filter, setFilter] = useState<"all" | BlueprintKind>("all");

  const items = COMMERCIAL_BLUEPRINTS.filter((bp) => filter === "all" || bp.kind === filter);

  function choose(bp: CommercialBlueprint) {
    window.dispatchEvent(
      new CustomEvent(BLUEPRINT_SELECT_EVENT, {
        detail: { idea: bp.idea, kind: bp.kind, needsCloud: bp.needsCloud },
      }),
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-surface p-1 shadow-xs" role="group" aria-label="فیلتر نوع محصول">
          {[
            { key: "all" as const, label: `همهٔ راهکارها (${COMMERCIAL_BLUEPRINTS.length.toLocaleString("fa-IR")})` },
            { key: "website" as const, label: "وب‌سایت‌های درآمدزا" },
            { key: "app" as const, label: "اپلیکیشن‌های اندروید" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                filter === tab.key
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">
          با کلیک روی هر الگو، متن کامل آن در کادر بالای صفحه قرار می‌گیرد و قابل شخصی‌سازی است.
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((bp) => (
          <article
            key={bp.id}
            className="group relative flex flex-col justify-between rounded-3xl border border-line bg-surface p-6 shadow-xs transition duration-300 hover:-translate-y-1 hover:border-primary-line hover:shadow-card"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary-soft-fg transition group-hover:bg-primary group-hover:text-primary-fg">
                  <Icon name={bp.icon} size={21} />
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="badge badge-brand">{bp.badge}</span>
                  <span className="badge">
                    {bp.kind === "website" ? "وب‌سایت" : "اپ APK"}
                  </span>
                </div>
              </div>

              <h3 className="mt-4 text-lg font-extrabold text-fg">{bp.title}</h3>
              <p className="mt-1.5 text-xs leading-6 text-muted">{bp.subtitle}</p>

              <div className="mt-4 rounded-xl border border-primary-line/60 bg-primary-soft/50 px-3 py-2 text-[11px] font-semibold text-primary-soft-fg">
                مزیت تجاری: {bp.revenueAngle}
              </div>

              <ul className="mt-4 space-y-2 text-xs text-fg-2">
                {bp.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2">
                    <Icon name="check" size={14} className="text-success-fg" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => choose(bp)}
              className="btn-secondary mt-6 w-full justify-between group-hover:border-primary group-hover:text-primary"
            >
              <span>انتخاب و شخصی‌سازی این الگو</span>
              <Icon name="arrow-left" size={15} />
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
