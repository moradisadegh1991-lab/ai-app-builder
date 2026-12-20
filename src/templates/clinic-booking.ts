import { buildTemplateBaseFiles } from "./shared";
import type { PersianStarterTemplate } from "./types";

const APP_TSX = `import { useMemo, useState } from "react";
import { formatToman, isValidIranMobile, upcomingShamsiDays } from "./utils/persian";

interface ServiceItem {
  id: string;
  title: string;
  specialist: string;
  durationMin: number;
  priceToman: number;
}

const SERVICES: ServiceItem[] = [
  {
    id: "skin-consult",
    title: "مشاوره تخصصی پوست و جوانسازی",
    specialist: "دکتر سارا نادری",
    durationMin: 30,
    priceToman: 450_000,
  },
  {
    id: "laser-session",
    title: "جلسه لیزر و مراقبت ترمیمی",
    specialist: "دکتر مریم کریمی",
    durationMin: 45,
    priceToman: 890_000,
  },
  {
    id: "dental-check",
    title: "معاینه و جرم‌گیری دیجیتال دندان",
    specialist: "دکتر امیرحسین راد",
    durationMin: 40,
    priceToman: 1_250_000,
  },
];

const TIME_SLOTS = ["۰۹:۳۰", "۱۰:۳۰", "۱۲:۰۰", "۱۵:۰۰", "۱۶:۳۰", "۱۸:۰۰"];

export default function App() {
  const days = useMemo(() => upcomingShamsiDays(6), []);
  const [serviceId, setServiceId] = useState<string>(SERVICES[0].id);
  const [selectedDayIso, setSelectedDayIso] = useState<string>(days[0]?.iso ?? "");
  const [selectedSlot, setSelectedSlot] = useState<string>(TIME_SLOTS[1]);

  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);

  const selectedService = SERVICES.find((s) => s.id === serviceId) ?? SERVICES[0];
  const selectedDay = days.find((d) => d.iso === selectedDayIso) ?? days[0];

  function handleRequestOtp() {
    setErrorMsg(null);
    setConfirmedMsg(null);
    if (fullName.trim().length < 3) {
      setErrorMsg("لطفاً نام و نام خانوادگی مراجعه‌کننده را وارد کنید.");
      return;
    }
    if (!isValidIranMobile(mobile)) {
      setErrorMsg("شماره موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).");
      return;
    }
    setOtpRequested(true);
  }

  function handleConfirmBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    const cleanedOtp = otpCode.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/\\D/g, "");
    if (cleanedOtp.length < 4) {
      setErrorMsg("لطفاً کد تایید پیامکی ۴ تا ۶ رقمی را وارد کنید (در حالت آزمایشی هر کد ۴ رقمی معتبر است).");
      return;
    }
    setConfirmedMsg(
      \`نوبت \${selectedService.title} با \${selectedService.specialist} برای تاریخ \${selectedDay?.label ?? ""} ساعت \${selectedSlot} به نام \${fullName.trim()} با موفقیت ثبت شد.\`,
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4">
          <div className="text-start">
            <h1 className="text-lg font-extrabold text-white">کلینیک تخصصی آریا</h1>
            <p className="text-xs text-slate-400">نوبت‌دهی آنلاین با تقویم شمسی و تایید پیامکی</p>
          </div>
          <span className="rounded-full border border-cyan-400/30 bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-200">
            پاسخگویی: ۰۲۱-۸۸۰۰۱۲۳۴
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-8 lg:grid-cols-12">
        <section className="space-y-6 lg:col-span-7">
          <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-5 text-start">
            <h2 className="text-base font-bold text-white">۱. انتخاب خدمت و پزشک</h2>
            <div className="mt-4 space-y-3">
              {SERVICES.map((service) => {
                const active = service.id === serviceId;
                return (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => setServiceId(service.id)}
                    className={\`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-start transition \${
                      active
                        ? "border-cyan-400 bg-cyan-500/10"
                        : "border-white/10 bg-slate-950/70 hover:border-white/25"
                    }\`}
                  >
                    <div>
                      <p className="text-sm font-bold text-white">{service.title}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {service.specialist} • مدت زمان: {service.durationMin} دقیقه
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-extrabold text-cyan-300">
                      {formatToman(service.priceToman)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-5 text-start">
            <h2 className="text-base font-bold text-white">۲. انتخاب روز (تقویم شمسی) و ساعت حضور</h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {days.map((day) => {
                const active = day.iso === selectedDayIso;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => setSelectedDayIso(day.iso)}
                    className={\`rounded-xl border px-3 py-2.5 text-center text-xs transition \${
                      active
                        ? "border-cyan-400 bg-cyan-500/15 font-bold text-white"
                        : "border-white/10 bg-slate-950 text-slate-300 hover:border-white/25"
                    }\`}
                  >
                    {day.weekday}
                  </button>
                );
              })}
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold text-slate-300">ساعت‌های آزاد در {selectedDay?.label}:</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {TIME_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={\`rounded-xl px-3.5 py-2 text-xs font-bold transition \${
                      selectedSlot === slot
                        ? "bg-cyan-400 text-slate-950"
                        : "border border-white/15 bg-slate-950 text-slate-200 hover:border-cyan-400/50"
                    }\`}
                  >
                    ساعت {slot}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <aside className="lg:col-span-5">
          <div className="sticky top-6 rounded-3xl border border-white/10 bg-slate-900/90 p-5 text-start">
            <h2 className="text-base font-bold text-white">۳. ورود با کد یک‌بارمصرف و تایید نوبت</h2>
            <div className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-slate-950 p-4 text-xs">
              <p className="font-bold text-cyan-300">{selectedService.title}</p>
              <p className="text-slate-300">متخصص: {selectedService.specialist}</p>
              <p className="text-slate-300">تاریخ شمسی: {selectedDay?.label}</p>
              <p className="text-slate-300">ساعت مراجعه: {selectedSlot}</p>
              <p className="border-t border-white/10 pt-2 font-bold text-white">
                تعرفه ویزیت: {formatToman(selectedService.priceToman)}
              </p>
            </div>

            <form onSubmit={handleConfirmBooking} className="mt-4 space-y-3">
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="نام و نام خانوادگی مراجعه‌کننده"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
              <div className="flex gap-2">
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="شماره موبایل (۰۹۱۲...)"
                  className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  className="shrink-0 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
                >
                  ارسال کد
                </button>
              </div>

              {otpRequested ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-cyan-200">
                    کد تایید به شماره {mobile} ارسال شد. لطفاً کد را وارد کنید:
                  </p>
                  <input
                    type="text"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="کد تایید پیامکی (مثال: ۱۲۳۴)"
                    className="w-full rounded-xl border border-cyan-400/40 bg-slate-950 px-3.5 py-2.5 text-center text-sm tracking-widest text-white placeholder:text-slate-500"
                  />
                </div>
              ) : null}

              {errorMsg ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {errorMsg}
                </p>
              ) : null}
              {confirmedMsg ? (
                <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-6 text-emerald-200">
                  {confirmedMsg}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={!otpRequested}
                className="w-full rounded-xl bg-cyan-400 px-4 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                تایید نهایی و دریافت کد رهگیری
              </button>
            </form>
          </div>
        </aside>
      </main>
    </div>
  );
}
`;

