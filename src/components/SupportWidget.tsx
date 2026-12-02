"use client";

import { useState } from "react";
import { useLanguage, type AppLanguage } from "./LanguageProvider";
import { Icon } from "./ui/Icon";

const STAGE_GUIDES: Record<AppLanguage, { id: string; title: string; answer: string }[]> = {
  fa: [
    {
      id: "idea",
      title: "شروع و نوشتن ایده",
      answer: "کافی است نوع محصول (وب‌سایت، وب‌اپلیکیشن یا اپ اندروید) را انتخاب کرده و در ۲ خط کارکرد آن را بنویسید یا از الگوهای آماده استفاده کنید.",
    },
    {
      id: "agents",
      title: "ساخت کد و بازیابی مراحل",
      answer: "خروجی هر یک از ۶ ایجنت به‌صورت خودکار ذخیره (Checkpoint) می‌شود؛ در صورت بروز خطا در مراحل بعدی می‌توانید از همان مرحله ادامه دهید.",
    },
    {
      id: "quota",
      title: "سهمیه توکن و خرید بسته اضافی",
      answer: "اگر سهمیه ۵ ساعته یا هفتگی تمام شد، از بخش «طرح‌ها ← خرید توکن اضافی» بسته توکن تهیه کنید یا در طرح پلاس/حرفه‌ای کلید API شخصی (BYOK) وارد کنید.",
    },
    {
      id: "payment",
      title: "پرداخت بانکی و ارز دیجیتال",
      answer: "کاربران فارسی از طریق درگاه بانکی شتاب یا ارز دیجیتال (USDT TRC20 / TON) می‌توانند اشتراک یا توکن اضافی بخرند.",
    },
  ],
  ar: [
    {
      id: "idea",
      title: "البدء وكتابة الفكرة",
      answer: "اختر نوع المنتج (موقع، تطبيق ويب، أو تطبيق أندرويد) واكتب وصفاً بسيطاً أو اختر من القوالب الجاهزة.",
    },
    {
      id: "agents",
      title: "بناء الكود ونقاط الاستعادة",
      answer: "يتم حفظ مخرجات كل وكيل ذكاء اصطناعي تلقائياً، وفي حال حدوث خطأ يمكنك الاستكمال من نفس المرحلة.",
    },
    {
      id: "payment",
      title: "الدفع بالعملات الرقمية وشراء التوكن",
      answer: "يمكن للمستخدمين العرب الدفع مباشرة عبر USDT (TRC20) أو TON وتفعيل الباقة أو شراء توكن إضافي.",
    },
  ],
  en: [
    {
      id: "idea",
      title: "Getting Started",
      answer: "Choose Website, Web App, or Android App, describe your product in plain language, or pick a ready blueprint.",
    },
    {
      id: "agents",
      title: "Code Generation & Checkpoints",
      answer: "Every specialist agent saves its output as a checkpoint so if any later stage fails, you can resume right from that stage.",
    },
    {
      id: "payment",
      title: "Crypto Payments & Token Top-Up",
      answer: "International users can upgrade plans or buy extra token packs via Crypto (USDT TRC20 / TON) from the Pricing page.",
    },
  ],
};

export function SupportWidget() {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [selectedGuide, setSelectedGuide] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guides = STAGE_GUIDES[lang];
  const activeGuide = guides.find((g) => g.id === selectedGuide);

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: email.trim() || undefined,
          stage: selectedGuide ?? "general",
          language: lang,
          message,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "ارسال پیام ناموفق بود.");
      setMessage("");
      setSent(
        lang === "en"
          ? "Your message was sent to our support team!"
          : lang === "ar"
            ? "تم إرسال رسالتك إلى فريق الدعم!"
            : "پیام شما با موفقیت برای تیم پشتیبانی ارسال شد!",
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed bottom-5 end-5 z-50">
      {open && (
        <div className="mb-3 w-80 overflow-hidden rounded-2xl border border-primary-line bg-surface shadow-pop sm:w-96">
          <div className="flex items-center justify-between gap-2 bg-primary px-4 py-3 text-primary-fg">
            <div className="flex items-center gap-2">
              <span className="ai-pulse-ring size-2 rounded-full bg-emerald-200" />
              <span className="text-xs font-extrabold">
                {lang === "en" ? "Smart AI Support" : lang === "ar" ? "الدعم الذكي المباشر" : "پشتیبانی هوشمند Idea2App"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="بستن پشتیبانی"
              className="rounded-md p-1 hover:bg-white/15"
            >
              <Icon name="x" size={15} />
            </button>
          </div>

          <div className="max-h-[28rem] space-y-3 overflow-y-auto p-4 text-xs">
            <p className="text-muted">
              {lang === "en"
                ? "Pick a topic for instant help or message our support engineers:"
                : lang === "ar"
                  ? "اختر موضوعاً للمساعدة الفورية أو راسل فريق الدعم:"
                  : "برای راهنمایی فوری یکی از مراحل زیر را انتخاب کنید یا مستقیم به پشتیبان پیام دهید:"}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {guides.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGuide(g.id === selectedGuide ? null : g.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    selectedGuide === g.id
                      ? "border-primary bg-primary-soft text-primary-soft-fg"
                      : "border-line bg-surface-2 text-fg-2 hover:border-primary-line"
                  }`}
                >
                  {g.title}
                </button>
              ))}
            </div>

            {activeGuide && (
              <div className="rounded-xl border border-primary-line/60 bg-primary-soft/40 p-3 leading-6 text-fg">
                <strong className="block text-primary-soft-fg">{activeGuide.title}</strong>
                <p className="mt-1">{activeGuide.answer}</p>
              </div>
            )}

            <form onSubmit={submitTicket} className="space-y-2 border-t border-line pt-3">
              <div className="font-bold text-fg">
                {lang === "en" ? "Contact Human Support" : lang === "ar" ? "التواصل مع الدعم البشري" : "ارسال پیام به پشتیبان"}
              </div>
              <input
                type="email"
                dir="ltr"
                className="input !py-1.5 text-xs"
                placeholder={lang === "en" ? "Your email (if signed out)" : "ایمیل شما (در صورت عدم ورود)"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <textarea
                required
                minLength={5}
                maxLength={2000}
                rows={3}
                className="input resize-none text-xs leading-6"
                placeholder={lang === "en" ? "How can we help?" : lang === "ar" ? "كيف يمكننا مساعدتك؟" : "سؤال یا مشکل خود را بنویسید…"}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
              {error && <p className="text-[11px] text-danger-fg">{error}</p>}
              {sent && <p className="text-[11px] font-semibold text-success-fg">{sent}</p>}
              <button type="submit" className="btn-primary btn-sm w-full" disabled={busy || message.trim().length < 5}>
                <Icon name="sparkles" size={14} />
                {busy ? "…" : lang === "en" ? "Send to Support" : lang === "ar" ? "إرسال للدعم" : "ارسال به پشتیبانی"}
              </button>
            </form>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="btn-primary inline-flex items-center gap-2 rounded-full !px-4 !py-3 shadow-pop"
      >
        <Icon name="sparkles" size={16} />
        <span className="text-xs font-extrabold">
          {lang === "en" ? "Smart Support" : lang === "ar" ? "الدعم الذكي" : "پشتیبانی هوشمند"}
        </span>
      </button>
    </div>
  );
}
