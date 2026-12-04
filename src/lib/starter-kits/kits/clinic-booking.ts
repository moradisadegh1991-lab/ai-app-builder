import type { StarterKitDefinition } from "../types";

const DATA_TS = `export interface ClinicService {
  id: string;
  name: string;
  specialist: string;
  durationMin: number;
  price: number;
  category: string;
  description: string;
}

export interface Appointment {
  id: string;
  serviceName: string;
  specialist: string;
  dateLabel: string;
  timeSlot: string;
  patientName: string;
  phone: string;
  price: number;
  status: "تأییدشده" | "در انتظار" | "انجام‌شده";
}

export const CLINIC_INFO = {
  name: "کلینیک تخصصی مهرآوا",
  subtitle: "رزرو آنلاین نوبت بدون معطلی · یادآوری پیامکی و تعرفه شفاف",
  address: "تهران، خیابان شریعتی، بالاتر از میرداماد، پلاک ۱۲۰",
  hours: "شنبه تا پنجشنبه ۹:۰۰ تا ۲۰:۰۰",
};

export const SERVICES: ClinicService[] = [
  {
    id: "srv-1",
    name: "ویزیت و مشاوره تخصصی پوست",
    specialist: "دکتر مریم رادمنش",
    durationMin: 30,
    price: 450_000,
    category: "پوست و مو",
    description: "بررسی کامل وضعیت پوست و تنظیم برنامه مراقبتی اختصاصی.",
  },
  {
    id: "srv-2",
    name: "پاکسازی و فیشیال عمقی VIP",
    specialist: "سارا شریفی",
    durationMin: 60,
    price: 1_250_000,
    category: "پوست و مو",
    description: "آبرسانی عمقی، لایه‌برداری ملایم و ماسک ترمیمی با مواد استاندارد.",
  },
  {
    id: "srv-3",
    name: "معاینه و جرم‌گیری دندان",
    specialist: "دکتر بهرام نادری",
    durationMin: 45,
    price: 980_000,
    category: "دندانپزشکی",
    description: "معاینه دقیق لثه و دندان همراه با بروساژ و فلورایدتراپی.",
  },
  {
    id: "srv-4",
    name: "مشاوره تغذیه و رژیم درمانی",
    specialist: "دکتر نیلوفر حیدری",
    durationMin: 40,
    price: 520_000,
    category: "تغذیه و سلامت",
    description: "آنالیز ترکیب بدن و تدوین برنامه غذایی متناسب با سبک زندگی شما.",
  },
];

export const UPCOMING_DAYS = [
  { key: "d1", label: "فردا · ۱۴ اردیبهشت" },
  { key: "d2", label: "پس‌فردا · ۱۵ اردیبهشت" },
  { key: "d3", label: "دوشنبه · ۱۶ اردیبهشت" },
  { key: "d4", label: "سه‌شنبه · ۱۷ اردیبهشت" },
];

export const TIME_SLOTS = ["۰۹:۳۰", "۱۰:۳۰", "۱۱:۳۰", "۱۵:۰۰", "۱۶:۳۰", "۱۸:۰۰"];

export const INITIAL_APPOINTMENTS: Appointment[] = [
  {
    id: "APT-101",
    serviceName: "ویزیت و مشاوره تخصصی پوست",
    specialist: "دکتر مریم رادمنش",
    dateLabel: "فردا · ۱۴ اردیبهشت",
    timeSlot: "۱۰:۳۰",
    patientName: "الهام صادقی",
    phone: "۰۹۱۲۱۱۱۲۲۳۳",
    price: 450_000,
    status: "تأییدشده",
  },
  {
    id: "APT-102",
    serviceName: "معاینه و جرم‌گیری دندان",
    specialist: "دکتر بهرام نادری",
    dateLabel: "پس‌فردا · ۱۵ اردیبهشت",
    timeSlot: "۱۶:۳۰",
    patientName: "رضا قاسمی",
    phone: "۰۹۱۹۴۴۴۵۵۶۶",
    price: 980_000,
    status: "در انتظار",
  },
];
`;

