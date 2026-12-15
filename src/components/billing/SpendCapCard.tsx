"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import { formatDisplayMoney, type DisplayCurrency } from "@/lib/billing/currency";
import type { SpendCapStatus } from "@/lib/billing/spend-cap";
import { formatLocalizedNumber, pickLang } from "@/lib/i18n";

const PRESET_CAPS_TOMAN: (number | null)[] = [null, 200_000, 500_000, 1_000_000, 3_000_000];

export function SpendCapCard({
  initialStatus,
  currency,
  usdToTomanRate,
}: {
  initialStatus: SpendCapStatus;
  currency: DisplayCurrency;
  usdToTomanRate: number | null;
}) {
  const { lang } = useLanguage();
  const [status, setStatus] = useState<SpendCapStatus>(initialStatus);
  const [capInput, setCapInput] = useState<string>(initialStatus.capToman ? String(initialStatus.capToman) : "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(nextCap: number | null) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/account/spend-cap", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ monthlySpendCapToman: nextCap }),
      });
      const json = (await res.json()) as { status?: SpendCapStatus; error?: string };
      if (!res.ok || !json.status) {
        throw new Error(json.error ?? pickLang(lang, "ذخیرهٔ سقف هزینه ناموفق بود.", "تعذّر حفظ حد الإنفاق.", "Failed to save spend cap."));
      }
      setStatus(json.status);
      setCapInput(json.status.capToman ? String(json.status.capToman) : "");
      setNotice({
        ok: true,
        text: nextCap
          ? pickLang(lang, "سقف هزینهٔ ماهانه با موفقیت ذخیره شد.", "تم حفظ حد الإنفاق الشهري بنجاح.", "Monthly spend cap saved.")
          : pickLang(lang, "سقف هزینهٔ ماهانه برداشته شد.", "تم إزالة حد الإنفاق الشهري.", "Monthly spend cap cleared."),
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const alertBanner =
    status.alertLevel === "100"
      ? {
          tone: "border-danger-line bg-danger-soft text-danger-fg",
          text: pickLang(
            lang,
            "هشدار ۱۰۰٪: به سقف هزینهٔ ماهانه رسیده‌اید و اجرای خودکار برای جلوگیری از هزینهٔ اضافه متوقف شده است.",
            "تنبيه ١٠٠٪: بلغت حد الإنفاق الشهري وتوقّف التنفيذ تلقائياً لحماية رصيدك.",
            "100% alert: You reached your monthly spend cap. AI execution is safely paused until you raise or clear the cap.",
          ),
        }
      : status.alertLevel === "80"
        ? {
            tone: "border-warning-line bg-warning-soft text-warning-fg",
            text: pickLang(
              lang,
              `هشدار ۸۰٪: ${formatLocalizedNumber(status.percent, lang)}٪ از سقف هزینهٔ ماهانهٔ شما مصرف شده است.`,
              `تنبيه ٨٠٪: استهلكت ${formatLocalizedNumber(status.percent, lang)}٪ من حد الإنفاق الشهري.`,
              `80% warning: You have used ${status.percent}% of your monthly spend cap.`,
            ),
          }
        : status.alertLevel === "50"
          ? {
              tone: "border-primary-line bg-primary-soft/60 text-primary-soft-fg",
              text: pickLang(
                lang,
                `اعلان ۵۰٪: ${formatLocalizedNumber(status.percent, lang)}٪ از سقف هزینهٔ ماهانهٔ شما مصرف شده است.`,
                `إشعار ٥٠٪: استهلكت ${formatLocalizedNumber(status.percent, lang)}٪ من حد الإنفاق الشهري.`,
                `50% notice: You have used ${status.percent}% of your monthly spend cap.`,
              ),
            }
          : null;

  return (
    <section
      id="spend-cap"
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-extrabold text-fg">
            <Icon name="shield" size={16} className="text-primary" />
            {pickLang(lang, "سقف هزینهٔ ماهانه و هشدار ۵۰/۸۰/۱۰۰٪", "حد الإنفاق الشهري وتنبيهات ٥٠/٨٠/١٠٠٪", "Monthly Spend Cap & 50/80/100% Alerts")}
          </div>
          <p className="mt-1 text-xs leading-6 text-muted">
            {pickLang(
              lang,
              "برای کنترل دقیق هزینهٔ پرداخت بر اساس مصرف، سقف ماهانه تعیین کنید تا در رسیدن به ۵۰٪ و ۸۰٪ هشدار ببینید و در ۱۰۰٪ اجرا به‌صورت ایمن متوقف شود.",
              "حدّد سقفاً شهرياً للتحكّم الدقيق بتكاليف الدفع حسب الاستخدام مع تنبيهات عند ٥٠٪ و٨٠٪ وإيقاف آمن عند ١٠٠٪.",
              "Set a monthly budget cap for pay-as-you-go usage with 50% and 80% alerts and a safe automatic stop at 100%.",
            )}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs">
          <div className="text-[10px] font-semibold text-muted">
            {pickLang(lang, "مصرف ۳۰ روز اخیر", "استهلاك آخر ٣٠ يوماً", "Last 30 days spend")}
          </div>
          <div className="mt-0.5 text-sm font-black text-fg">
            {formatDisplayMoney(status.spentToman, currency, usdToTomanRate, lang)}
            {status.capToman !== null && (
              <span className="ms-1.5 text-xs font-semibold text-muted">
                / {formatDisplayMoney(status.capToman, currency, usdToTomanRate, lang)}
              </span>
            )}
          </div>
        </div>
      </div>

      {status.capToman !== null && (
        <div className="space-y-1.5">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-3">
            <div
              className={`h-full rounded-full transition-all ${
                status.alertLevel === "100"
                  ? "bg-danger"
                  : status.alertLevel === "80"
                    ? "bg-warning"
                    : "bg-primary"
              }`}
              style={{ width: `${Math.min(100, status.percent)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>{formatLocalizedNumber(status.percent, lang)}٪</span>
            {status.remainingToman !== null && (
              <span>
                {pickLang(lang, "باقی‌مانده:", "المتبقي:", "Remaining:")}{" "}
                <strong className="text-fg">
                  {formatDisplayMoney(status.remainingToman, currency, usdToTomanRate, lang)}
                </strong>
              </span>
            )}
          </div>
        </div>
      )}

      {alertBanner && (
        <div role="status" className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${alertBanner.tone}`}>
          {alertBanner.text}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {PRESET_CAPS_TOMAN.map((preset) => {
          const active = status.capToman === preset;
          return (
            <button
              key={preset ?? "none"}
              type="button"
              disabled={saving}
              onClick={() => void save(preset)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                active
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-fg"
              }`}
            >
              {preset === null
                ? pickLang(lang, "بدون سقف", "بلا حد", "No cap")
                : formatDisplayMoney(preset, currency, usdToTomanRate, lang)}
            </button>
          );
        })}
      </div>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = capInput.trim();
          if (!trimmed) {
            void save(null);
            return;
          }
          const parsed = Number(trimmed);
          if (Number.isFinite(parsed)) void save(Math.round(parsed));
        }}
      >
        <input
          type="number"
          min={10_000}
          max={500_000_000}
          step={50_000}
          dir="ltr"
          disabled={saving}
          value={capInput}
          onChange={(e) => setCapInput(e.target.value)}
          placeholder={pickLang(lang, "سقف دلخواه به تومان (مثلاً 500000)", "حد مخصّص بالتومان (مثلاً 500000)", "Custom cap in Toman (e.g. 500000)")}
          className="input !min-h-9 w-64 text-xs"
        />
        <button type="submit" disabled={saving} className="btn-primary btn-sm">
          {saving ? "…" : pickLang(lang, "ذخیرهٔ سقف", "حفظ الحد", "Save cap")}
        </button>
      </form>

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            notice.ok
              ? "border-success-line bg-success-soft text-success-fg"
              : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {notice.text}
        </div>
      )}
    </section>
  );
}
