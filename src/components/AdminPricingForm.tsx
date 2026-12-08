"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang } from "@/lib/i18n";

type Entry = {
  key: string;
  price: { inputTomanPerMillion: number; outputTomanPerMillion: number; updatedAt: string };
  source?: "environment" | "saved";
};

export function AdminPricingForm({ initialEntries }: { initialEntries: Entry[] }) {
  const { lang } = useLanguage();
  const [entries, setEntries] = useState(initialEntries);
  const [model, setModel] = useState("google/gemini-2.5-pro");
  const initial = initialEntries.find((entry) => entry.key === "liara:google/gemini-2.5-pro");
  const [input, setInput] = useState(initial ? String(initial.price.inputTomanPerMillion) : "");
  const [output, setOutput] = useState(initial ? String(initial.price.outputTomanPerMillion) : "");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/ai-pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          inputTomanPerMillion: Number(input),
          outputTomanPerMillion: Number(output),
        }),
      });
      if (!response.ok) {
        throw new Error(
          pickLang(
            lang,
            "ثبت نرخ انجام نشد؛ مقادیر و دسترسی را بررسی کنید.",
            "تعذّر حفظ السعر؛ تحقّق من القيم والصلاحيات.",
            "Failed to save tariff; check values and permissions.",
          ),
        );
      }
      const { price } = await response.json();
      setEntries((previous) => [
        ...previous.filter((x) => x.key !== `liara:${model}`),
        { key: `liara:${model}`, price, source: "saved" },
      ]);
      setMessage(
        pickLang(
          lang,
          "نرخ ذخیره شد و برای درخواست‌های بعدی اعمال می‌شود.",
          "تم حفظ السعر وسيُطبَّق على الطلبات القادمة.",
          "Tariff saved and will apply to upcoming requests.",
        ),
      );
    } catch {
      setMessage(
        pickLang(
          lang,
          "ثبت نرخ انجام نشد؛ دوباره تلاش کنید.",
          "تعذّر حفظ السعر؛ حاول مجدداً.",
          "Could not save tariff; please try again.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} className="panel mt-6 grid gap-4 p-6">
        <label className="grid gap-1">
          {pickLang(lang, "ارائه‌دهنده", "المزوّد", "Provider")}
          <input value="Liara AI Gateway" disabled className="input" dir="ltr" />
        </label>
        <label className="grid gap-1">
          {pickLang(lang, "شناسه دقیق مدل", "المعرّف الدقيق للنموذج", "Exact Model ID")}
          <input
            required
            maxLength={200}
            pattern="[a-zA-Z0-9._/-]+"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="input"
            dir="ltr"
          />
        </label>
        <label className="grid gap-1">
          {pickLang(
            lang,
            "هر یک میلیون توکن ورودی (تومان)",
            "لكل مليون رمز إدخال (تومان)",
            "Per 1M Input Tokens (Toman)",
          )}
          <input
            required
            type="number"
            min="0.000001"
            max="1000000000000"
            step="any"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="input"
            dir="ltr"
          />
        </label>
        <label className="grid gap-1">
          {pickLang(
            lang,
            "هر یک میلیون توکن خروجی (تومان)",
            "لكل مليون رمز إخراج (تومان)",
            "Per 1M Output Tokens (Toman)",
          )}
          <input
            required
            type="number"
            min="0.000001"
            max="1000000000000"
            step="any"
            value={output}
            onChange={(e) => setOutput(e.target.value)}
            className="input"
            dir="ltr"
          />
        </label>
        <button disabled={saving} className="btn btn-primary" type="submit">
          {saving
            ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
            : pickLang(lang, "ذخیره نرخ", "حفظ السعر", "Save Tariff")}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
      <section className="panel mt-6 p-6">
        <h2 className="font-bold">
          {pickLang(lang, "نرخ‌های ثبت‌شده", "الأسعار المسجّلة", "Recorded Tariffs")}
        </h2>
        {entries.length === 0 ? (
          <p className="mt-3 text-muted">
            {pickLang(
              lang,
              "هنوز نرخی تأیید نشده است.",
              "لم يتم اعتماد أي سعر بعد.",
              "No tariffs have been verified yet.",
            )}
          </p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {entries.map((entry) => (
              <li key={entry.key} className="border-b py-2">
                <span dir="ltr">{entry.key}</span>{" "}
                {entry.source === "environment"
                  ? pickLang(lang, "(پیش‌فرض تخمینی)", "(افتراضي تقديري)", "(Estimated default)")
                  : pickLang(lang, "(ثبت مدیر)", "(معتمد من المدير)", "(Admin saved)")}
                :{" "}
                {pickLang(
                  lang,
                  `ورودی ${formatLocalizedNumber(entry.price.inputTomanPerMillion, lang)}، خروجی ${formatLocalizedNumber(entry.price.outputTomanPerMillion, lang)} تومان / میلیون توکن`,
                  `الإدخال ${formatLocalizedNumber(entry.price.inputTomanPerMillion, lang)}، الإخراج ${formatLocalizedNumber(entry.price.outputTomanPerMillion, lang)} تومان / مليون رمز`,
                  `input ${formatLocalizedNumber(entry.price.inputTomanPerMillion, lang)}, output ${formatLocalizedNumber(entry.price.outputTomanPerMillion, lang)} Toman / 1M tokens`,
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
