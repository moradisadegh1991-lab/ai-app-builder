"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { assessProjectComplexity, type BuildQualityProfileId } from "@/lib/ai/build-advisor";
import type { AppTemplate } from "@/lib/db/schema";
import type { AppSpec } from "@/lib/spec";
import { BuildQualitySelector } from "./BuildQualitySelector";

/** Interactive complexity, token, Toman cost, and 4-tier quality selector before spec/code runs. */
export function CostEstimate({
  kind,
  base,
  idea,
  spec,
  textLength,
  screens,
  needsBackend,
  attachments,
  template,
  provider,
  model,
  disabled,
  onCancel,
  onConfirm,
}: {
  kind: "spec" | "code";
  base?: string;
  idea?: string;
  spec?: AppSpec | null;
  textLength: number;
  screens: number;
  needsBackend: boolean;
  attachments: number;
  template?: AppTemplate;
  provider: string;
  model?: string;
  disabled: boolean;
  onCancel: () => void;
  onConfirm: (qualityProfile: BuildQualityProfileId) => void;
}) {
  const { lang } = useLanguage();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "center", behavior: "auto" });
    panel.current?.focus({ preventScroll: true });
  }, []);

  const advisorInput = useMemo(
    () => ({ kind, idea, spec, textLength, screens, needsBackend, attachments, template }),
    [kind, idea, spec, textLength, screens, needsBackend, attachments, template],
  );
  const recommended = useMemo(() => assessProjectComplexity(advisorInput).recommendedProfile, [advisorInput]);
  const [selectedProfile, setSelectedProfile] = useState<BuildQualityProfileId>(recommended);

  useEffect(() => {
    setSelectedProfile(recommended);
  }, [recommended]);

  return (
    <div ref={panel} tabIndex={-1} className="panel space-y-4 p-5" role="region" aria-labelledby="estimate-title">
      <div>
        <h3 id="estimate-title" className="text-lg font-bold">
          {kind === "spec" ? pickLang(lang,"کیفیت و هزینهٔ تحلیل ایده","جودة وتكلفة تحليل الفكرة","Idea analysis quality and cost") : pickLang(lang,"کیفیت و هزینهٔ ساخت","جودة وتكلفة البناء","Build quality and cost")}
        </h3>
        <p className="mt-1 text-xs text-muted">
          {pickLang(lang, "ارائه‌دهنده:", "المزوّد:", "Provider:")} {provider}
          {model && (
            <>
              {" · "}{pickLang(lang, "مدل پایه:", "النموذج الأساسي:", "Base model:")} <span dir="ltr">{model}</span>
            </>
          )}
        </p>
      </div>

      <BuildQualitySelector
        input={advisorInput}
        base={base}
        selected={selectedProfile}
        onSelect={setSelectedProfile}
        disabled={disabled}
      />

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          className="btn-primary"
          disabled={disabled}
          onClick={() => onConfirm(selectedProfile)}
        >
          {pickLang(lang, "تأیید و شروع", "تأكيد والبدء", "Confirm & start")}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          {pickLang(lang, "انصراف", "إلغاء", "Cancel")}
        </button>
      </div>
    </div>
  );
}
