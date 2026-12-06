"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { IDEA_DRAFT_KEY, IDEA_DRAFT_PRODUCT_KEY } from "@/lib/idea-draft";
import {
  SHOWCASE_CATEGORIES,
  type ShowcaseCategoryFilter,
  type ShowcaseItem,
} from "@/lib/showcase-shared";
import { api } from "./api";
import { Icon } from "./ui/Icon";

/**
 * Interactive Public Showcase Gallery & 1-Click Social Remix ("شبیه این بساز", P3-4):
 * Visitors can browse live products built with Idea2App AI, interact with them in an isolated
 * preview modal (mobile/desktop), and remix any project into their own workspace with 1 click.
 */
export function ShowcaseGallery({
  initialItems,
  signedIn,
}: {
  initialItems: ShowcaseItem[];
  signedIn: boolean;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<ShowcaseCategoryFilter>("all");
  const [kindFilter, setKindFilter] = useState<"all" | "website" | "app">("all");
  const [query, setQuery] = useState("");
  const [previewItem, setPreviewItem] = useState<ShowcaseItem | null>(null);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [remixingKey, setRemixingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewItem(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewItem]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialItems.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.tagline} ${item.features.join(" ")} ${item.screens.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialItems, category, kindFilter, query]);

  async function handleRemix(item: ShowcaseItem) {
    if (remixingKey) return;
    setError(null);

    if (!signedIn) {
      try {
        sessionStorage.setItem(IDEA_DRAFT_KEY, item.ideaPrompt);
        sessionStorage.setItem(IDEA_DRAFT_PRODUCT_KEY, item.kind === "app" ? "app" : "website");
      } catch {
        // storage unavailable
      }
      router.push(`/?remix=${encodeURIComponent(item.sourceId)}#login`);
      return;
    }

    setRemixingKey(item.key);
    try {
      const res = await api<{ id: string; redirectUrl: string }>("/api/showcase/remix", {
        method: "POST",
        body: JSON.stringify({
          sourceType: item.sourceType,
          sourceId: item.sourceId,
        }),
      });
      router.push(res.redirectUrl || `/projects/${res.id}`);
    } catch (err) {
      setError((err as Error).message);
      setRemixingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="دسته‌بندی نمونه‌کارها">
          {SHOWCASE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              onClick={() => setCategory(cat.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                category === cat.id
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "border border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-primary"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="inline-flex rounded-xl border border-line bg-surface-2 p-0.5 text-xs">
            {(
              [
                { id: "all", label: "همه" },
                { id: "website", label: "وب‌سایت" },
                { id: "app", label: "اپ اندروید" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKindFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  kindFilter === opt.id ? "bg-surface text-fg shadow-xs" : "text-muted hover:text-fg"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-52">
            <Icon
              name="search"
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جست‌وجو در نمونه‌کارها…"
              aria-label="جست‌وجو در نمونه‌کارها"
              className="input !py-1.5 !ps-9 text-xs"
            />
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="alert alert-danger text-xs">
          <Icon name="alert-circle" className="mt-0.5 shrink-0" size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Showcase Grid */}
      {filtered.length === 0 ? (
        <div className="empty-state rounded-3xl border border-line bg-surface py-12">
          <span className="empty-state-icon">
            <Icon name="search" />
          </span>
          <p className="text-sm font-bold text-fg">نمونه‌کاری با این فیلتر پیدا نشد.</p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setKindFilter("all");
              setQuery("");
            }}
            className="btn-secondary btn-sm mt-2"
          >
            نمایش همه نمونه‌کارها
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const isRemixing = remixingKey === item.key;
            return (
              <article
                key={item.key}
                className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary-line hover:shadow-card"
              >
                {/* Branded visual preview header */}
                <div
                  className="relative flex flex-col justify-between gap-3 px-5 pb-4 pt-5"
                  style={{
                    background: `linear-gradient(135deg, ${item.primaryColor}18 0%, ${item.primaryColor}08 100%)`,
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`badge !py-0.5 !text-[10px] ${
                        item.sourceType === "community" ? "badge-success" : "badge-brand"
                      }`}
                    >
                      {item.badge}
                    </span>
                    <span className="badge !py-0.5 !text-[10px]">
                      <Icon name={item.kind === "app" ? "smartphone" : "globe"} size={11} />
                      {item.kind === "app" ? "اپ اندروید" : "وب‌سایت"}
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    <span
                      className="grid size-11 shrink-0 place-items-center rounded-2xl text-base font-black text-white shadow-xs"
                      style={{ backgroundColor: item.primaryColor }}
                    >
                      {item.title.slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-extrabold text-fg group-hover:text-primary">
                        {item.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-fg-2">
                        {item.tagline}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Highlights & screens */}
                <div className="flex flex-1 flex-col gap-3 p-5">
                  {item.features.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-fg-2">
                      {item.features.slice(0, 3).map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <Icon name="check" size={13} className="mt-0.5 shrink-0 text-success-fg" />
                          <span className="line-clamp-1">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {item.screens.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.screens.slice(0, 3).map((scr) => (
                        <span
                          key={scr}
                          className="rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-muted"
                        >
                          {scr}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Footer meta */}
                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
                    <span className="truncate">توسط {item.creatorLabel}</span>
                    <div className="flex items-center gap-2.5">
                      {item.viewsCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Icon name="eye" size={12} />
                          {item.viewsCount.toLocaleString("fa-IR")}
                        </span>
                      )}
                      {item.remixCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-primary">
                          <Icon name="sparkles" size={12} />
                          {item.remixCount.toLocaleString("fa-IR")} ریمیکس
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setViewport(item.kind === "app" ? "mobile" : "desktop");
                        setPreviewItem(item);
                      }}
                      className="btn-secondary btn-sm flex-1 justify-center text-xs"
                    >
                      <Icon name="eye" size={14} />
                      پیش‌نمایش زنده
                    </button>
                    <button
                      type="button"
                      disabled={remixingKey !== null}
                      onClick={() => void handleRemix(item)}
                      className="btn-primary btn-sm flex-1 justify-center text-xs"
                    >
                      {isRemixing ? (
                        <span className="spinner !size-3.5" aria-hidden="true" />
                      ) : (
                        <Icon name="sparkles" size={14} />
                      )}
                      {isRemixing ? "در حال ساخت…" : "شبیه این بساز"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Interactive Sandboxed Live Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`پیش‌نمایش زنده ${previewItem.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewItem(null);
          }}
        >
          <div className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-pop">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line bg-surface-2 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-sm font-extrabold text-fg">{previewItem.title}</h3>
                  <span className="badge !py-0 !text-[10px]">{previewItem.badge}</span>
                </div>
                <p className="truncate text-[11px] text-muted">{previewItem.tagline}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewport("desktop")}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      viewport === "desktop" ? "bg-primary text-primary-fg" : "text-muted"
                    }`}
                  >
                    دسکتاپ
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport("mobile")}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      viewport === "mobile" ? "bg-primary text-primary-fg" : "text-muted"
                    }`}
                  >
                    موبایل
                  </button>
                </div>

                <a
                  href={previewItem.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary btn-sm !min-h-8 text-xs"
                >
                  <Icon name="external" size={13} />
                  تب جدید
                </a>

                <button
                  type="button"
                  disabled={remixingKey !== null}
                  onClick={() => void handleRemix(previewItem)}
                  className="btn-primary btn-sm !min-h-8 text-xs"
                >
                  <Icon name="sparkles" size={13} />
                  شبیه این بساز
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="بستن پیش‌نمایش"
                  className="btn-ghost btn-sm !min-h-8 !px-2"
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-surface-3/60 p-3">
              <iframe
                title={`پیش‌نمایش ${previewItem.title}`}
                src={previewItem.previewUrl}
                sandbox="allow-scripts allow-forms"
                className={`h-full rounded-2xl border border-line bg-white shadow-card transition-all ${
                  viewport === "mobile" ? "w-[390px] max-w-full" : "w-full"
                }`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
