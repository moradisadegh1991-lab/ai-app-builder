"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import type { AgentRole } from "@/lib/agents/contracts";
import {
  agentRoleLabel,
  formatLocalizedNumber,
  formatLocalizedToman,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import { estimateStageAndProject, type AgentPairChoice } from "@/lib/platform/shared";
import { Icon } from "@/components/ui/Icon";

interface UserModelsResponse {
  tier: "free" | "plus" | "pro";
  canCustomize: boolean;
  allowedModels: string[];
  pairs: Record<AgentRole, AgentPairChoice>;
}

function formatRangeSec(minSec: number, maxSec: number, lang: AppLanguage) {
  if (maxSec >= 120) {
    const minM = formatLocalizedNumber(Math.round(minSec / 60), lang);
    const maxM = formatLocalizedNumber(Math.ceil(maxSec / 60), lang);
    return pickLang(lang, `${minM} تا ${maxM} دقیقه`, `${minM} إلى ${maxM} دقيقة`, `${minM}–${maxM} min`);
  }
  const minS = formatLocalizedNumber(minSec, lang);
  const maxS = formatLocalizedNumber(maxSec, lang);
  return pickLang(lang, `${minS} تا ${maxS} ثانیه`, `${minS} إلى ${maxS} ثانية`, `${minS}–${maxS}s`);
}

export function AgentModelPreferences({ needsBackend = true }: { needsBackend?: boolean }) {
  const { lang } = useLanguage();
  const [data, setData] = useState<UserModelsResponse | null>(null);
  const [pairs, setPairs] = useState<Record<AgentRole, AgentPairChoice> | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/developer/user-models", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: UserModelsResponse | null) => {
        if (json?.pairs) {
          setData(json);
          setPairs(json.pairs);
        }
      })
      .catch(() => undefined);
  }, []);

  const estimate = useMemo(() => {
    if (!pairs) return null;
    return estimateStageAndProject(pairs, needsBackend);
  }, [pairs, needsBackend]);

  if (!data || !pairs || !estimate) return null;

  async function save() {
    if (!pairs) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/developer/user-models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pairs }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(
          json.error ??
            pickLang(lang, "ذخیره انتخاب مدل‌ها ناموفق بود.", "فشل حفظ اختيار النماذج.", "Failed to save model preferences."),
        );
      }
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          "مدل اصلی و پشتیبان هر ایجنت ذخیره شد و در اجرای بعدی اعمال می‌شود.",
          "تم حفظ النموذج الأساسي والاحتياطي لكل وكيل وسيُطبّق في التشغيل القادم.",
          "Primary and fallback models saved for each agent and will apply on the next run.",
        ),
      });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="zap" size={16} />
          </span>
          <div>
            <div className="text-xs font-extrabold text-fg sm:text-sm">
              {pickLang(
                lang,
                "مدل اصلی و پشتیبان هر ایجنت + برآورد زمان و هزینه کل پروژه",
                "النموذج الأساسي والاحتياطي لكل وكيل + تقدير الوقت والتكلفة",
                "Per-Agent Primary & Fallback Models + Time & Cost Estimate",
              )}
            </div>
            <div className="text-[11px] text-muted">
              {pickLang(lang, "زمان تقریبی کل:", "الوقت الإجمالي التقريبي:", "Est. total time:")}{" "}
              <strong>{formatRangeSec(estimate.totalMinSec, estimate.totalMaxSec, lang)}</strong> ·{" "}
              {pickLang(lang, "هزینه تقریبی:", "التكلفة التقديرية:", "Est. cost:")}{" "}
              <strong>
                {pickLang(
                  lang,
                  `${formatLocalizedNumber(estimate.totalMinToman, lang)} تا ${formatLocalizedToman(estimate.totalMaxToman, lang)}`,
                  `${formatLocalizedNumber(estimate.totalMinToman, lang)} إلى ${formatLocalizedToman(estimate.totalMaxToman, lang)}`,
                  `${formatLocalizedNumber(estimate.totalMinToman, lang)}–${formatLocalizedToman(estimate.totalMaxToman, lang)}`,
                )}
              </strong>
            </div>
          </div>
        </div>
        <span className="badge badge-brand">
          {data.canCustomize
            ? pickLang(lang, "قابل شخصی‌سازی (پلاس / حرفه‌ای)", "قابل للتخصيص (بلس / احترافي)", "Customizable (Plus / Pro)")
            : pickLang(lang, "پیش‌فرض هوشمند رایگان", "الافتراضي الذكي المجاني", "Smart Free Defaults")}
        </span>
      </summary>

      <div className="mt-4 space-y-4 border-t border-line pt-4">
        {!data.canCustomize && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-line bg-primary-soft/50 px-3.5 py-2.5 text-xs">
            <span>
              {pickLang(
                lang,
                <>
                  انتخاب دستی مدل اصلی و پشتیبان برای هر ایجنت ویژه کاربران <strong>پلاس</strong> و <strong>حرفه‌ای</strong> است.
                </>,
                <>
                  الاختيار اليدوي للنموذج الأساسي والاحتياطي لكل وكيل متاح لمشتركي <strong>بلس</strong> و <strong>الاحترافي</strong>.
                </>,
                <>
                  Customizing primary and fallback models per agent is available on <strong>Plus</strong> and <strong>Pro</strong> plans.
                </>,
              )}
            </span>
            <Link href="/pricing" className="font-bold text-primary hover:underline">
              {pickLang(lang, "ارتقا طرح ←", "ترقية الباقة ←", "Upgrade plan →")}
            </Link>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {estimate.stages.map((st) => (
            <div key={st.role} className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-fg">{agentRoleLabel(st.role, lang)}</strong>
                <span className="text-[10px] text-muted">{formatRangeSec(st.minSec, st.maxSec, lang)}</span>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-muted">
                    {pickLang(lang, "مدل اصلی", "النموذج الأساسي", "Primary model")}
                  </span>
                  <select
                    dir="ltr"
                    disabled={!data.canCustomize || saving}
                    className="input !min-h-8 !py-1 font-mono text-[11px]"
                    value={pairs[st.role].primary}
                    onChange={(e) =>
                      setPairs((prev) =>
                        prev ? { ...prev, [st.role]: { ...prev[st.role], primary: e.target.value } } : prev,
                      )
                    }
                  >
                    {data.allowedModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-muted">
                    {pickLang(lang, "مدل پشتیبان", "النموذج الاحتياطي", "Fallback model")}
                  </span>
                  <select
                    dir="ltr"
                    disabled={!data.canCustomize || saving}
                    className="input !min-h-8 !py-1 font-mono text-[11px]"
                    value={pairs[st.role].fallback}
                    onChange={(e) =>
                      setPairs((prev) =>
                        prev ? { ...prev, [st.role]: { ...prev[st.role], fallback: e.target.value } } : prev,
                      )
                    }
                  >
                    {data.allowedModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[10px] text-muted">
                <span>{pickLang(lang, "حداقل تا حداکثر هزینه مرحله:", "تكلفة المرحلة (الأدنى – الأقصى):", "Stage cost range:")}</span>
                <strong className="text-fg">
                  {formatLocalizedNumber(st.minToman, lang)} – {formatLocalizedToman(st.maxToman, lang)}
                </strong>
              </div>
            </div>
          ))}
        </div>

        {notice && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              notice.ok
                ? "border-success-line bg-success-soft text-success-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
            }`}
          >
            {notice.text}
          </div>
        )}

        {data.canCustomize && (
          <div className="flex justify-end">
            <button type="button" className="btn-primary btn-sm" disabled={saving} onClick={() => void save()}>
              <Icon name="check" size={14} />
              {saving
                ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
                : pickLang(lang, "ذخیره مدل‌های اصلی و پشتیبان", "حفظ النماذج الأساسية والاحتياطية", "Save model preferences")}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
