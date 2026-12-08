"use client";

import { useLanguage } from "./LanguageProvider";
import { TONE_BADGE, projectStatus } from "./ui/status";

export function StatusBadge({ status }: { status: string }) {
  const { lang } = useLanguage();
  const { label, tone } = projectStatus(status, lang);
  return <span className={`${TONE_BADGE[tone]} badge-dot`}>{label}</span>;
}
