"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AppLanguage = "fa" | "ar" | "en";

const STORAGE_KEY = "i2a:lang";

interface LanguageContextValue {
  lang: AppLanguage;
  dir: "rtl" | "ltr";
  setLang: (next: AppLanguage) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "fa",
  dir: "rtl",
  setLang: () => undefined,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>("fa");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as AppLanguage | null;
      if (saved === "fa" || saved === "ar" || saved === "en") {
        setLangState(saved);
        document.documentElement.lang = saved;
        document.documentElement.dir = saved === "en" ? "ltr" : "rtl";
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  function setLang(next: AppLanguage) {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
      document.cookie = `i2a_lang=${next}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = next;
    document.documentElement.dir = next === "en" ? "ltr" : "rtl";
  }

  return (
    <LanguageContext.Provider value={{ lang, dir: lang === "en" ? "ltr" : "rtl", setLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

const LABELS: Record<AppLanguage, string> = {
  fa: "فارسی",
  ar: "العربية",
  en: "EN",
};

export function LanguageSwitcher() {
  const { lang, setLang } = useLanguage();
  return (
    <div
      className="inline-flex items-center rounded-lg border border-line bg-surface-2 p-0.5 text-[11px] font-bold"
      role="group"
      aria-label="Language / زبان / اللغة"
    >
      {(["fa", "ar", "en"] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className={`rounded-md px-2 py-1 transition ${
            lang === code ? "bg-primary text-primary-fg shadow-xs" : "text-muted hover:text-fg"
          }`}
        >
          {LABELS[code]}
        </button>
      ))}
    </div>
  );
}
