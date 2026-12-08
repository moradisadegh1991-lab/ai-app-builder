"use client";

import { langDir, normalizeLang, pickLang, type AppLanguage } from "@/lib/i18n";

function readClientLang(): AppLanguage {
  if (typeof document === "undefined") return "fa";
  const m = document.cookie.match(/(?:^|;\s*)i2a_lang=(fa|ar|en)(?:;|$)/);
  return normalizeLang(m?.[1] ?? document.documentElement.lang);
}

export default function GlobalRecovery({ retry }: { error: unknown; retry: () => void }) {
  const lang = readClientLang();
  return (
    <html lang={lang} dir={langDir(lang)}>
      <body style={{ margin: 0, fontFamily: "sans-serif", background: "#f5f8f5", color: "#17332c" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "24px", boxSizing: "border-box" }}>
          <div style={{ maxWidth: "32rem", background: "white", borderRadius: "20px", padding: "32px", textAlign: "center" }}>
            <h1>
              {pickLang(lang, "پلتفرم فعلاً آماده نیست", "المنصة غير متاحة حالياً", "The platform is temporarily unavailable")}
            </h1>
            <p style={{ lineHeight: 2 }}>
              {pickLang(
                lang,
                "لطفاً دوباره تلاش کنید. اگر مشکل ادامه داشت، کمی بعد برگردید.",
                "يُرجى المحاولة مجدداً. إذا استمرت المشكلة، عُد بعد قليل.",
                "Please try again. If the problem persists, please return shortly.",
              )}
            </p>
            <button type="button" onClick={() => retry()} style={{ background: "#087a63", color: "white", border: 0, borderRadius: "10px", padding: "12px 24px", cursor: "pointer" }}>
              {pickLang(lang, "تلاش دوباره", "إعادة المحاولة", "Try again")}
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
