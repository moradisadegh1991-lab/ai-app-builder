"use client";

import { useEffect, useRef } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang } from "@/lib/i18n";
import { estimateTokens } from "./token-estimate";

/** Illustrative planning ranges, not provider quotes or a usage cap. */
export function CostEstimate({ kind, textLength, screens, needsBackend, attachments, provider, model, disabled, onCancel, onConfirm }: {
  kind: "spec" | "code"; textLength: number; screens: number; needsBackend: boolean; attachments: number; provider: string; model?: string;
  disabled: boolean;
  onCancel: () => void; onConfirm: () => void;
}) {
  const { lang } = useLanguage();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.scrollIntoView({ block: "center", behavior: "auto" }); panel.current?.focus({ preventScroll: true }); }, []);
  const { input, output } = estimateTokens({ kind, textLength, screens, needsBackend, attachments });
  const num = (value: number) => formatLocalizedNumber(value, lang);
  const toWord = pickLang(lang, "تا", "إلى", "to");
  return (
    <div ref={panel} tabIndex={-1} className="panel p-5" role="region" aria-labelledby="estimate-title">
      <h3 id="estimate-title" className="text-lg font-bold">
        {kind === "spec"
          ? pickLang(lang, "برآورد توکن پیش از تحلیل ایده", "تقدير الرموز قبل تحليل الفكرة", "Token estimate before idea analysis")
          : pickLang(lang, "برآورد توکن پیش از ساخت کد", "تقدير الرموز قبل توليد الكود", "Token estimate before code generation")}
      </h3>
      <p className="mt-2 text-sm text-muted">
        {pickLang(lang, "ارائه‌دهنده:", "المزوّد:", "Provider:")} {provider}
        {model && (
          <>
            {" · "}
            {pickLang(lang, "مدل پیش‌فرض:", "النموذج الافتراضي:", "Default model:")}{" "}
            <span dir="ltr">{model}</span>
          </>
        )}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <p className="panel-muted p-3 text-sm">
          {pickLang(lang, "توکن ورودی تقریبی:", "رموز الإدخال التقريبية:", "Estimated input tokens:")}{" "}
          {num(input[0])} {toWord} {num(input[1])}
        </p>
        <p className="panel-muted p-3 text-sm">
          {pickLang(lang, "توکن خروجی تقریبی:", "رموز الإخراج التقريبية:", "Estimated output tokens:")}{" "}
          {num(output[0])} {toWord} {num(output[1])}
        </p>
      </div>
      <p className="mt-2 text-sm font-semibold">
        {pickLang(lang, "جمع تقریبی:", "الإجمالي التقريبي:", "Estimated total:")}{" "}
        {num(input[0] + output[0])} {toWord} {num(input[1] + output[1])}{" "}
        {pickLang(lang, "توکن", "رمز", "tokens")}
      </p>
      <p className="mt-3 text-sm leading-7 text-muted">
        {pickLang(
          lang,
          "این اعداد تخمینی هستند و سقف مصرف تضمین‌شده نیستند. پیچیدگی، پیوست‌ها، مدل‌های تخصصی، تلاش مجدد و اصلاح خطا می‌توانند مصرف واقعی را تغییر دهند. برای محاسبه مبلغ، نرخ ورودی و خروجی تأمین‌کننده را جداگانه بررسی کنید.",
          "هذه الأرقام تقديرية وليست سقفاً مضموناً للاستهلاك. يمكن أن يؤثر التعقيد والمرفقات والنماذج المتخصصة وإعادة المحاولة وتصحيح الأخطاء على الاستهلاك الفعلي. لحساب التكلفة، راجع أسعار الإدخال والإخراج لدى المزوّد بشكل منفصل.",
          "These numbers are illustrative estimates and not a guaranteed usage cap. Complexity, attachments, specialized models, retries, and auto-fixes can change actual consumption. Check your provider's input and output token rates separately for exact billing.",
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={disabled} onClick={onConfirm}>
          {pickLang(lang, "تأیید و شروع", "تأكيد والبدء", "Confirm & start")}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          {pickLang(lang, "انصراف", "إلغاء", "Cancel")}
        </button>
      </div>
    </div>
  );
}
