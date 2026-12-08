"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { pickLang } from "@/lib/i18n";

export default function PageRecovery({ retry }: { error: unknown; retry: () => void }) {
  const { lang, dir } = useLanguage();
  return (
    <main className="page-container flex min-h-[60vh] items-center justify-center py-12" dir={dir}>
      <div className="panel max-w-lg p-6 text-center">
        <h1 className="text-xl font-bold">
          {pickLang(lang, "صفحه فعلاً آماده نیست", "الصفحة غير جاهزة حالياً", "This page isn't ready right now")}
        </h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          {pickLang(
            lang,
            "لطفاً دوباره تلاش کنید. اگر مشکل ادامه داشت، کمی بعد به این صفحه برگردید.",
            "يُرجى المحاولة مجدداً. إذا استمرت المشكلة، عُد بعد قليل.",
            "Please try again. If the issue persists, come back in a moment.",
          )}
        </p>
        <button type="button" className="btn-primary mt-5" onClick={() => retry()}>
          {pickLang(lang, "تلاش دوباره", "إعادة المحاولة", "Try again")}
        </button>
      </div>
    </main>
  );
}
