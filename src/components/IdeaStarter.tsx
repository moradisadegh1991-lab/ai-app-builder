"use client";

import { useEffect, useRef, useState } from "react";
import { BLUEPRINT_SELECT_EVENT, COMMERCIAL_BLUEPRINTS, type BlueprintKind } from "@/lib/blueprints";
import { IDEA_DRAFT_KEY } from "@/lib/idea-draft";
import { Icon } from "./ui/Icon";

export function IdeaStarter({ focusLogin = false }: { focusLogin?: boolean }) {
  const [idea, setIdea] = useState("");
  const [kind, setKind] = useState<BlueprintKind>("website");
  const [error, setError] = useState("");
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!focusLogin) return;
    document.getElementById("login")?.scrollIntoView({ behavior: "instant", block: "start" });
    document.querySelector<HTMLElement>("#login a, #login input")?.focus({ preventScroll: true });
  }, [focusLogin]);

  function saveDraft(value: string) {
    try {
      sessionStorage.setItem(IDEA_DRAFT_KEY, value);
      setStorageUnavailable(false);
    } catch {
      setStorageUnavailable(true);
    }
  }

  useEffect(() => {
    const onSelect = (event: Event) => {
      const detail = (event as CustomEvent<{ idea: string; kind: BlueprintKind }>).detail;
      if (!detail?.idea) return;
      setKind(detail.kind);
      setIdea(detail.idea);
      setError("");
      saveDraft(detail.idea);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      field.current?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "center" });
      setTimeout(() => field.current?.focus({ preventScroll: true }), 180);
    };
    window.addEventListener(BLUEPRINT_SELECT_EVENT, onSelect);
    return () => window.removeEventListener(BLUEPRINT_SELECT_EVENT, onSelect);
  }, []);

  function start(event: React.FormEvent) {
    event.preventDefault();
    const clean = idea.trim();
    if (clean.length < 15) {
      setError("ایده‌ات را کمی بیشتر توضیح بده؛ حداقل ۱۵ کاراکتر.");
      field.current?.focus();
      return;
    }
    const prefixed =
      kind === "app" && !/اپلیکیشن|\bاپ\b|اندروید|موبایل/.test(clean)
        ? `اپلیکیشن موبایل اندروید: ${clean}`
        : clean;
    saveDraft(prefixed);
    setError("");
    document
      .getElementById("login")
      ?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        block: "start",
      });
    document.querySelector<HTMLElement>("#login a, #login input")?.focus({ preventScroll: true });
  }

  return (
    <div className="idea-starter">
      <form onSubmit={start} className="idea-composer">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 p-1" role="group" aria-label="نوع خروجی">
            <button
              type="button"
              aria-pressed={kind === "website"}
              onClick={() => setKind("website")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                kind === "website"
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              <Icon name="globe" size={14} />
              وب‌سایت آنلاین
            </button>
            <button
              type="button"
              aria-pressed={kind === "app"}
              onClick={() => setKind("app")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                kind === "app"
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              <Icon name="smartphone" size={14} />
              اپلیکیشن اندروید (APK)
            </button>
          </div>
          <span className="text-[11px] font-medium text-muted">
            {idea.trim().length > 0
              ? `${idea.trim().length.toLocaleString("fa-IR")} کاراکتر آمادهٔ تحلیل`
              : "تبدیل ایده به محصول واقعی بدون کدنویسی"}
          </span>
        </div>

        <label htmlFor="starting-idea" className="sr-only">
          چه چیزی می‌خواهی بسازی؟
        </label>
        <textarea
          id="starting-idea"
          ref={field}
          value={idea}
          maxLength={5000}
          rows={3}
          onChange={(e) => {
            setIdea(e.target.value);
            setError("");
          }}
          onBlur={() => {
            if (idea.trim()) saveDraft(idea.trim());
          }}
          placeholder={
            kind === "website"
              ? "مثلاً: یک فروشگاه آنلاین برای فروش قهوه تخصصی با دسته‌بندی، سبد خرید، قیمت تومانی و پیگیری سفارش…"
              : "مثلاً: یک اپلیکیشن اندروید برای ثبت بازدیدهای روزانه و چک‌لیست تعمیرات با کارکرد آفلاین و گزارش پیشرفت…"
          }
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "starting-idea-error" : "starting-idea-hint"}
        />
        <div className="composer-footer">
          <span id="starting-idea-hint" className="composer-hint">
            <Icon name="sparkles" size={15} className="text-primary" /> تیم ۶ ایجنت، معماری تا کد را می‌سازد
          </span>
          <button type="submit" className="btn-primary">
            <span>ساخت نسخهٔ اول</span>
            <Icon name="arrow-left" size={17} />
          </button>
        </div>
      </form>
      {error && (
        <p id="starting-idea-error" role="alert" className="mt-3 text-sm text-danger-fg">
          {error}
        </p>
      )}
      <div className="idea-suggestions" aria-label="الگوهای آماده پول‌ساز">
        <span>الگوهای آماده:</span>
        {COMMERCIAL_BLUEPRINTS.slice(0, 4).map((example) => (
          <button
            key={example.id}
            type="button"
            onClick={() => {
              setKind(example.kind);
              setIdea(example.idea);
              saveDraft(example.idea);
              setError("");
              field.current?.focus();
            }}
          >
            <Icon name={example.icon} size={14} />
            {example.title}
            <Icon name="plus" size={12} />
          </button>
        ))}
      </div>
      <p className="starter-note">
        <Icon name="lock" size={12} />
        {storageUnavailable
          ? "ذخیره در مرورگر در دسترس نیست؛ ایده‌ات را کپی کن و پس از ورود ادامه بده."
          : "بدون نیاز به کارت بانکی برای شروع؛ ایده‌ات در مرورگر ذخیره می‌شود و مستقیم وارد استودیو می‌شوی."}
      </p>
    </div>
  );
}