export const CLINIC_BOOKING_TEMPLATE: PersianStarterTemplate = {
  slug: "clinic-booking",
  titleFa: "سامانه نوبت‌دهی کلینیک و سالن زیبایی",
  categoryFa: "نوبت‌دهی و خدمات",
  taglineFa: "انتخابگر تقویم جلالی، انتخاب متخصص و فرم ورود با کد یک‌بارمصرف پیامکی",
  descriptionFa: "قالب نوبت‌دهی آنلاین فارسی برای کلینیک‌های پزشکی، دندانپزشکی و سالن‌های زیبایی.",
  accentColor: "#22d3ee",
  featuresFa: [
    "انتخاب خدمت و پزشک به همراه تعرفه تومان",
    "تقویم روزهای آینده به فرمت دقیق شمسی",
    "انتخاب بازه زمانی آزاد و تایید شماره موبایل با کد پیامکی",
    "چیدمان واکنش‌گرا و کاملاً راست‌به‌چپ",
  ],
  files: {
    ...buildTemplateBaseFiles({
      slug: "clinic-booking",
      titleFa: "کلینیک تخصصی آریا | سامانه نوبت‌دهی آنلاین",
      descriptionFa: "رزرو اینترنتی نوبت پزشک و خدمات زیبایی با تقویم شمسی و تایید پیامکی.",
    }),
    "src/App.tsx": APP_TSX,
  },
};
