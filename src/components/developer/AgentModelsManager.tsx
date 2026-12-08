"use client";

import { useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import type { AgentRole } from "@/lib/agents/contracts";
import type { AgentModelsPayload } from "@/lib/ai/agent-models";
import {
  agentRoleLabel,
  formatLocalizedNumber,
  formatLocalizedToman,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";

const QUICK_MODELS = ["Gemini-2.5-Pro", "Kimi-K2.6", "gpt-5", "gpt-5-mini", "claude-opus-4-6", "claude-sonnet-4-6"];

function sourceBadge(source: "override" | "env" | "default", lang: AppLanguage): { label: string; cls: string } {
  if (source === "override") {
    return { label: pickLang(lang, "تنظیم دستی پنل", "تخصيص يدوي", "Panel Override"), cls: "badge-brand" };
  }
  if (source === "env") {
    return { label: pickLang(lang, "متغیر محیطی", "متغير بيئة", "Env Variable"), cls: "badge-info" };
  }
  return { label: pickLang(lang, "پیش‌فرض آروان", "افتراضي Arvan", "Arvan Default"), cls: "" };
}

export function AgentModelsManager({
  initial,
  canEdit,
}: {
  initial: AgentModelsPayload;
  canEdit: boolean;
}) {
  const { lang } = useLanguage();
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
      if (!res.ok) {
        throw new Error(
          json.error ??
            pickLang(
              lang,
              "ذخیره تنظیمات مدل‌ها ناموفق بود.",
              "تعذّر حفظ إعدادات النماذج.",
              "Failed to save agent model overrides.",
            ),
        );
      }
      if (json.config) {
        setConfig(json.config);
        setDrafts(
          Object.fromEntries(json.config.roles.map((r) => [r.role, r.activeModel])) as Record<AgentRole, string>,
        );
      }
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          "مدل اختصاصی هر ایجنت با موفقیت ذخیره و فعال شد.",
          "تم حفظ وتفعيل النموذج المخصّص لكل وكيل بنجاح.",
          "Per-agent model configuration saved and activated.",
        ),
      });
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
              <h2 className="text-base font-extrabold text-fg">
                {pickLang(
                  lang,
                  "مدیریت مدل اختصاصی هر ایجنت (درگاه آروان و چندمدله)",
                  "إدارة النموذج المخصّص لكل وكيل (بوابة Arvan ومتعدّد النماذج)",
                  "Per-Agent Model Configuration (Arvan & Multi-Model)",
                )}
              </h2>
              <span className={`badge ${config.arvanEnabled ? "badge-success" : "badge-info"}`}>
                {config.arvanEnabled
                  ? pickLang(lang, "درگاه آروان فعال", "بوابة Arvan نشطة", "Arvan Gateway Active")
                  : pickLang(lang, "حالت استاندارد / چندمدله", "الوضع القياسي / متعدّد النماذج", "Standard / Multi-Model")}
              </span>
            </div>
            <p className="mt-1 text-xs leading-6 text-muted">
              {pickLang(
                lang,
                "برای هر یک از ۶ ایجنت تخصصی شناسه دقیق مدل (مانند ",
                "حدّد المعرّف الدقيق للنموذج لكل وكيل من الوكلاء الستة (مثل ",
                "Set the exact model identifier for each of the 6 specialized agents (e.g. ",
              )}
              <code dir="ltr">Gemini-2.5-Pro</code>
              {pickLang(lang, " یا ", " أو ", " or ")}
              <code dir="ltr">Kimi-K2.6</code>
              {pickLang(
                lang,
                `). هزینهٔ تخمینی هر مرحله بر اساس ۱۰٬۰۰۰ توکن ورودی و ۳٬۰۰۰ توکن خروجی از مرجع قیمت آروان (${config.retrievedAt}) نمایش داده می‌شود.`,
                `). تُعرض التكلفة التقديرية لكل خطوة بناءً على ١٠٬٠٠٠ رمز إدخال و٣٬٠٠٠ رمز إخراج من مرجع أسعار Arvan (${config.retrievedAt}).`,
                `). Estimated step cost is based on 10,000 input + 3,000 output tokens from the Arvan reference catalog (${config.retrievedAt}).`,
              )}
            </p>
          </div>
          <div className="rounded-xl border border-primary-line bg-primary-soft/50 px-3.5 py-2 text-xs">
            <span className="text-muted">
              {pickLang(
                lang,
                "برآورد مجموع ۶ ایجنت (سناریوی نمونه): ",
                "تقدير إجمالي ٦ وكلاء (مثال): ",
                "Est. total for 6 agents (sample): ",
              )}
            </span>
            <strong className="font-black text-fg">
              {totalStepEstimate.known > 0
                ? formatLocalizedToman(totalStepEstimate.total, lang)
                : pickLang(lang, "نامشخص", "غير محدد", "Unknown")}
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
            const badge = sourceBadge(item.source, lang);
            const roleName = agentRoleLabel(item.role, lang);
            return (
              <div key={item.role} className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface-2 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-fg">{roleName}</span>
                    <span className={`badge !text-[10px] ${badge.cls}`}>{badge.label}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span className="font-mono" dir="ltr">
                      role: {item.role}
                    </span>
                    <span>
                      {item.estimatedStepCostToman !== null
                        ? pickLang(
                            lang,
                            `~${formatLocalizedToman(item.estimatedStepCostToman, lang)} / گام`,
                            `~${formatLocalizedToman(item.estimatedStepCostToman, lang)} / خطوة`,
                            `~${formatLocalizedToman(item.estimatedStepCostToman, lang)} / step`,
                          )
                        : pickLang(lang, "نرخ مرجع ثبت نشده", "لا يوجد سعر مرجعي", "No reference rate")}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="sr-only" htmlFor={`agent-model-${item.role}`}>
                    {pickLang(lang, `مدل ${roleName}`, `نموذج ${roleName}`, `Model for ${roleName}`)}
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
                {pickLang(lang, "بازگردانی به پیش‌فرض آروان", "استعادة افتراضيات Arvan", "Reset to Arvan Defaults")}
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={saving}
                onClick={() => void saveAll(drafts)}
              >
                <Icon name="check" size={14} />
                {saving
                  ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
                  : pickLang(
                      lang,
                      "ذخیره و اعمال فوری مدل‌های ۶ ایجنت",
                      "حفظ وتطبيق نماذج الوكلاء الستة فوراً",
                      "Save & Apply All 6 Agent Models",
                    )}
              </button>
            </>
          ) : (
            <p className="text-xs text-muted">
              {pickLang(
                lang,
                "تغییر مدل مرکزی ایجنت‌ها ویژه مدیران پلتفرم است؛ برای استفاده با مدل دلخواه خود می‌توانید کلید API شخصی (BYOK) ثبت کنید.",
                "تعديل نماذج المنصة المركزية مقتصر على مديري النظام؛ لاستخدام نماذجك المفضلة يمكنك إضافة مفتاح API شخصي (BYOK).",
                "Global platform model overrides are admin-only; you can configure your own API key (BYOK) to choose custom models.",
              )}
            </p>
          )}
        </div>
      </section>

      {/* Searchable Arvan Reference Catalog */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                `کاتالوگ مرجع ${formatLocalizedNumber(config.catalog.length, lang)} مدل متنی آروان`,
                `الكتالوج المرجعي لـ ${formatLocalizedNumber(config.catalog.length, lang)} نموذجاً نصياً في Arvan`,
                `Arvan Reference Catalog (${formatLocalizedNumber(config.catalog.length, lang)} Text Models)`,
              )}
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              {pickLang(
                lang,
                `مبالغ به تومان به‌ازای هر یک میلیون توکن (بروزرسانی کاتالوگ: ${config.retrievedAt}) · `,
                `الأسعار بالتومان لكل مليون رمز (تحديث الكتالوج: ${config.retrievedAt}) · `,
                `Rates in Toman per 1M tokens (catalog snapshot: ${config.retrievedAt}) · `,
              )}
              <a
                href={config.arvanSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-primary hover:underline"
              >
                {pickLang(lang, "جدول رسمی آروان", "جدول أسعار Arvan الرسمي", "Official Arvan Pricing")}
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <select
                aria-label={pickLang(
                  lang,
                  "انتخاب نقش برای تخصیص سریع از کاتالوگ",
                  "اختيار الدور للتعيين السريع من الكتالوج",
                  "Select agent role for quick assignment",
                )}
                className="input !min-h-8 !w-auto !py-1 text-xs"
                value={selectedRoleForCatalog}
                onChange={(e) => setSelectedRoleForCatalog(e.target.value as AgentRole)}
              >
                {config.roles.map((r) => (
                  <option key={r.role} value={r.role}>
                    {pickLang(
                      lang,
                      `تخصیص به: ${agentRoleLabel(r.role, lang)}`,
                      `تعيين لـ: ${agentRoleLabel(r.role, lang)}`,
                      `Assign to: ${agentRoleLabel(r.role, lang)}`,
                    )}
                  </option>
                ))}
              </select>
            )}
            <input
              type="search"
              className="input !min-h-8 !py-1 text-xs sm:w-52"
              placeholder={pickLang(
                lang,
                "جست‌وجو در مدل‌های آروان…",
                "ابحث في نماذج Arvan…",
                "Search Arvan models…",
              )}
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="scroll-thin mt-4 max-h-80 overflow-auto rounded-xl border border-line">
          <table className="w-full text-start text-xs">
            <thead className="sticky top-0 bg-surface-2 text-muted">
              <tr className="border-b border-line">
                <th className="p-2.5 text-start font-semibold">{pickLang(lang, "مدل", "النموذج", "Model")}</th>
                <th className="p-2.5 text-start font-semibold">
                  {pickLang(lang, "ورودی (تومان / 1M)", "الإدخال (تومان / 1M)", "Input (Toman / 1M)")}
                </th>
                <th className="p-2.5 text-start font-semibold">
                  {pickLang(lang, "خروجی (تومان / 1M)", "الإخراج (تومان / 1M)", "Output (Toman / 1M)")}
                </th>
                {canEdit && (
                  <th className="p-2.5 text-start font-semibold">
                    {pickLang(lang, "انتخاب سریع", "اختيار سريع", "Quick Pick")}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredCatalog.map((m) => (
                <tr key={m.name} className="hover:bg-surface-2/60">
                  <td className="p-2.5 font-mono text-[11px] font-semibold text-fg" dir="ltr">
                    {m.name}
                  </td>
                  <td className="p-2.5">{formatLocalizedNumber(m.inputTomanPerMillion, lang)}</td>
                  <td className="p-2.5">{formatLocalizedNumber(m.outputTomanPerMillion, lang)}</td>
                  {canEdit && (
                    <td className="p-2.5">
                      <button
                        type="button"
                        className="btn-secondary btn-sm !min-h-7 !px-2 !text-[10px]"
                        onClick={() => {
                          const normalized = m.name.replace(/\s+/g, "-");
                          setDrafts((prev) => ({ ...prev, [selectedRoleForCatalog]: normalized }));
                          const roleName = agentRoleLabel(selectedRoleForCatalog, lang);
                          setNotice({
                            ok: true,
                            text: pickLang(
                              lang,
                              `مدل ${normalized} در پیش‌نویس «${roleName}» قرار گرفت؛ برای اعمال نهایی دکمه «ذخیره» را بزنید.`,
                              `تم وضع النموذج ${normalized} في مسودة «${roleName}»؛ اضغط «حفظ» للتطبيق النهائي.`,
                              `Staged ${normalized} for "${roleName}"; click Save to apply.`,
                            ),
                          });
                        }}
                      >
                        {pickLang(lang, "انتخاب", "اختيار", "Select")}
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