const APP_TSX = `import { useState } from "react";
import { Calendar, CheckCircle2, Clock, MapPin, Phone, Sparkles, User } from "lucide-react";
import { formatToman, toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import {
  CLINIC_INFO,
  INITIAL_APPOINTMENTS,
  SERVICES,
  TIME_SLOTS,
  UPCOMING_DAYS,
  type Appointment,
  type ClinicService,
} from "./data";

type Tab = "book" | "appointments";
const STORAGE_KEY = "clinic-appointments-v1";

export default function App() {
  const [tab, setTab] = useState<Tab>("book");
  const [selectedService, setSelectedService] = useState<ClinicService>(SERVICES[0]!);
  const [selectedDay, setSelectedDay] = useState(UPCOMING_DAYS[0]!.label);
  const [selectedTime, setSelectedTime] = useState(TIME_SLOTS[0]!);
  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    loadJSON<Appointment[]>(STORAGE_KEY, INITIAL_APPOINTMENTS),
  );

  function saveAppointments(next: Appointment[]) {
    setAppointments(next);
    saveJSON(STORAGE_KEY, next);
  }

  function handleReserve(e: React.FormEvent) {
    e.preventDefault();
    if (patientName.trim().length < 2 || phone.trim().length < 8) {
      setError("لطفاً نام مراجعه‌کننده و شماره موبایل معتبر را وارد کنید.");
      return;
    }
    const id = "APT-" + String(103 + appointments.length);
    const created: Appointment = {
      id,
      serviceName: selectedService.name,
      specialist: selectedService.specialist,
      dateLabel: selectedDay,
      timeSlot: selectedTime,
      patientName: patientName.trim(),
      phone: phone.trim(),
      price: selectedService.price,
      status: "تأییدشده",
    };
    saveAppointments([created, ...appointments]);
    setPatientName("");
    setPhone("");
    setError("");
    setConfirmedId(id);
    setTab("appointments");
  }

  function toggleStatus(id: string) {
    saveAppointments(
      appointments.map((apt) =>
        apt.id === id
          ? {
              ...apt,
              status:
                apt.status === "در انتظار"
                  ? "تأییدشده"
                  : apt.status === "تأییدشده"
                    ? "انجام‌شده"
                    : "در انتظار",
            }
          : apt,
      ),
    );
  }

  return (
    <div className="min-h-screen bg-surface text-ink" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-primary text-white">
              <Calendar size={20} />
            </span>
            <div>
              <h1 className="text-base font-extrabold">{CLINIC_INFO.name}</h1>
              <p className="hidden text-xs text-ink-muted sm:block">{CLINIC_INFO.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("book")}
              className={
                "rounded-xl px-3.5 py-2 text-xs font-bold transition " +
                (tab === "book" ? "bg-primary text-white" : "bg-surface-muted text-ink")
              }
            >
              رزرو نوبت
            </button>
            <button
              type="button"
              onClick={() => setTab("appointments")}
              className={
                "rounded-xl px-3.5 py-2 text-xs font-bold transition " +
                (tab === "appointments" ? "bg-primary text-white" : "bg-surface-muted text-ink")
              }
            >
              نوبت‌های من ({toFaDigits(appointments.length)})
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {confirmedId && (
          <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600" />
              نوبت شما با کد {toFaDigits(confirmedId)} ثبت و تأیید شد.
            </span>
            <button type="button" onClick={() => setConfirmedId(null)} className="underline">
              بستن
            </button>
          </div>
        )}

        {tab === "book" ? (
          <div className="grid gap-6 lg:grid-cols-5">
            <section className="space-y-3 lg:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold sm:text-base">۱. انتخاب خدمت و متخصص</h2>
                <span className="text-xs text-ink-muted">{toFaDigits(SERVICES.length)} خدمت فعال</span>
              </div>

              <div className="grid gap-3">
                {SERVICES.map((service) => {
                  const active = selectedService.id === service.id;
                  return (
                    <button
                      key={service.id}
                      type="button"
                      onClick={() => setSelectedService(service)}
                      className={
                        "flex flex-col gap-2 rounded-xl border p-4 text-start transition " +
                        (active
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                          : "border-border bg-card hover:border-primary/40")
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                            {service.category}
                          </span>
                          <h3 className="mt-1.5 text-sm font-extrabold">{service.name}</h3>
                        </div>
                        <span className="text-sm font-black text-primary">{formatToman(service.price)}</span>
                      </div>
                      <p className="text-xs leading-6 text-ink-muted">{service.description}</p>
                      <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <User size={12} />
                          {service.specialist}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} />
                          {toFaDigits(service.durationMin)} دقیقه
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-4 py-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={14} className="text-primary" />
                  {CLINIC_INFO.address}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={14} className="text-primary" />
                  {CLINIC_INFO.hours}
                </span>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 shadow-xs lg:col-span-2">
              <div className="mb-4 flex items-center gap-2 border-b border-border pb-3">
                <Sparkles size={16} className="text-primary" />
                <h2 className="text-sm font-extrabold">۲. انتخاب زمان و ثبت نوبت</h2>
              </div>

              <form onSubmit={handleReserve} className="space-y-4">
                <div className="rounded-xl bg-surface-muted p-3 text-xs">
                  <div className="font-bold text-ink">{selectedService.name}</div>
                  <div className="mt-1 flex items-center justify-between text-ink-muted">
                    <span>{selectedService.specialist}</span>
                    <span className="font-extrabold text-primary">{formatToman(selectedService.price)}</span>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-bold">روز مراجعه (تقویم شمسی)</label>
                  <div className="grid grid-cols-2 gap-2">
                    {UPCOMING_DAYS.map((day) => (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() => setSelectedDay(day.label)}
                        className={
                          "rounded-xl border px-2.5 py-2 text-xs font-semibold transition " +
                          (selectedDay === day.label
                            ? "border-primary bg-primary text-white"
                            : "border-border bg-surface text-ink hover:border-primary/40")
                        }
                      >
                        {day.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-bold">ساعت حضور</label>
                  <div className="grid grid-cols-3 gap-2">
                    {TIME_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedTime(slot)}
                        className={
                          "rounded-xl border py-2 text-xs font-bold transition " +
                          (selectedTime === slot
                            ? "border-primary bg-primary text-white"
                            : "border-border bg-surface text-ink hover:border-primary/40")
                        }
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <input
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="نام و نام خانوادگی مراجعه‌کننده"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                  />
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="شماره موبایل (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                  />
                </div>

                {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

                <button
                  type="submit"
                  className="w-full rounded-xl bg-primary py-3 text-xs font-extrabold text-white transition hover:opacity-90"
                >
                  تأیید و رزرو نوبت ({selectedTime})
                </button>
              </form>
            </section>
          </div>
        ) : (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">داشبورد نوبت‌های ثبت‌شده</h2>
              <button
                type="button"
                onClick={() => setTab("book")}
                className="rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-white"
              >
                + ثبت نوبت جدید
              </button>
            </div>
            <div className="grid gap-3">
              {appointments.map((apt) => (
                <div
                  key={apt.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary">{toFaDigits(apt.id)}</span>
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold">
                        {apt.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold">{apt.serviceName}</h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                      <span>{apt.specialist}</span>
                      <span>·</span>
                      <span>
                        {apt.dateLabel} ساعت {apt.timeSlot}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} />
                        {apt.patientName} ({apt.phone})
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-black text-primary">{formatToman(apt.price)}</span>
                    <button
                      type="button"
                      onClick={() => toggleStatus(apt.id)}
                      className="rounded-xl border border-border bg-surface-muted px-3 py-1.5 text-xs font-bold hover:border-primary"
                    >
                      تغییر وضعیت
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
`;

