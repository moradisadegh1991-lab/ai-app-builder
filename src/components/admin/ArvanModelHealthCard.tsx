"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { pickLang } from "@/lib/i18n";
import type { ArvanCatalogSyncSnapshot } from "@/lib/ai/arvan-catalog-sync";
import type { ModelCooldownEntry } from "@/lib/ai/model-circuit-breaker";

export interface ArvanModelHealthProps {
  initialHealth: {
    cooldowns: ModelCooldownEntry[];
    catalog: ArvanCatalogSyncSnapshot;
  };
}

export function ArvanModelHealthCard({ initialHealth }: ArvanModelHealthProps) {
  const { lang } = useLanguage();
  const [health, setHealth] = useState(initialHealth);
  const [busy, setBusy] = useState<"sync" | "clear" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const cooldownMap = new Map(health.cooldowns.map((c) => [c.model.toLowerCase(), c]));
  const missingSet = new Set(health.catalog.missingModels.map((m) => m.toLowerCase()));
  const availableSet = new Set(health.catalog.availableModels.map((m) => m.toLowerCase()));

  async function runAction(action: "syncCatalog" | "clearCooldown", model?: string) {
    setBusy(action === "syncCatalog" ? "sync" : "clear");
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/ai-pricing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(model ? { action, model } : { action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setFeedback(
          data.error ??
            pickLang(lang, "خطا در به‌روزرسانی وضعیت مدل‌ها.", "تعذر تحديث حالة النماذج.", "Failed to update model health."),
        );
        return;
      }
      if (data.arvanModelHealth) {
        setHealth(data.arvanModelHealth);
      }
      setFeedback(
        action === "syncCatalog"
          ? pickLang(
              lang,
              "کاتالوگ مدل‌های پلتفرم با موفقیت همگام‌سازی شد (۰ توکن).",
              "تمت مزامنة كتالوج النماذج بنجاح (٠ رمز).",
              "Model catalog synced successfully (0 tokens).",
            )
          : pickLang(
              lang,
              "وضعیت Cooldown پاک شد.",
              "تم مسح حالة التهدئة بنجاح.",
              "Cooldown state cleared.",
            ),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-fg">
            {pickLang(
              lang,
              "پایش سلامت و کاتالوگ مدل‌های هوش مصنوعی",
              "صحة النماذج ومزامنة الكتالوج",
              "AI Model Health & Catalog Sync",
            )}
          </h2>
          <p className="mt-1 text-xs leading-6 text-muted">
            {pickLang(
              lang,
              "وضعیت لحظه‌ای مدارقطع‌کن (Cooldown) و همگام‌سازی رایگان فهرست مدل‌های در دسترس.",
              "الحالة الفورية لقاطع الدائرة (Cooldown) ومزامنة قائمة النماذج المتاحة مجاناً.",
              "Live circuit-breaker cooldown state and zero-token model catalog availability check.",
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void runAction("syncCatalog")}
            className="btn-secondary text-xs"
          >
            {busy === "sync"
              ? pickLang(lang, "در حال همگام‌سازی...", "جارٍ المزامنة...", "Syncing...")
              : pickLang(lang, "همگام‌سازی کاتالوگ (رایگان)", "مزامنة الكتالوج (مجاني)", "Sync Catalog (Free)")}
          </button>
          {health.cooldowns.length > 0 && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runAction("clearCooldown")}
              className="btn-secondary text-xs"
            >
              {busy === "clear"
                ? pickLang(lang, "در حال پاک‌سازی...", "جارٍ المسح...", "Clearing...")
                : pickLang(lang, "ریست همهٔ Cooldownها", "إعادة ضبط جميع التهدئات", "Clear All Cooldowns")}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted">
        <span>
          {pickLang(lang, "وضعیت کاتالوگ:", "حالة الكتالوج:", "Catalog status:")}{" "}
          <strong className="text-fg">{health.catalog.source}</strong>
        </span>
        {health.catalog.totalGatewayModels > 0 && (
          <span>
            {pickLang(lang, "کل مدل‌های درگاه:", "إجمالي نماذج البوابة:", "Gateway models:")}{" "}
            <strong className="text-fg">{health.catalog.totalGatewayModels}</strong>
          </span>
        )}
        {health.catalog.checkedAt && (
          <span dir="ltr" className="font-mono">
            {health.catalog.checkedAt.slice(0, 19).replace("T", " ")} UTC
          </span>
        )}
        {health.catalog.error && (
          <span className="text-red-600 dark:text-red-400" dir="ltr">
            {health.catalog.error}
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {health.catalog.trackedModels.map((model) => {
          const key = model.toLowerCase();
          const cd = cooldownMap.get(key);
          const missing = missingSet.has(key);
          const available = availableSet.has(key);
          const statusTone = cd
            ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            : missing
              ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
              : available
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-line bg-surface-muted text-muted";

          const statusLabel = cd
            ? pickLang(
                lang,
                `Cooldown (HTTP ${cd.status})`,
                `تهدئة (HTTP ${cd.status})`,
                `Cooldown (HTTP ${cd.status})`,
              )
            : missing
              ? pickLang(lang, "غایب در کاتالوگ /v1/models", "غير موجود في /v1/models", "Missing from /v1/models")
              : available
                ? pickLang(lang, "سالم و در دسترس", "سليم ومتاح", "Healthy & Listed")
                : pickLang(lang, "بررسی‌نشده", "غير مفحوص", "Unchecked");

          return (
            <div
              key={model}
              className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold text-fg" dir="ltr">
                  {model}
                </p>
                {cd && (
                  <p className="mt-0.5 text-[11px] text-muted" dir="ltr">
                    until {new Date(cd.cooldownUntil).toISOString().slice(11, 19)} UTC
                  </p>
                )}
              </div>
              <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusTone}`}>
                {statusLabel}
              </span>
            </div>
          );
        })}
      </div>

      {feedback && <p className="mt-3 text-xs text-muted">{feedback}</p>}
    </section>
  );
}
