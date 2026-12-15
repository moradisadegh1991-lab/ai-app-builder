"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { pickLang } from "@/lib/i18n";
import { speechRecognitionLocale } from "@/lib/voice-input";
import { Icon } from "./Icon";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string } | undefined;
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/**
 * Progressive-enhancement microphone button powered by Web Speech API.
 * Renders nothing on unsupported browsers so there are zero broken controls or hydration mismatches.
 */
export function VoiceInputButton({
  onTranscript,
  disabled = false,
  compact = false,
}: {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const { lang } = useLanguage();
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore cleanup errors */
      }
      recognitionRef.current = null;
    };
  }, []);

  if (!supported) return null;

  function toggleListening() {
    if (disabled) return;
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.lang = speechRecognitionLocale(lang);
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item?.isFinal && item[0]?.transcript) {
            chunks.push(item[0].transcript);
          }
        }
        const joined = chunks.join(" ").trim();
        if (joined) onTranscriptRef.current(joined);
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={listening}
      onClick={toggleListening}
      title={
        listening
          ? pickLang(lang, "توقف ضبط صوتی", "إيقاف التسجيل الصوتي", "Stop voice input")
          : pickLang(lang, "تایپ صوتی با میکروفن", "الإدخال الصوتي بالميكروفون", "Dictate with microphone")
      }
      className={`inline-flex items-center gap-1.5 rounded-full border transition ${
        compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1 text-[11px]"
      } font-bold ${
        listening
          ? "border-danger-line bg-danger-soft text-danger-fg animate-pulse"
          : "border-line bg-surface text-fg-2 hover:border-primary-line hover:text-fg"
      } disabled:opacity-50`}
    >
      <Icon name="mic" size={compact ? 12 : 13} />
      <span>
        {listening
          ? pickLang(lang, "در حال شنیدن…", "جارٍ الاستماع…", "Listening…")
          : pickLang(lang, "تایپ صوتی", "إدخال صوتي", "Voice")}
      </span>
    </button>
  );
}
