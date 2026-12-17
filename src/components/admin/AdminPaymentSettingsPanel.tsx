"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedUsd,
  paymentStatusLabel,
  pickLang,
} from "@/lib/i18n";
import type { CryptoPaymentRequest } from "@/lib/platform/shared";

interface SettingsPayload {
  bankGateway: {
    enabled: boolean;
    name: string;
    provider: "zarinpal" | "custom";
    sandbox: boolean;
    merchantHint: string;
  };
  hasZarinpalMerchantId: boolean;
  zarinpalMerchantIdMasked: string;
  crypto: {
    enabled: boolean;
    usdtTrc20Address: string;
    tonAddress: string;
    btcAddress: string;
    usdToToman: number;
    noteFa: string;
    noteAr: string;
    noteEn: string;
  };
  hostingPrices: {
    monthlyToman: number;
    quarterlyToman: number;
    semiannualToman: number;
    annualToman: number;
  };
}

export function AdminPaymentSettingsPanel() {
  const { lang } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [settings, setSettings] = useState<SettingsPayload>({
    bankGateway: {
      enabled: true,
      name: "درگاه بانکی زرین‌پال",
      provider: "zarinpal",
      sandbox: false,
      merchantHint: "",
    },
    hasZarinpalMerchantId: false,
    zarinpalMerchantIdMasked: "",
    crypto: {
      enabled: true,
      usdtTrc20Address: "",
      tonAddress: "",
      btcAddress: "",
      usdToToman: 65_000,
      noteFa: "",
      noteAr: "",
      noteEn: "",
    },
    hostingPrices: {
      monthlyToman: 290_000,
      quarterlyToman: 790_000,
      semiannualToman: 1_490_000,
      annualToman: 2_690_000,
    },
  });
  const [zarinpalMerchantId, setZarinpalMerchantId] = useState("");
  const [clearMerchantId, setClearMerchantId] = useState(false);
  const [cryptoOrders, setCryptoOrders] = useState<CryptoPaymentRequest[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/finance/settings", { cache: "no-store" });
      const data = (await res.json()) as {
        settings?: SettingsPayload;
        cryptoOrders?: CryptoPaymentRequest[];
        error?: string;
      };
      if (!res.ok || !data.settings) {
        throw new Error(data.error ?? "بارگذاری تنظیمات پرداخت ناموفق بود.");
      }
      setSettings(data.settings);
      setCryptoOrders(data.cryptoOrders ?? []);
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveAll(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/finance/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bankGateway: settings.bankGateway,
          zarinpalMerchantId: zarinpalMerchantId.trim() || undefined,
          clearZarinpalMerchantId: clearMerchantId || undefined,
          crypto: settings.crypto,
          hostingPrices: settings.hostingPrices,
        }),
      });
      const json = (await res.json()) as { settings?: SettingsPayload; error?: string };
      if (!res.ok || !json.settings) {
        throw new Error(json.error ?? "ذخیره تنظیمات پرداخت ناموفق بود.");
      }
      setSettings(json.settings);
      setZarinpalMerchantId("");
      setClearMerchantId(false);
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          "تنظیمات درگاه بانکی، رمزارز، نرخ تبدیل و تعرفه‌های میزبانی زیردامنه ذخیره و فوراً اعمال شد.",
          "تم حفظ إعدادات الدفع، العملات الرقمية وأسعار الاستضافة بنجاح.",
          "Payment gateway, crypto wallets, exchange rate, and hosting prices updated.",
        ),
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function decideOrder(orderId: string, decision: "approved" | "rejected") {
    setReviewingId(orderId);
    setNotice(null);
    try {
      const res = await fetch("/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "review_crypto_order", orderId, decision }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "تغییر وضعیت سفارش ناموفق بود.");
      setCryptoOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: decision } : o)));
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          decision === "approved" ? "سفارش رمزارزی تأیید و اعتبار کاربر اعمال شد." : "سفارش رمزارزی رد شد.",
          decision === "approved" ? "تم اعتماد طلب العملات الرقمية." : "تم رفض الطلب.",
          decision === "approved" ? "Crypto order approved and credited." : "Crypto order rejected.",
        ),
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setReviewingId(null);
    }
  }

  if (loading) {
    return (
      <div className="panel p-6 text-sm text-muted">
        {pickLang(lang, "در حال بارگذاری تنظیمات پرداخت…", "جارٍ تحميل إعدادات الدفع…", "Loading payment settings…")}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
            notice.ok
              ? "border-success-line bg-success-soft text-success-fg"
              : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {notice.text}
        </div>
      )}

      <form onSubmit={saveAll} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Bank Gateway (Zarinpal) */}
          <section className="panel space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="credit-card" size={18} className="text-primary" />
                <h2 className="text-base font-extrabold text-fg">
                  {pickLang(lang, "درگاه پرداخت بانکی (زرین‌پال)", "بوابة الدفع البنكية", "Bank Payment Gateway")}
                </h2>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-fg-2">
                <input
                  type="checkbox"
                  checked={settings.bankGateway.enabled}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      bankGateway: { ...prev.bankGateway, enabled: e.target.checked },
                    }))
                  }
                />
                {pickLang(lang, "فعال", "مفعّل", "Enabled")}
              </label>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <label className="flex flex-col gap-1 font-semibold text-fg-2">
                {pickLang(lang, "عنوان نمایشی درگاه", "اسم البوابة", "Gateway Display Name")}
                <input
                  className="input"
                  value={settings.bankGateway.name}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      bankGateway: { ...prev.bankGateway, name: e.target.value },
                    }))
                  }
                />
              </label>

              <label className="flex flex-col gap-1 font-semibold text-fg-2">
                {pickLang(lang, "نوع درگاه", "مزود البوابة", "Provider")}
                <select
                  className="input"
                  value={settings.bankGateway.provider}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      bankGateway: {
                        ...prev.bankGateway,
                        provider: e.target.value === "custom" ? "custom" : "zarinpal",
                      },
                    }))
                  }
                >
                  <option value="zarinpal">Zarinpal</option>
                  <option value="custom">Custom / Manual</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
              <span>
                {pickLang(
                  lang,
                  "Merchant ID زرین‌پال (ذخیره با رمزنگاری AES-256-GCM)",
                  "Merchant ID (تشفير AES-256-GCM)",
                  "Zarinpal Merchant ID (AES-256-GCM encrypted)",
                )}
              </span>
              <input
                type="password"
                dir="ltr"
                className="input font-mono"
                value={zarinpalMerchantId}
                onChange={(e) => setZarinpalMerchantId(e.target.value)}
                placeholder={
                  settings.hasZarinpalMerchantId
                    ? `تنظیم شده (${settings.zarinpalMerchantIdMasked}) — برای تغییر مقدار جدید وارد کنید`
                    : "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                }
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-fg-2">
                <input
                  type="checkbox"
                  checked={settings.bankGateway.sandbox}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      bankGateway: { ...prev.bankGateway, sandbox: e.target.checked },
                    }))
                  }
                />
                {pickLang(lang, "حالت آزمایشی (Sandbox)", "وضع الاختبار (Sandbox)", "Sandbox Mode")}
              </label>

              {settings.hasZarinpalMerchantId && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-danger-fg">
                  <input
                    type="checkbox"
                    checked={clearMerchantId}
                    onChange={(e) => setClearMerchantId(e.target.checked)}
                  />
                  {pickLang(lang, "حذف کلید ذخیره‌شده", "حذف المفتاح المحفوظ", "Clear stored key")}
                </label>
              )}
            </div>
          </section>

          {/* Crypto & Exchange Rate */}
          <section className="panel space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="coins" size={18} className="text-primary" />
                <h2 className="text-base font-extrabold text-fg">
                  {pickLang(lang, "پرداخت رمزارزی و نرخ تبدیل تتر", "الدفع بالعملات الرقمية وسعر الصرف", "Crypto Wallets & USDT Rate")}
                </h2>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-fg-2">
                <input
                  type="checkbox"
                  checked={settings.crypto.enabled}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      crypto: { ...prev.crypto, enabled: e.target.checked },
                    }))
                  }
                />
                {pickLang(lang, "فعال", "مفعّل", "Enabled")}
              </label>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <label className="flex flex-col gap-1 font-semibold text-fg-2">
                {pickLang(lang, "نرخ ۱ تتر (تومان)", "سعر 1 USDT (تومان)", "USDT to Toman Rate")}
                <input
                  type="number"
                  min={1000}
                  step={500}
                  dir="ltr"
                  className="input font-mono"
                  value={settings.crypto.usdToToman}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      crypto: { ...prev.crypto, usdToToman: Number(e.target.value) || 65000 },
                    }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-fg-2">
                USDT-TRC20 (TRON)
                <input
                  dir="ltr"
                  className="input font-mono"
                  value={settings.crypto.usdtTrc20Address}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      crypto: { ...prev.crypto, usdtTrc20Address: e.target.value },
                    }))
                  }
                  placeholder="T..."
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-fg-2">
                TON Wallet
                <input
                  dir="ltr"
                  className="input font-mono"
                  value={settings.crypto.tonAddress}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      crypto: { ...prev.crypto, tonAddress: e.target.value },
                    }))
                  }
                  placeholder="UQ..."
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-fg-2">
                Bitcoin (BTC)
                <input
                  dir="ltr"
                  className="input font-mono"
                  value={settings.crypto.btcAddress}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      crypto: { ...prev.crypto, btcAddress: e.target.value },
                    }))
                  }
                  placeholder="bc1..."
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
              {pickLang(lang, "یادداشت راهنمای مشتری (فارسی)", "ملاحظة العميل (فارسي)", "Customer Note (FA)")}
              <input
                className="input"
                value={settings.crypto.noteFa}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    crypto: { ...prev.crypto, noteFa: e.target.value },
                  }))
                }
              />
            </label>
          </section>
        </div>

        {/* Subdomain Hosting Plan Prices */}
        <section className="panel space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Icon name="globe" size={18} className="text-primary" />
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "تعرفهٔ استقرار و میزبانی روی زیردامنهٔ پلتفرم (تومان)",
                "أسعار استضافة النطاق الفرعي للمنصة (تومان)",
                "Managed Subdomain Hosting Plan Prices (Toman)",
              )}
            </h2>
          </div>

          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["monthlyToman", "ماهیانه (۳۰ روز)", "شهري (٣٠ يوماً)", "Monthly (30d)"],
                ["quarterlyToman", "سه‌ماهه (۹۰ روز)", "ربع سنوي (٩٠ يوماً)", "Quarterly (90d)"],
                ["semiannualToman", "شش‌ماهه (۱۸۰ روز)", "نصف سنوي (١٨٠ يوماً)", "Semiannual (180d)"],
                ["annualToman", "سالیانه (۳۶۵ روز)", "سنوي (٣٦٥ يوماً)", "Annual (365d)"],
              ] as const
            ).map(([key, fa, ar, en]) => (
              <label key={key} className="flex flex-col gap-1 rounded-xl border border-line bg-surface-2 p-3 font-semibold text-fg-2">
                <span>{pickLang(lang, fa, ar, en)}</span>
                <input
                  type="number"
                  min={10000}
                  step={10000}
                  dir="ltr"
                  className="input font-mono font-bold"
                  value={settings.hostingPrices[key]}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      hostingPrices: {
                        ...prev.hostingPrices,
                        [key]: Number(e.target.value) || prev.hostingPrices[key],
                      },
                    }))
                  }
                />
                <span className="text-[11px] font-normal text-muted">
                  ≈ {formatLocalizedNumber(Math.round(settings.hostingPrices[key] / Math.max(1000, settings.crypto.usdToToman)), lang)} USDT
                </span>
              </label>
            ))}
          </div>

          <div className="flex justify-end border-t border-line pt-4">
            <button type="submit" disabled={saving} className="btn-primary btn-sm">
              <Icon name="check" size={14} />
              {saving
                ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
                : pickLang(lang, "ذخیره همهٔ تنظیمات پرداخت و میزبانی", "حفظ جميع الإعدادات", "Save Payment & Hosting Settings")}
            </button>
          </div>
        </section>
      </form>

      {/* Crypto Orders Queue */}
      <section className="panel space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-fg">
            {pickLang(lang, "بررسی و تأیید سفارش‌های رمزارزی", "مراجعة طلبات العملات الرقمية", "Crypto Payment Orders Review")}
          </h2>
          <button type="button" onClick={() => void load()} className="btn-secondary btn-sm">
            <Icon name="refresh" size={13} />
            {pickLang(lang, "بروزرسانی", "تحديث", "Refresh")}
          </button>
        </div>

        {cryptoOrders.length === 0 ? (
          <p className="rounded-xl bg-surface-2 p-5 text-center text-xs text-muted">
            {pickLang(lang, "سفارش رمزارزی ثبت نشده است.", "لا توجد طلبات عملات رقمية.", "No crypto orders yet.")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-start text-xs">
              <thead className="bg-surface-2 text-muted">
                <tr className="border-b border-line">
                  <th className="p-2.5 text-start font-semibold">{pickLang(lang, "کاربر", "المستخدم", "User")}</th>
                  <th className="p-2.5 text-start font-semibold">{pickLang(lang, "بابت / مبلغ", "التفاصيل / المبلغ", "Item / Amount")}</th>
                  <th className="p-2.5 text-start font-semibold">TX Hash</th>
                  <th className="p-2.5 text-start font-semibold">{pickLang(lang, "وضعیت", "الحالة", "Status")}</th>
                  <th className="p-2.5 text-start font-semibold">{pickLang(lang, "اقدام", "إجراء", "Action")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cryptoOrders.map((order) => (
                  <tr key={order.id}>
                    <td className="p-2.5">
                      <div className="font-semibold text-fg" dir="ltr">{order.userEmail}</div>
                      <div className="text-[10px] text-muted">{formatLocalizedDate(order.createdAt, lang)}</div>
                    </td>
                    <td className="p-2.5">
                      <div className="font-bold text-fg">
                        {order.kind === "plan" ? `Plan: ${order.plan}` : order.kind === "hosting" ? "Subdomain Hosting" : `${order.tokens ?? 0} tokens`}
                      </div>
                      <div className="text-muted">
                        {formatLocalizedUsd(order.amountUsd, lang)} · {order.network}
                      </div>
                    </td>
                    <td className="p-2.5 font-mono text-[10px]" dir="ltr">{order.txHash}</td>
                    <td className="p-2.5">
                      <span
                        className={`badge ${
                          order.status === "approved"
                            ? "badge-success"
                            : order.status === "rejected"
                              ? "badge-danger"
                              : "badge-info"
                        }`}
                      >
                        {paymentStatusLabel(order.status, lang)}
                      </span>
                    </td>
                    <td className="p-2.5">
                      {order.status === "pending" ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={reviewingId === order.id}
                            onClick={() => void decideOrder(order.id, "approved")}
                            className="btn-primary btn-sm !py-1 text-[11px]"
                          >
                            {pickLang(lang, "تأیید", "اعتماد", "Approve")}
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === order.id}
                            onClick={() => void decideOrder(order.id, "rejected")}
                            className="btn-danger btn-sm !py-1 text-[11px]"
                          >
                            {pickLang(lang, "رد", "رفض", "Reject")}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
