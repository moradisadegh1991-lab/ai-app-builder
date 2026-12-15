import type { AppLanguage } from "@/lib/i18n";

/** Maps UI language to the matching Web Speech API BCP-47 locale. */
export function speechRecognitionLocale(lang: AppLanguage): string {
  switch (lang) {
    case "fa":
      return "fa-IR";
    case "ar":
      return "ar-SA";
    case "en":
      return "en-US";
  }
}

/** Cleanly appends a newly recognized speech chunk to existing composer text. */
export function appendVoiceTranscript(currentText: string, transcript: string, maxLength = 5000): string {
  const cleanChunk = transcript.trim().replace(/\s+/g, " ");
  if (!cleanChunk) return currentText;
  const trimmedCurrent = currentText.trimEnd();
  const combined = trimmedCurrent ? `${trimmedCurrent} ${cleanChunk}` : cleanChunk;
  return combined.slice(0, maxLength);
}
