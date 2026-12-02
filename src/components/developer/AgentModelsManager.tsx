"use client";

import { useMemo, useState } from "react";
import type { AgentRole } from "@/lib/agents/contracts";
import type { AgentModelsPayload } from "@/lib/ai/agent-models";
import { Icon } from "@/components/ui/Icon";

const QUICK_MODELS = ["Gemini-2.5-Pro", "Kimi-K2.6", "gpt-5", "gpt-5-mini", "claude-opus-4-6", "claude-sonnet-4-6"];

const SOURCE_LABELS: Record<"override" | "env" | "default", { label: string; cls: string }> = {
  override: { label: "تنظیم دستی پنل", cls: "badge-brand" },
  env: { label: "متغیر محیطی", cls: "badge-info" },
  default: { label: "پیش‌فرض آروان", cls: "" },
};

export function AgentModelsManager({
  initial,
  canEdit,
}: {
  initial: AgentModelsPayload;
  canEdit: boolean;
}) {
  const [config, setConfig] = useState(initial);
  const [drafts, setDrafts] = useState<Record<AgentRole, string>>(() =>
    Object.fromEntries(initial.roles.map((r) => [r.role, r.activeModel])) as Record<AgentRole, string>,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [selectedRoleForCatalog, setSelectedRoleForCatalog] = useState<AgentRole>("architect");

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return q
      ? config.catalog.filter((m) => m.name.toLowerCase().includes(q))
      : config.catalog;
  }, [config.catalog, catalogQuery]);

  const totalStepEstimate = useMemo(() => {
    let total = 0;
    let known = 0;
    for (const r of config.roles) {
      if (r.estimatedStepCostToman !== null) {
        total += r.estimatedStepCostToman;
        known += 1;
      }
    }
    return { total, known };
  }, [config.roles]);

  async function saveAll(overrides: Partial<Record<AgentRole, string | null>>) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/developer/agent-models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ overrides }),
      });
      const json = (await res.json()) as { error?: string; config?: AgentModelsPayload };
      if (!res.ok) throw new Error(json.error ?? "ذخیره تنظیمات مدل‌ها ناموفق بود.");
      if (json.config) {
        setConfig(json.config);
        setDrafts(
          Object.fromEntries(json.config.roles.map((r) => [r.role, r.activeModel])) as Record<AgentRole, string>,
        );
      }
      setNotice({ ok: true, text: "مدل اختصاصی هر ایجنت با موفقیت ذخیره و فعال شد." });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  function resetToArvanDefaults() {
    const empty = Object.fromEntries(config.roles.map((r) => [r.role, null])) as Record<AgentRole, null>;
    void saveAll(empty);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Main Per-Agent Model Configurator */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-fg">مدیریت مدل اختصاصی هر ایجنت (درگاه آروان و چندمدله)</h2>
              <span className={`badge ${config.arvanEnabled ? "badge-success" : "badge-info"}`}>
                {config.arvanEnabled ? "درگاه آروان فعال" : "حالت استاندارد / چندمدله"}
              </span>
            </div>
            <p className="mt-1 text-xs leading-6 text-muted">
              برای هر یک از ۶ ایجنت تخصصی شناسه دقیق مدل (مانند <code dir="ltr">Gemini-2.5-Pro</code> یا{" "}
              <code dir="ltr">Kimi-K2.6</code>) را تعیین کنید. هزینهٔ تخمینی هر مرحله بر اساس ۱۰٬۰۰۰ توکن ورودی و ۳٬۰۰۰
              توکن خروجی از مرجع قیمت آروان ({config.retrievedAt}) نمایش داده می‌شود.
            </p>
          </div>
          <div className="rounded-xl border border-primary-line bg-primary-soft/50 px-3.5 py-2 text-xs">
            <span className="text-muted">برآورد مجموع ۶ ایجنت (سناریوی نمونه): </span>
            <strong className="font-black text-fg">
              {totalStepEstimate.known > 0 ? `${totalStepEstimate.total.toLocaleString("fa-IR")} تومان` : "نامشخص"}
            </strong>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className={`mt-4 rounded-xl border px-4 py-3 text-xs font-semibold ${
              notice.ok
                ? "border-success-line bg-success-soft text-success-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {config.roles.map((item) => {
            const badge = SOURCE_LABELS[item.source];
            return (
              <div key={item.role} className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface-2 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-fg">{item.label}</span>
                    <span className={`badge !text-[10px] ${badge.cls}`}>{badge.label}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span className="font-mono" dir="ltr">
                      role: {item.role}
                    </span>
                    <span>
                      {item.estimatedStepCostToman !== null
                        ? `~${item.estimatedStepCostToman.toLocaleString("fa-IR")} تومان / گام`
                        : "نرخ مرجع ثبت نشده"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="sr-only" htmlFor={`agent-model-${item.role}`}>
                    مدل {item.label}
                  </label>
                  <input
                    id={`agent-model-${item.role}`}
                    dir="ltr"
                    className="input !py-1.5 font-mono text-xs"
                    value={drafts[item.role] ?? ""}
                    disabled={!canEdit || saving}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [item.role]: e.target.value }))}
                    placeholder={item.defaultArvanModel}
                  />
                  {canEdit && (
                    <div className="flex flex-wrap gap-1" dir="ltr">
                      {QUICK_MODELS.slice(0, 4).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={saving}
                          onClick={() => setDrafts((prev) => ({ ...prev, [item.role]: preset }))}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                            drafts[item.role] === preset
                              ? "border-primary bg-primary-soft font-bold text-primary-soft-fg"
                              : "border-line bg-surface text-muted hover:text-fg"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          {canEdit ? (
            <>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={saving}
                onClick={resetToArvanDefaults}
              >
                <Icon name="refresh" size={14} />
                بازگردانی به پیش‌فرض آروان
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={saving}
                onClick={() => void saveAll(drafts)}
              >
                <Icon name="check" size={14} />
                {saving ? "در حال ذخیره…" : "ذخیره و اعمال فوری مدل‌های ۶ ایجنت"}
              </button>
            </>
          ) : (
            <p className="text-xs text-muted">
              تغییر مدل مرکزی ایجنت‌ها ویژه مدیران پلتفرم است؛ برای استفاده با مدل دلخواه خود می‌توانید کلید API شخصی (BYOK) ثبت کنید.
            </p>
          )}
        </div>
      </section>

      {/* Searchable Arvan 76-Model Reference Catalog */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-fg">
              کاتالوگ مرجع {config.catalog.length.toLocaleString("fa-IR")} مدل متنی آروان
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              مبالغ به تومان به‌ازای هر یک میلیون توکن (بروزرسانی کاتالوگ: {config.retrievedAt}) ·{" "}
              <a href={config.arvanSourceUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-primary hover:underline">
                جدول رسمی آروان
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <select
                aria-label="انتخاب نقش برای تخصیص سریع از کاتالوگ"
                className="input !min-h-8 !w-auto !py-1 text-xs"
                value={selectedRoleForCatalog}
                onChange={(e) => setSelectedRoleForCatalog(e.target.value as AgentRole)}
              >
                {config.roles.map((r) => (
                  <option key={r.role} value={r.role}>
                    تخصیص به: {r.label}
                  </option>
                ))}
              </select>
            )}
            <input
              type="search"
              className="input !min-h-8 !py-1 text-xs sm:w-52"
              placeholder="جست‌وجو در مدل‌های آروان…"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="scroll-thin mt-4 max-h-80 overflow-auto rounded-xl border border-line">
          <table className="w-full text-right text-xs">
            <thead className="sticky top-0 bg-surface-2 text-muted">
              <tr className="border-b border-line">
                <th className="p-2.5 font-semibold">مدل</th>
                <th className="p-2.5 font-semibold">ورودی (تومان / 1M)</th>
                <th className="p-2.5 font-semibold">خروجی (تومان / 1M)</th>
                {canEdit && <th className="p-2.5 font-semibold">انتخاب سریع</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredCatalog.map((m) => (
                <tr key={m.name} className="hover:bg-surface-2/60">
                  <td className="p-2.5 font-mono text-[11px] font-semibold text-fg" dir="ltr">
                    {m.name}
                  </td>
                  <td className="p-2.5">{m.inputTomanPerMillion.toLocaleString("fa-IR")}</td>
                  <td className="p-2.5">{m.outputTomanPerMillion.toLocaleString("fa-IR")}</td>
                  {canEdit && (
                    <td className="p-2.5">
                      <button
                        type="button"
                        className="btn-secondary btn-sm !min-h-7 !px-2 !text-[10px]"
                        onClick={() => {
                          const normalized = m.name.replace(/\s+/g, "-");
                          setDrafts((prev) => ({ ...prev, [selectedRoleForCatalog]: normalized }));
                          setNotice({
                            ok: true,
                            text: `مدل ${normalized} در پیش‌نویس «${config.roles.find((r) => r.role === selectedRoleForCatalog)?.label}» قرار گرفت؛ برای اعمال نهایی دکمه «ذخیره» را بزنید.`,
                          });
                        }}
                      >
                        انتخاب
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