export const CLINIC_BOOKING_KIT: StarterKitDefinition = {
  id: "clinic-booking",
  title: "سامانه نوبت‌دهی کلینیک و سالن",
  subtitle: "معرفی خدمات و تعرفه تومانی، انتخاب روز و ساعت شمسی و داشبورد مدیریت نوبت‌ها",
  category: "booking",
  badge: "آماده اجرا",
  icon: "clock",
  kind: "website",
  defaultTemplate: "web",
  needsCloud: false,
  designStyle: "minimal-clean",
  primaryColor: "#087a63",
  highlights: ["انتخاب خدمت و متخصص با تعرفه تومانی", "انتخاب روز شمسی و ساعت حضور", "داشبورد مدیریت و تغییر وضعیت نوبت"],
  screenNames: ["انتخاب خدمت و رزرو نوبت", "داشبورد نوبت‌های ثبت‌شده"],
  idea: "یک سامانه نوبت‌دهی آنلاین حرفه‌ای برای کلینیک، سالن یا مرکز مشاوره با فهرست خدمات و تعرفه تومانی، انتخاب متخصص، انتخاب روز شمسی و بازه زمانی و داشبورد مدیریت و تغییر وضعیت نوبت‌ها.",
  spec: {
    appName: "کلینیک تخصصی مهرآوا",
    summary:
      "سامانه نوبت‌دهی آنلاین با فهرست خدمات و تعرفه‌های تومانی، انتخاب متخصص و زمان حضور به تاریخ شمسی و پنل پیگیری نوبت‌ها.",
    language: "fa",
    targetUsers: "بیماران و مراجعه‌کنندگان کلینیک‌ها، مطب‌ها و سالن‌های خدماتی",
    screens: [
      {
        name: "انتخاب خدمت و رزرو نوبت",
        purpose: "انتخاب سرویس درمانی/زیبایی، روز شمسی، ساعت و ثبت مشخصات مراجعه‌کننده",
        elements: ["فهرست خدمات و تعرفه", "انتخاب روز شمسی", "انتخاب ساعت حضور", "فرم ثبت نوبت"],
      },
      {
        name: "داشبورد نوبت‌های ثبت‌شده",
        purpose: "مشاهده نوبت‌های رزروشده و تغییر وضعیت (در انتظار، تأییدشده، انجام‌شده)",
        elements: ["فهرست نوبت‌ها", "کد پیگیری", "دکمه تغییر وضعیت"],
      },
    ],
    features: [
      "نمایش خدمات با نام متخصص، مدت زمان و تعرفه تومانی",
      "انتخاب سریع روز شمسی و بازه زمانی حضور",
      "ثبت فوری نوبت با صدور کد پیگیری",
      "داشبورد مدیریت نوبت‌ها با تغییر وضعیت ۱-کلیکی",
    ],
    dataModel: [
      {
        entity: "Appointment",
        fields: [
          { name: "serviceName", type: "string" },
          { name: "dateLabel", type: "string" },
          { name: "timeSlot", type: "string" },
          { name: "patientName", type: "string" },
          { name: "status", type: "string" },
        ],
      },
    ],
    needsBackend: false,
    backendReason: "نوبت‌ها به‌صورت فوری ذخیره می‌شوند و در صورت نیاز به پیامک یا دیتابیس مرکزی قابل اتصال به سرور هستند.",
    devicePermissions: [],
    designNotes: "سبک مینیمال تمیز با رنگ زمردی آرامش‌بخش، خوانایی بالا و تجربه رزرو دو مرحله‌ای.",
    designStyle: "minimal-clean",
    valueProposition: "حذف تماس‌های تکراری و رزرو ۲۴ ساعته نوبت در کمتر از ۳۰ ثانیه",
    userFlows: ["انتخاب خدمت و رزرو نوبت ← داشبورد نوبت‌های ثبت‌شده"],
    sampleContent: ["ویزیت تخصصی پوست", "فیشیال عمقی VIP", "جرم‌گیری دندان"],
    primaryColor: "#087a63",
    starterKitId: "clinic-booking",
    businessModules: [],
  },
  libraries: ["lucide-react"],
  files: [
    { path: "src/data.ts", content: DATA_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};
