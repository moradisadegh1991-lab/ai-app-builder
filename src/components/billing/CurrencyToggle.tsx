"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";
import { BILLING_CURRENCY_COOKIE, type DisplayCurrency } from "@/lib/billing/currency";
import { pickLang } from "@/lib/i18n";

/**
 * Lets the user switch price display currency between Iranian Toman (تومان) and Tether (تتر / USDT).
 * Stored in a 1-year cookie so it applies immediately across /pricing, /settings, and /account.
 */
export function CurrencyToggle({
  initialCurrency,
  compact = false,
}: {
  initialCurrency: DisplayCurrency;
  compact?: boolean;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const [currency, setCurrency] = useState<DisplayCurrency>(initialCurrency);

  function select(next: DisplayCurrency) {
    if (next === currency) return;
    setCurrency(next);
    document.cookie = `${BILLING_CURRENCY_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  return (
    <div
      className={`segmented ${compact ? "" : "w-fit"}`}
      role="group"
      aria-label={pickLang(lang, "واحد نمایش قیمت‌ها", "عملة عرض الأسعار", "Price display currency")}
    >
      <button type="button" aria-pressed={currency === "IRT"} onClick={() => select("IRT")}>
        {pickLang(lang, "تومان (IRT)", "تومان (IRT)", "Toman (IRT)")}
      </button>
      <button type="button" aria-pressed={currency === "USDT"} onClick={() => select("USDT")}>
        {pickLang(lang, "تتر (USDT)", "تيثر (USDT)", "Tether (USDT)")}
      </button>
    </div>
  );
}
