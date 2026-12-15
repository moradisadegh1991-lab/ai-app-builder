"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { CHECKOUT_COPY, formatLocalizedToman, formatLocalizedUsd } from "@/lib/i18n";
import { api } from "./api";

export function CheckoutButtons({
  plan,
  gateways,
  tomanPrice,
  usdPrice,
  loggedIn,
  cryptoAvailable = false,
}: {
  plan: "plus" | "pro" | "max";
  gateways: ("zarinpal" | "stripe")[];
  tomanPrice: number | null;
  usdPrice: number;
  loggedIn: boolean;
  /** When no bank gateway applies (e.g. outside Iran), point to the crypto checkout below. */
  cryptoAvailable?: boolean;
}) {
  const { lang } = useLanguage();
  const t = CHECKOUT_COPY[lang];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!loggedIn) {
    return (
      <a href="/#login" className="btn-primary w-full justify-center">
        {t.signInToBuy}
      </a>
    );
  }
  if (gateways.length === 0) {
    if (cryptoAvailable) {
      return (
        <a href="#topup" className="btn-primary w-full justify-center">
          {lang === "en" ? "Pay with crypto" : lang === "ar" ? "ادفع بالعملات الرقمية" : "پرداخت با ارز دیجیتال"}
        </a>
      );
    }
    return <p className="text-xs text-muted">{t.noGatewayNotice}</p>;
  }

  async function pay(gateway: "zarinpal" | "stripe") {
    setBusy(gateway);
    setError(null);
    try {
      const { redirectUrl } = await api<{ redirectUrl: string }>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ plan, gateway }),
      });
      window.location.href = redirectUrl;
    } catch (e) {
      setError((e as Error).message || t.checkoutFailed);
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {gateways.includes("zarinpal") && tomanPrice && tomanPrice > 0 && (
        <button className="btn-primary w-full" disabled={busy !== null} onClick={() => pay("zarinpal")}>
          {busy === "zarinpal" ? t.connectingGateway : t.payZarinpal(formatLocalizedToman(tomanPrice, lang))}
        </button>
      )}
      {gateways.includes("stripe") && usdPrice > 0 && (
        <button className="btn-secondary w-full" disabled={busy !== null} onClick={() => pay("stripe")}>
          {busy === "stripe" ? t.connectingGateway : t.payStripe(formatLocalizedUsd(usdPrice, lang))}
        </button>
      )}
      {error && <p className="text-xs text-danger-fg">{error}</p>}
    </div>
  );
}
