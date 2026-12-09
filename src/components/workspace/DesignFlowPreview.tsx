"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { designButtonLabel, DESIGN_FLOW_LIMIT, suggestedDesignFlow, type DesignFlow } from "@/lib/design-flow";
import { resolveDesignTokens } from "@/lib/design-presets";
import { pickLang } from "@/lib/i18n";
import type { AppSpec } from "@/lib/spec";

export function DesignFlowPreview({ spec, disabled, onChange }: {
  spec: AppSpec;
  disabled: boolean;
  onChange: (flow: DesignFlow | undefined) => void;
}) {
  const { lang } = useLanguage();
  const t = (fa: string, ar: string, en: string) => pickLang(lang, fa, ar, en);
  const [previewIndex, setPreviewIndex] = useState(0);
  const flow = spec.designFlow ?? suggestedDesignFlow(spec);
  if (!flow) return null;
  const index = Math.min(previewIndex, flow.screens.length - 1);
  const screen = spec.screens.find(item => item.name === flow.screens[index]);
  if (!screen) return null;

  const { preset, palette } = resolveDesignTokens(spec.designStyle, spec.primaryColor);
  const enabled = Boolean(spec.designFlow);
  const available = spec.screens.filter(({ name }) => !flow.screens.includes(name)
    && spec.screens.filter(item => item.name === name).length === 1);

  function changeScreens(screens: string[]) {
    const buttons = screens.slice(1).map((next, i) => {
      const previousIndex = flow!.screens.indexOf(screens[i]!);
      return flow!.screens[previousIndex + 1] === next
        ? flow!.buttons[previousIndex]!
        : designButtonLabel(next, spec.language);
    });
    onChange({ screens, buttons });
    setPreviewIndex(0);
  }

  return (
    <section className="panel-muted space-y-4 rounded-xl p-4" aria-label={t("پیش‌نمایش مسیر اصلی", "معاينة المسار الرئيسي", "Main flow preview")}>
      <div>
        <h4 className="text-sm font-bold text-fg">{t("پیش‌نمایش مسیر اصلی", "معاينة المسار الرئيسي", "Main flow preview")}</h4>
        <p className="mt-1 text-xs leading-6 text-muted">
          {t("مسیر را امتحان کنید. اگر آن را به طرح اضافه کنید، هنگام تأیید نیازمندی‌ها همراه با سبک و رنگ انتخابی برای ساخت ذخیره می‌شود.",
            "جرّب المسار. إذا أضفته إلى التصميم، فسيُحفظ مع النمط واللون عند اعتماد المتطلبات.",
            "Try the flow. Add it to the design to save it with your style and color when approving the requirements.")}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="border border-t-4 p-4" dir={spec.language === "fa" ? "rtl" : "ltr"}
          style={{ backgroundColor: palette.surface, borderColor: palette.border, borderTopColor: palette.primary,
            color: palette.text, borderRadius: preset.tokens.cardRadiusPx }}>
          <p className="text-xs" style={{ color: palette.mutedText }}>{spec.appName}</p>
          <p className="mt-1 text-lg font-bold" aria-live="polite">{screen.name}</p>
          {screen.purpose && <p className="mt-2 text-sm" style={{ color: palette.mutedText }}>{screen.purpose}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {flow.buttons[index] && (
              <button type="button" className="btn-primary btn-sm" onClick={() => setPreviewIndex(index + 1)}>
                {flow.buttons[index]}
              </button>
            )}
            {index > 0 && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => setPreviewIndex(0)}>
                {t("بازگشت به شروع", "العودة إلى البداية", "Back to start")}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <ol className="space-y-2">
            {flow.screens.map((name, i) => (
              <li key={name}>
                <div className="flex flex-wrap items-center gap-1">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setPreviewIndex(i)} aria-current={index === i ? "step" : undefined}>
                    {name}
                  </button>
                  {enabled && i > 0 && (
                    <>
                      <button type="button" className="btn-ghost btn-sm" disabled={disabled || i === 1}
                        aria-label={`${t("انتقال به بالا", "نقل لأعلى", "Move up")}: ${name}`}
                        onClick={() => {
                          const next = [...flow.screens];
                          [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
                          changeScreens(next);
                        }}>↑</button>
                      <button type="button" className="btn-ghost btn-sm" disabled={disabled}
                        aria-label={`${t("حذف از مسیر", "إزالة من المسار", "Remove from flow")}: ${name}`}
                        onClick={() => changeScreens(flow.screens.filter(item => item !== name))}>×</button>
                    </>
                  )}
                </div>
                {enabled && i < flow.buttons.length && (
                  <label className="block text-xs text-muted">
                    {t("متن دکمهٔ مرحلهٔ بعد", "نص زر الخطوة التالية", "Next step button label")}
                    <input className="input mt-1 text-sm" disabled={disabled} maxLength={80}
                      value={flow.buttons[i]} onChange={event => {
                        const buttons = [...flow.buttons];
                        buttons[i] = event.target.value;
                        onChange({ screens: flow.screens, buttons });
                      }} />
                  </label>
                )}
              </li>
            ))}
          </ol>
          {enabled && available.length > 0 && flow.screens.length < DESIGN_FLOW_LIMIT && (
            <label className="block text-xs text-muted">
              {t("افزودن صفحه به مسیر", "إضافة شاشة إلى المسار", "Add screen to flow")}
              <select className="input mt-1" value="" disabled={disabled}
                onChange={event => event.target.value && changeScreens([...flow.screens, event.target.value])}>
                <option value="">{t("انتخاب صفحه", "اختر شاشة", "Choose a screen")}</option>
                {available.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="btn-secondary btn-sm" disabled={disabled}
            onClick={() => { onChange(enabled ? undefined : flow); setPreviewIndex(0); }}>
            {enabled ? t("حذف این مسیر از طرح", "إزالة المسار من التصميم", "Remove flow from design")
              : t("استفاده از این مسیر در طرح", "استخدام هذا المسار في التصميم", "Use this flow in the design")}
          </button>
        </div>
      </div>
    </section>
  );
}
