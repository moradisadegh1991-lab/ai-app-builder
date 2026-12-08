"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { LANG_COOKIE_NAME, langDir, normalizeLang, type AppLanguage } from "@/lib/i18n";

export type { AppLanguage } from "@/lib/i18n";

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

function readCookieLang(): AppLanguage | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LANG_COOKIE_NAME}=(fa|ar|en)(?:;|$)`));
  return match ? normalizeLang(match[1]) : null;
}

export function LanguageProvider({
  children,
  initialLang = "fa",
}: {
  children: ReactNode;
  initialLang?: AppLanguage;
}) {
  const router = useRouter();
  const [lang, setLangState] = useState<AppLanguage>(initialLang);

  useEffect(() => {
    try {
      const cookieLang = readCookieLang();
      if (cookieLang) {
        if (cookieLang !== lang) setLangState(cookieLang);
        localStorage.setItem(STORAGE_KEY, cookieLang);
        document.documentElement.lang = cookieLang;
        document.documentElement.dir = langDir(cookieLang);
        return;
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "fa" || saved === "ar" || saved === "en") {
        document.cookie = `${LANG_COOKIE_NAME}=${saved}; path=/; max-age=31536000; SameSite=Lax`;
        if (saved !== lang) {
          setLangState(saved);
          document.documentElement.lang = saved;
          document.documentElement.dir = langDir(saved);
          router.refresh();
        }
      }
    } catch {
      // Ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setLang(next: AppLanguage) {
    const normalized = normalizeLang(next);
    setLangState(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
      document.cookie = `${LANG_COOKIE_NAME}=${normalized}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = normalized;
    document.documentElement.dir = langDir(normalized);
    // Refresh active Server Components (e.g. /pricing, /account) so SSR content matches immediately.
    router.refresh();
  }

  return (
    <LanguageContext.Provider value={{ lang, dir: langDir(lang), setLang }}>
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
