"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { Attachment } from "@/lib/attachments";
import { prepareAttachments } from "@/lib/attachments-client";
import { api, type ProviderInfo, type ProvidersResponse } from "./api";
import { AttachmentPicker } from "./AttachmentPicker";
import { Icon, type IconName } from "./ui/Icon";
import { IDEA_DRAFT_KEY } from "@/lib/idea-draft";

type Kind = "app" | "website";
type Hosting = "vps" | "vercel";
type VpsProvider = "own" | "oracle" | "gcp" | "aws";
type Template = "capacitor" | "expo";
type StepKey = "kind" | "cloud" | "hosting" | "details";
type FormMode = "simple" | "advanced";

interface StarterBlueprint {
  id: string;
  title: string;
  subtitle: string;
  icon: IconName;
  kind: Kind;
  needsCloud: boolean;
  idea: string;
}

const STARTER_BLUEPRINTS: StarterBlueprint[] = [
  {
    id: "shop",
    title: "فروشگاه و سفارش‌گیری",
    subtitle: "معرفی محصولات، دسته‌بندی، سبد خرید و ثبت سفارش",
    icon: "layers",
    kind: "website",
    needsCloud: true,
    idea: "یک وب‌سایت فروشگاهی ساده و شیک برای نمایش محصولات با دسته‌بندی، جست‌وجو، صفحه جزئیات هر محصول، سبد خرید و فرم ثبت سفارش مشتری همراه با نمایش قیمت به تومان.",
  },
  {
    id: "booking",
    title: "نوبت‌دهی و رزرو",
    subtitle: "انتخاب خدمات، زمان حضور و ثبت نوبت مشتریان",
    icon: "clock",
    kind: "website",
    needsCloud: true,
    idea: "یک سامانه نوبت‌دهی آنلاین برای کلینیک، سالن یا مشاوره با فهرست خدمات و هزینه‌ها، انتخاب روز و ساعت به تاریخ شمسی، فرم ثبت نام و شماره تماس مشتری و بخش مشاهده نوبت‌های ثبت‌شده.",
  },
  {
    id: "expense",
    title: "مدیریت هزینه و دخل‌وخرج",
    subtitle: "ثبت درآمد و خرج روزانه روی گوشی بدون نیاز به سرور",
    icon: "credit-card",
    kind: "app",
    needsCloud: false,
    idea: "یک اپلیکیشن شخصی مدیریت هزینه‌ها و درآمدها با ثبت سریع مبلغ به تومان، دسته‌بندی (خوراک، رفت‌وآمد، قبوض، پس‌انداز)، جست‌وجو، تاریخ شمسی و خلاصه وضعیت ماهانه.",
  },
  {
    id: "checklist",
    title: "گزارش و چک‌لیست روزانه",
    subtitle: "ثبت کارهای روزمره یا بازدیدهای میدانی روی موبایل",
    icon: "check-circle",
    kind: "app",
    needsCloud: false,
    idea: "یک اپلیکیشن ثبت گزارش و چک‌لیست روزانه با امکان تعریف کارها، تعیین اولویت، علامت‌زدن موارد انجام‌شده، ثبت یادداشت کوتاه و مشاهده پیشرفت روزانه.",
  },
  {
    id: "maintenance",
    title: "پیگیری درخواست و خدمات",
    subtitle: "ثبت درخواست مشتری یا تعمیرات با وضعیت انجام",
    icon: "hammer",
    kind: "app",
    needsCloud: true,
    idea: "یک اپلیکیشن ثبت و پیگیری درخواست‌های خدمات و تعمیرات با عنوان، توضیحات، سطح فوریت، تغییر وضعیت (جدید، در حال انجام، تکمیل‌شده) و تاریخچه کامل به تاریخ شمسی.",
  },
  {
    id: "portfolio",
    title: "سایت معرفی کسب‌وکار",
    subtitle: "معرفی خدمات، نمونه‌کارها، سؤالات متداول و تماس",
    icon: "globe",
    kind: "website",
    needsCloud: false,
    idea: "یک وب‌سایت حرفه‌ای معرفی کسب‌وکار و خدمات با بخش معرفی اصلی، مزایا، گالری نمونه‌کارها، پرسش‌های متداول، اطلاعات تماس و فرم ارسال پیام.",
  },
];

const EXAMPLES: Record<Kind, string[]> = {
  app: [
    "یک اپ مدیریت هزینه با ثبت درآمد، دسته‌بندی هزینه‌ها، گزارش ماهانه و نمودار",
    "اپ ثبت و پیگیری درخواست‌های تعمیرات تجهیزات کارخانه با وضعیت، اولویت و تاریخچه",
    "اپ عادت‌سازی روزانه با یادآور، شمارنده روزهای پیوسته و آمار هفتگی",
  ],
  website: [
    "سایت معرفی یک کافه با منو، گالری عکس، ساعت کاری و فرم رزرو میز",
    "سایت شخصی رزومه مهندس نگهداری و تعمیرات با نمونه‌کارها و فرم تماس",
    "سایت ثبت‌نام دوره آموزشی با معرفی دوره، سرفصل‌ها و فرم ثبت‌نام",
  ],
};

const BASE_QUESTIONS: { key: string; label: string; placeholder: string; options: string[] }[] = [
  {
    key: "audience",
    label: "چه کسانی قرار است از این برنامه استفاده کنند؟",
    placeholder: "مثلاً مشتریان فروشگاه، بیماران کلینیک یا فقط خودم",
    options: ["فقط خودم (استفاده شخصی)", "مشتریان و بازدیدکنندگان عمومی", "کارکنان و تیم داخلی"],
  },
  {
    key: "problem",
    label: "مهم‌ترین کاری که کاربر باید به سادگی انجام دهد چیست؟",
    placeholder: "مثلاً در کمتر از یک دقیقه سفارش یا نوبت ثبت کند",
    options: ["ثبت سفارش یا رزرو سریع", "مشاهده معرفی خدمات و تماس", "ثبت و پیگیری کارها و گزارش‌ها"],
  },
  {
    key: "features",
    label: "سه بخش یا امکان اصلی نسخهٔ اول چه باشد؟",
    placeholder: "مثلاً فهرست خدمات، جست‌وجو و فرم ثبت درخواست",
    options: ["جست‌وجو و دسته‌بندی", "فرم ثبت اطلاعات و فهرست سوابق", "داشبورد خلاصه آمار و گزارش"],
  },
  {
    key: "design",
    label: "چه سبک ظاهری و حس‌وحالی را می‌پسندید؟",
    placeholder: "مثلاً ساده و خلوت، رسمی و شرکتی، یا گرم و صمیمی",
    options: ["ساده، خلوت و مینیمال", "مدرن و پرانرژی", "رسمی و اداری"],
  },
];

const STEP_LABELS: Record<StepKey, string> = {
  kind: "نوع محصول",
  cloud: "زیرساخت",
  hosting: "محل انتشار",
  details: "مشخصات پروژه",
};

function Choice({
  selected,
  onClick,
  icon,
  title,
  text,
  badge,
}: {
  selected: boolean;
  onClick: () => void;
  icon: IconName;
  title: string;
  text: string;
  badge?: string;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} className="choice group">
      <span className="flex w-full items-center justify-between">
        <span
          className={`grid size-10 place-items-center rounded-lg transition ${
            selected ? "bg-primary text-primary-fg" : "bg-surface-3 text-fg-2 group-hover:text-fg"
          }`}
        >
          <Icon name={icon} size={20} />
        </span>
        <span
          className={`grid size-5 place-items-center rounded-full border transition ${
            selected ? "border-primary bg-primary text-primary-fg" : "border-line-strong"
          }`}
          aria-hidden="true"
        >
          {selected && <Icon name="check" size={12} strokeWidth={3} />}
        </span>
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-2 font-semibold text-fg">
        {title}
        {badge && <span className="badge badge-success">{badge}</span>}
      </span>
      <span className="text-xs leading-6 text-muted">{text}</span>
    </button>
  );
}

function Question({
  number,
  title,
  description,
  children,
}: {
  number: number;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="flex items-center gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-soft-fg">
          {number.toLocaleString("fa-IR")}
        </span>
        <span className="text-base font-bold text-fg">{title}</span>
      </legend>
      {description && <p className="-mt-1 text-sm leading-7 text-muted">{description}</p>}
      {children}
    </fieldset>
  );
}

/** Stepper: completed steps are ticked, the current one is highlighted. */
function Progress({ steps, activeIndex }: { steps: { key: StepKey; title: string }[]; activeIndex: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="مراحل ساخت پروژه">
      {steps.map((step, index) => {
        const completed = index < activeIndex;
        const active = index === activeIndex;
        return (
          <li key={step.key} className="flex min-w-0 flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold transition ${
                completed ? "bg-success text-white" : active ? "bg-primary text-primary-fg" : "border border-line-strong bg-surface text-muted"
              }`}
            >
              {completed ? <Icon name="check" size={12} strokeWidth={3} /> : (index + 1).toLocaleString("fa-IR")}
            </span>
            <span className={`hidden truncate text-xs font-semibold sm:block ${active ? "text-fg" : "text-muted"}`}>{STEP_LABELS[step.key]}</span>
            {index < steps.length - 1 && <span className={`h-px min-w-4 flex-1 ${completed ? "bg-success" : "bg-line"}`} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export function NewProjectForm() {
  const router = useRouter();

  const [mode, setMode] = useState<FormMode>("simple");
  const [kind, setKind] = useState<Kind | null>("website");
  const [needsCloud, setNeedsCloud] = useState<boolean | null>(false);
  const [hosting, setHosting] = useState<Hosting | "free-vps" | null>("vercel");
  const [vpsProvider, setVpsProvider] = useState<VpsProvider | null>(null);

  const [idea, setIdea] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [suggestedQuestions, setSuggestedQuestions] = useState<{ question: string; hint: string; options?: string[] }[]>([]);
  const [questionsBusy, setQuestionsBusy] = useState(false);
  const [questionsError, setQuestionsError] = useState("");

  const questions = [
    ...BASE_QUESTIONS,
    ...suggestedQuestions.map((question, index) => ({
      key: `ai-${index}`,
      label: question.question,
      placeholder: question.hint,
      options: question.options ?? [],
    })),
  ];

  const enrichedIdea = [
    idea.trim(),
    ...questions.flatMap((q) => (answers[q.key]?.trim() ? [`${q.label}\n${answers[q.key]!.trim()}`] : [])),
  ].join("\n\n");

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachErrors, setAttachErrors] = useState<string[]>([]);
  const [attachWorking, setAttachWorking] = useState(false);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<Template>("capacitor");

  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [aiProvider, setAiProvider] = useState<ProviderInfo["id"] | "">("");
  const [providerLoading, setProviderLoading] = useState(true);
  const [providerError, setProviderError] = useState<string | null>(null);

  const [activeStep, setActiveStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const draft = sessionStorage.getItem(IDEA_DRAFT_KEY);
      if (draft) {
        const clean = draft.slice(0, 5000);
        setIdea((current) => current || clean);
        if (/اپلیکیشن|\bاپ\b|موبایل|اندروید|گوشی/.test(clean)) {
          setKind("app");
          setNeedsCloud(false);
          setHosting(null);
        }
      }
    } catch {
      /* The form also works when browser storage is unavailable. */
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    api<ProvidersResponse>("/api/ai/providers")
      .then((data) => {
        if (!mounted) return;
        setProviders(data.providers);
        setAiProvider((current) => current || data.providers.find((provider) => provider.available)?.id || "");
        setProviderError(null);
      })
      .catch((e: Error) => {
        if (mounted) setProviderError(e.message);
      })
      .finally(() => {
        if (mounted) setProviderLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  async function suggestQuestions() {
    if (!kind || !aiProvider || idea.trim().length < 15) {
      setQuestionsError("ابتدا حداقل یک جمله دربارهٔ ایدهٔ خود (حداقل ۱۵ کاراکتر) بنویسید.");
      return;
    }
    setQuestionsError("");
    setQuestionsBusy(true);
    try {
      const result = await api<{ questions: { question: string; hint: string; options?: string[] }[] }>("/api/ai/idea-questions", {
        method: "POST",
        body: JSON.stringify({
          idea: idea.trim(),
          kind,
          provider: aiProvider,
          answers: BASE_QUESTIONS.filter((q) => answers[q.key]?.trim()).map((q) => ({
            question: q.label,
            answer: answers[q.key]!.trim(),
          })),
        }),
      });
      setSuggestedQuestions(result.questions);
    } catch (err) {
      setQuestionsError(err instanceof Error ? err.message : "دریافت پرسش‌ها ناموفق بود.");
    } finally {
      setQuestionsBusy(false);
    }
  }

  function applyAnswerChip(key: string, chip: string) {
    setAnswers((current) => {
      const existing = current[key]?.trim() ?? "";
      if (!existing) return { ...current, [key]: chip };
      if (existing.includes(chip)) return current;
      return { ...current, [key]: `${existing}، ${chip}`.slice(0, 600) };
    });
  }

  function applyBlueprint(blueprint: StarterBlueprint) {
    setKind(blueprint.kind);
    if (blueprint.kind === "website") {
      setNeedsCloud(null);
      if (mode === "simple") setHosting("vercel");
    } else {
      setNeedsCloud(blueprint.needsCloud);
      if (mode === "simple") setHosting(blueprint.needsCloud ? "vercel" : null);
    }
    setIdea(blueprint.idea);
    setError(null);
  }

  function switchMode(nextMode: FormMode) {
    setMode(nextMode);
    setError(null);
    if (nextMode === "simple") {
      const resolvedKind = kind ?? "website";
      setKind(resolvedKind);
      if (resolvedKind === "website") {
        setHosting("vercel");
        setVpsProvider(null);
      } else {
        const resolvedCloud = needsCloud ?? false;
        setNeedsCloud(resolvedCloud);
        setHosting(resolvedCloud ? "vercel" : null);
        setVpsProvider(null);
      }
      setTemplate("capacitor");
    }
  }

  const effectiveHosting = mode === "simple" ? (kind === "website" || needsCloud === true ? "vercel" : null) : hosting;
  const online = kind === "website" || needsCloud === true;
  const showHosting = kind === "website" || (kind === "app" && needsCloud === true);

  const hostingDone =
    kind !== null &&
    (!online ||
      effectiveHosting === "vercel" ||
      (effectiveHosting === "vps" && vpsProvider === "own") ||
      (effectiveHosting === "free-vps" && vpsProvider !== null));

  const detailsReady = kind === "website" || (kind === "app" && needsCloud !== null && hostingDone);

  const steps: { key: StepKey; title: string }[] = [{ key: "kind", title: "انتخاب نوع محصول" }];
  if (kind === "app") steps.push({ key: "cloud", title: "تعیین نیاز به سرور" });
  if (showHosting) steps.push({ key: "hosting", title: "انتخاب زیرساخت انتشار" });
  if (detailsReady) steps.push({ key: "details", title: "توضیحات و تنظیمات نهایی" });

  const safeStep = Math.min(activeStep, steps.length - 1);
  const currentStep = steps[safeStep]?.key ?? "kind";
  const isLastStep = mode === "simple" || currentStep === "details";

  function selectKind(value: Kind) {
    setKind(value);
    setError(null);
    if (mode === "simple") {
      if (value === "website") {
        setNeedsCloud(null);
        setHosting("vercel");
      } else {
        const cloud = needsCloud ?? false;
        setNeedsCloud(cloud);
        setHosting(cloud ? "vercel" : null);
      }
      setVpsProvider(null);
      return;
    }
    setHosting(null);
    setVpsProvider(null);
    setActiveStep(0);
    if (value === "website") setNeedsCloud(null);
  }

  function goNext() {
    setError(null);
    if (currentStep === "kind" && !kind) {
      setError("ابتدا نوع محصول موردنظر را انتخاب کنید.");
      return;
    }
    if (currentStep === "cloud" && needsCloud === null) {
      setError("مشخص کنید اپلیکیشن به سرور و دیتابیس ابری نیاز دارد یا خیر.");
      return;
    }
    if (currentStep === "hosting" && !hostingDone) {
      setError("لطفاً روش میزبانی و ارائه‌دهنده سرور را کامل انتخاب کنید.");
      return;
    }
    if (currentStep === "details") {
      if (idea.trim().length < 15) {
        setError("توضیحات ایده باید حداقل ۱۵ کاراکتر باشد.");
        return;
      }
      if (!aiProvider) {
        setError("یک مدل هوش مصنوعی در دسترس انتخاب کنید.");
        return;
      }
    }
    setActiveStep((current) => Math.min(current + 1, steps.length - 1));
  }

  function goBack() {
    setError(null);
    setActiveStep((current) => Math.max(0, current - 1));
  }

  async function addAttachments(files: File[]) {
    if (!files.length) return;
    setAttachWorking(true);
    const result = await prepareAttachments(files, attachments);
    setAttachWorking(false);
    setAttachErrors(result.errors);
    setAttachments(result.items);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!kind) {
      setError("نوع محصول انتخاب نشده است.");
      return;
    }
    if (idea.trim().length < 15) {
      setError("ایدهٔ خود را کمی بیشتر توضیح دهید (حداقل ۱۵ کاراکتر).");
      return;
    }
    if (!aiProvider) {
      setError("هیچ مدل هوش مصنوعی در دسترس نیست؛ از صفحه تنظیمات یک کلید API اضافه کنید.");
      return;
    }
    if (!hostingDone) {
      setError("تنظیمات میزبانی پروژه کامل نشده است.");
      return;
    }
    if (enrichedIdea.length > 5000) {
      setError("مجموع ایده و پاسخ‌ها باید حداکثر ۵۰۰۰ کاراکتر باشد؛ لطفاً متن را کوتاه‌تر کنید.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const { id } = await api<{ id: string }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          idea: enrichedIdea,
          attachments,
          name: name || undefined,
          kind,
          template: mode === "simple" ? "capacitor" : template,
          needsCloud: kind === "app" ? needsCloud === true : true,
          hosting: !online ? "none" : effectiveHosting === "vercel" ? "vercel" : "vps",
          vpsProvider:
            effectiveHosting === "vps" || effectiveHosting === "free-vps" ? vpsProvider : undefined,
          aiProvider,
        }),
      });

      try {
        sessionStorage.removeItem(IDEA_DRAFT_KEY);
      } catch {
        /* Optional browser draft. */
      }
      router.push(`/projects/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    if (!isLastStep) {
      event.preventDefault();
      goNext();
      return;
    }
    void submit(event);
  }

  const discoveryPanel = (
    <details className="idea-questions rounded-2xl border border-line bg-surface p-4">
      <summary className="flex flex-wrap items-center justify-between gap-2 cursor-pointer font-bold text-fg">
        <span className="inline-flex items-center gap-2">
          <Icon name="sparkles" size={16} className="text-primary" />
          کمک هوشمند برای کامل‌تر کردن ایده
          <span className="text-xs font-normal text-muted">(اختیاری — برای خروجی دقیق‌تر)</span>
        </span>
        <Icon name="chevron-down" size={15} className="text-muted" />
      </summary>
      <p className="mt-2 text-xs leading-6 text-muted">
        روی گزینه‌های آماده کلیک کنید یا به زبان خودتان بنویسید. هر موردی را که مطمئن نیستید خالی بگذارید؛ تیم ساخت بهترین حالت استاندارد را انتخاب می‌کند.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => void suggestQuestions()}
          disabled={questionsBusy || busy}
        >
          {questionsBusy ? <span className="spinner !size-3.5" aria-hidden="true" /> : <Icon name="sparkles" size={14} />}
          {questionsBusy ? "در حال طراحی سؤالات متناسب با ایدهٔ شما…" : "پیشنهاد سؤالات اختصاصی برای همین ایده"}
        </button>
        <span className="text-[11px] text-muted">از سهمیهٔ مدل انتخابی استفاده می‌کند</span>
      </div>
      {questionsError && (
        <p role="alert" className="mt-2 text-xs text-danger-fg">
          {questionsError}
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {questions.map((question) => (
          <div key={question.key} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2 p-3">
            <label htmlFor={`q-${question.key}`} className="text-xs font-bold leading-6 text-fg">
              {question.label}
            </label>
            {question.options.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {question.options.map((chip) => {
                  const chosen = (answers[question.key] ?? "").includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => applyAnswerChip(question.key, chip)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                        chosen
                          ? "border-primary bg-primary-soft font-semibold text-primary-soft-fg"
                          : "border-line bg-surface text-fg-2 hover:border-primary-line"
                      }`}
                    >
                      {chosen ? "✓ " : "+ "}
                      {chip}
                    </button>
                  );
                })}
              </div>
            )}
            <textarea
              id={`q-${question.key}`}
              className="input min-h-20 resize-y text-xs font-normal leading-6"
              value={answers[question.key] ?? ""}
              maxLength={600}
              placeholder={question.placeholder}
              onChange={(event) => setAnswers((current) => ({ ...current, [question.key]: event.target.value }))}
            />
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        مجموع متن ارسالی به تیم ساخت: {enrichedIdea.length.toLocaleString("fa-IR")} از ۵٬۰۰۰ کاراکتر
      </p>
    </details>
  );

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col gap-6" aria-labelledby="new-project-title">
      <div className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 id="new-project-title" className="section-title">
            ساخت پروژهٔ جدید با تیم هوش مصنوعی
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {mode === "simple"
              ? "بدون نیاز به دانش برنامه‌نویسی؛ فقط بگویید چه می‌خواهید تا تیم تخصصی آن را طراحی و پیاده‌سازی کند."
              : "انتخاب گام‌به‌گام نوع محصول، سرور، فناوری ساخت و مدل هوش مصنوعی."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="segmented" role="group" aria-label="حالت فرم ساخت پروژه">
            <button
              type="button"
              aria-pressed={mode === "simple"}
              onClick={() => switchMode("simple")}
            >
              <Icon name="sparkles" size={14} />
              شروع آسان (پیشنهادی)
            </button>
            <button
              type="button"
              aria-pressed={mode === "advanced"}
              onClick={() => switchMode("advanced")}
            >
              <Icon name="settings" size={14} />
              تنظیمات پیشرفته
            </button>
          </div>
        </div>
      </div>

      {mode === "advanced" && (
        <div className="w-full max-w-xl">
          <Progress steps={steps} activeIndex={safeStep} />
        </div>
      )}

      {/* ============================== SIMPLE MODE (Non-Technical Default) ============================== */}
      {mode === "simple" && (
        <div className="flex flex-col gap-6">
          <Question
            number={1}
            title="می‌خواهید وب‌سایت بسازید یا اپلیکیشن موبایل؟"
            description="تنظیمات فنی و سرور به شکل خودکار و استاندارد برای شما انتخاب می‌شوند."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice
                selected={kind === "website"}
                onClick={() => selectKind("website")}
                icon="globe"
                title="وب‌سایت آنلاین"
                text="مناسب فروشگاه، معرفی کسب‌وکار، نوبت‌دهی و خدمات آنلاین؛ قابل استفاده روی موبایل و کامپیوتر."
                badge="راه‌اندازی خودکار"
              />
              <Choice
                selected={kind === "app"}
                onClick={() => selectKind("app")}
                icon="smartphone"
                title="اپلیکیشن موبایل (اندروید)"
                text="ساخت فایل نصب اندروید (APK) برای استفاده مستقیم روی گوشی همراه."
                badge="خروجی APK"
              />
            </div>

            {kind === "app" && (
              <div className="panel-muted mt-1 flex flex-col gap-3 p-4">
                <div>
                  <h3 className="text-sm font-bold text-fg">اطلاعات اپلیکیشن کجا ذخیره شود؟</h3>
                  <p className="mt-0.5 text-xs text-muted">
                    برای ابزارهای شخصی گزینهٔ اول سریع‌تر و بدون نیاز به راه‌اندازی اینترنت و سرور است.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Choice
                    selected={needsCloud === false}
                    onClick={() => {
                      setNeedsCloud(false);
                      setHosting(null);
                      setError(null);
                    }}
                    icon="smartphone"
                    title="فقط روی خود گوشی (شخصی)"
                    text="همهٔ اطلاعات داخل گوشی ذخیره می‌شود و بدون اینترنت هم کار می‌کند. مناسب حسابداری شخصی، یادداشت و چک‌لیست."
                    badge="ساده‌ترین حالت"
                  />
                  <Choice
                    selected={needsCloud === true}
                    onClick={() => {
                      setNeedsCloud(true);
                      setHosting("vercel");
                      setError(null);
                    }}
                    icon="cloud"
                    title="آنلاین و مشترک بین کاربران"
                    text="مناسب زمانی که مشتریان یا همکاران مختلف باید اطلاعات مشترک ثبت و مشاهده کنند."
                  />
                </div>
              </div>
            )}
          </Question>

          <Question
            number={2}
            title="ایده‌تان را به زبان ساده توضیح دهید"
            description="می‌توانید یکی از الگوهای آمادهٔ زیر را انتخاب کنید و مطابق سلیقهٔ خود تغییر دهید، یا ایدهٔ خودتان را از صفر بنویسید."
          >
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted">الگوهای آماده برای شروع سریع (با یک کلیک):</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {STARTER_BLUEPRINTS.map((bp) => {
                  const active = idea.trim() === bp.idea.trim();
                  return (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => applyBlueprint(bp)}
                      className={`flex items-start gap-3 rounded-xl border p-3 text-start transition ${
                        active
                          ? "border-primary bg-primary-soft"
                          : "border-line bg-surface hover:border-primary-line hover:bg-surface-2"
                      }`}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-fg">
                        <Icon name={bp.icon} size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-fg">
                          {bp.title}
                          <span className="badge !px-1.5 !py-0 !text-[10px]">
                            {bp.kind === "website" ? "سایت" : "اپ"}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-5 text-muted">{bp.subtitle}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-bold text-fg" htmlFor="idea-simple">
                  شرح ایده و امکانات موردنظر
                </label>
                <span className={`text-xs ${idea.trim().length >= 15 ? "text-success-fg" : "text-faint"}`}>
                  {idea.trim().length.toLocaleString("fa-IR")} / حداقل ۱۵ کاراکتر
                </span>
              </div>
              <textarea
                id="idea-simple"
                aria-label="توضیحات ایده"
                className="input min-h-36 resize-y leading-7"
                placeholder="به زبان ساده بنویسید: این سایت یا برنامه برای چه کاری است؟ کاربر در آن چه صفحاتی می‌بیند و چه دکمه‌ها یا فرم‌هایی نیاز دارد؟ (حتی یک یا دو جمله هم برای شروع کافی است)"
                value={idea}
                onChange={(event) => setIdea(event.target.value)}
                onPaste={(event) => {
                  const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
                  if (images.length) {
                    event.preventDefault();
                    void addAttachments(images);
                  }
                }}
                required
                minLength={15}
                maxLength={5000}
              />
            </div>

            {discoveryPanel}

            <AttachmentPicker
              value={attachments}
              onAdd={(files) => void addAttachments(files)}
              onRemove={(index) => {
                setAttachments((current) => current.filter((_, i) => i !== index));
                setAttachErrors([]);
              }}
              working={attachWorking}
              errors={attachErrors}
              disabled={busy}
            />

            <details className="rounded-xl border border-line bg-surface-2 px-4 py-3">
              <summary className="flex items-center justify-between gap-2 text-xs font-semibold text-fg-2">
                <span className="inline-flex items-center gap-2">
                  <Icon name="settings" size={14} className="text-muted" />
                  تنظیمات اختیاری (نام پروژه و انتخاب هوش مصنوعی)
                </span>
                <span className="text-[11px] font-normal text-muted">
                  مدل فعال: {providers.find((p) => p.id === aiProvider)?.label ?? "خودکار"}
                </span>
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="simple-name">
                    نام دلخواه پروژه <span className="ms-1 font-normal text-faint">(اختیاری)</span>
                  </label>
                  <input
                    id="simple-name"
                    className="input"
                    placeholder={kind === "website" ? "مثلاً: فروشگاه گل نرگس" : "مثلاً: حسابداری شخصی من"}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={60}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="simple-provider">
                    هوش مصنوعی سازنده
                  </label>
                  <select
                    id="simple-provider"
                    className="input"
                    value={aiProvider}
                    onChange={(event) => setAiProvider(event.target.value as ProviderInfo["id"])}
                    disabled={providerLoading || providers.length === 0}
                  >
                    {providerLoading && <option value="">در حال دریافت مدل‌ها...</option>}
                    {!providerLoading && providers.length === 0 && <option value="">مدلی در دسترس نیست</option>}
                    {providers.map((provider) => (
                      <option key={provider.id} value={provider.id} disabled={!provider.available}>
                        {provider.label}
                        {provider.available ? ` — ${provider.model}` : " (غیرفعال)"}
                      </option>
                    ))}
                  </select>
                  {providerError && (
                    <p className="form-hint !text-danger-fg">دریافت فهرست مدل‌ها ناموفق بود: {providerError}</p>
                  )}
                </div>
              </div>
            </details>
          </Question>
        </div>
      )}

      {/* ============================== ADVANCED MODE (4-Step Wizard) ============================== */}
      {mode === "advanced" && currentStep === "kind" && (
        <Question
          number={1}
          title="چه چیزی می‌خواهید بسازید؟"
          description="نوع محصول خروجی را انتخاب کنید. در مراحل بعدی تنظیمات مربوط به همان محصول نمایش داده می‌شود."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice
              selected={kind === "website"}
              onClick={() => selectKind("website")}
              icon="globe"
              title="وب‌سایت"
              text="سایت واکنش‌گرا برای موبایل و دسکتاپ؛ مناسب معرفی کسب‌وکار، پنل‌ها و سرویس‌های تحت وب."
            />
            <Choice
              selected={kind === "app"}
              onClick={() => selectKind("app")}
              icon="smartphone"
              title="اپ اندروید"
              text="ساخت اپلیکیشن اندروید و آماده‌سازی فایل APK با استفاده از GitHub Actions."
            />
          </div>
        </Question>
      )}

      {mode === "advanced" && currentStep === "cloud" && (
        <Question
          number={2}
          title="اپلیکیشن به سرور و فضای ابری نیاز دارد؟"
          description="اگر کاربران باید اطلاعات مشترک داشته باشند یا از چند دستگاه استفاده کنند، گزینه ابری مناسب‌تر است."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice
              selected={needsCloud === false}
              onClick={() => {
                setNeedsCloud(false);
                setHosting(null);
                setVpsProvider(null);
                setError(null);
              }}
              icon="smartphone"
              title="فقط روی گوشی (محلی)"
              text="اطلاعات روی خود گوشی ذخیره می‌شوند؛ سرور لازم نیست. مناسب ابزارهای آفلاین، دفترچه و حسابداری شخصی."
              badge="ساده‌تر"
            />
            <Choice
              selected={needsCloud === true}
              onClick={() => {
                setNeedsCloud(true);
                setError(null);
              }}
              icon="cloud"
              title="با سرور و دیتابیس ابری"
              text="مناسب ورود کاربران، ذخیره اطلاعات مشترک، همگام‌سازی بین دستگاه‌ها و پنل مدیریت."
            />
          </div>
        </Question>
      )}

      {mode === "advanced" && currentStep === "hosting" && (
        <Question
          number={kind === "website" ? 2 : 3}
          title="محل اجرای پروژه را انتخاب کنید"
          description="مشخص کنید پروژه روی زیرساخت اختصاصی شما اجرا شود یا از سرویس میزبانی ابری استفاده کند."
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Choice
              selected={hosting === "vercel"}
              onClick={() => {
                setHosting("vercel");
                setVpsProvider(null);
                setError(null);
              }}
              icon="zap"
              title="Vercel + Neon"
              text="استفاده از سرویس‌های ابری برای استقرار وب‌اپلیکیشن و دیتابیس، بدون مدیریت سرور لینوکس."
              badge="پیشنهادی · بدون مدیریت سرور"
            />
            <Choice
              selected={hosting === "vps"}
              onClick={() => {
                setHosting("vps");
                setVpsProvider("own");
                setError(null);
              }}
              icon="server"
              title="VPS خودم را دارم"
              text="یک دستور روی سرور اجرا می‌کنید؛ ایجنت Idea2App کد را از GitHub دریافت می‌کند، Build و با HTTPS اجرا می‌کند."
            />
            <Choice
              selected={hosting === "free-vps"}
              onClick={() => {
                setHosting("free-vps");
                setVpsProvider(null);
                setError(null);
              }}
              icon="sparkles"
              title="VPS رایگان می‌خواهم"
              text="انتخاب ارائه‌دهنده و دریافت راهنمای راه‌اندازی سرور از Oracle، Google یا AWS."
            />
          </div>

          {hosting === "free-vps" && (
            <div className="panel-muted space-y-3 p-4">
              <div>
                <h3 className="text-sm font-bold text-fg">ارائه‌دهنده VPS را انتخاب کنید</h3>
                <p className="mt-1 text-xs text-muted">
                  شرایط ثبت‌نام و دسترسی به پلن‌های رایگان به سیاست‌های هر ارائه‌دهنده بستگی دارد.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Choice
                  selected={vpsProvider === "oracle"}
                  onClick={() => setVpsProvider("oracle")}
                  icon="cloud"
                  title="Oracle Cloud"
                  text="گزینه‌های Always Free برای برخی منابع محاسباتی."
                  badge="پیشنهادی"
                />
                <Choice
                  selected={vpsProvider === "gcp"}
                  onClick={() => setVpsProvider("gcp")}
                  icon="cloud"
                  title="Google Cloud"
                  text="پلن‌های رایگان محدود و اعتبارهای آزمایشی."
                />
                <Choice
                  selected={vpsProvider === "aws"}
                  onClick={() => setVpsProvider("aws")}
                  icon="cloud"
                  title="Amazon AWS"
                  text="پلن‌های رایگان و اعتبارهای مشروط به شرایط حساب."
                />
              </div>
              <p className="rounded-xl border border-warning-line bg-warning-soft p-3 text-xs leading-6 text-warning-fg">
                توجه: پیش از ثبت‌نام، شرایط احراز هویت، روش پرداخت، محدودیت منطقه‌ای و اعتبار پلن رایگان را در وب‌سایت رسمی سرویس بررسی کنید.
              </p>
            </div>
          )}
        </Question>
      )}

      {mode === "advanced" && currentStep === "details" && kind && (
        <Question
          number={kind === "website" ? 3 : showHosting ? 4 : 3}
          title="مشخصات پروژه را وارد کنید"
          description="هرچه توضیحات دقیق‌تر باشد، تحلیل نیازمندی‌ها و خروجی اولیه پروژه هدفمندتر خواهد بود."
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-bold text-fg" htmlFor="idea">
                توضیحات ایده
              </label>
              <span className={`text-xs ${idea.trim().length >= 15 ? "text-success-fg" : "text-faint"}`}>
                {idea.trim().length.toLocaleString("fa-IR")} / حداقل ۱۵ کاراکتر
              </span>
            </div>

            <textarea
              id="idea"
              aria-label="توضیحات ایده"
              className="input min-h-36 resize-y leading-7"
              placeholder="با جزئیات توضیح دهید: محصول برای چه کسانی است؟ چه امکاناتی دارد؟ چه صفحاتی لازم است؟ چه اطلاعاتی باید ثبت یا نمایش داده شود؟"
              value={idea}
              onChange={(event) => setIdea(event.target.value)}
              onPaste={(event) => {
                const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
                if (images.length) {
                  event.preventDefault();
                  void addAttachments(images);
                }
              }}
              required
              minLength={15}
              maxLength={5000}
            />

            {discoveryPanel}

            <AttachmentPicker
              value={attachments}
              onAdd={(files) => void addAttachments(files)}
              onRemove={(index) => {
                setAttachments((current) => current.filter((_, i) => i !== index));
                setAttachErrors([]);
              }}
              working={attachWorking}
              errors={attachErrors}
              disabled={busy}
            />

            <div className="flex flex-wrap gap-2">
              {EXAMPLES[kind].map((example, index) => (
                <button
                  type="button"
                  key={example}
                  onClick={() => setIdea(example)}
                  className="rounded-full border border-line bg-surface px-3 py-1.5 text-start text-xs text-fg-2 transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
                >
                  {`نمونه ${index + 1}: ${example.slice(0, 35)}…`}
                </button>
              ))}
            </div>
          </div>

          <div className={`grid gap-4 ${kind === "app" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <div>
              <label className="label" htmlFor="name">
                نام پروژه <span className="ms-1 font-normal text-faint">(اختیاری)</span>
              </label>
              <input
                id="name"
                className="input"
                dir="auto"
                placeholder={kind === "website" ? "cafe-site" : "expense-tracker"}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
              />
            </div>

            {kind === "app" && (
              <div>
                <label className="label" htmlFor="template">
                  فناوری اپلیکیشن
                </label>
                <select
                  id="template"
                  className="input"
                  value={template}
                  onChange={(event) => setTemplate(event.target.value as Template)}
                >
                  <option value="capacitor">React + Capacitor (پیشنهادی — با آزمون تصویری مرورگر)</option>
                  <option value="expo">React Native (Expo)</option>
                </select>
                <p className="form-hint">Capacitor امکان پیش‌نمایش و آزمون بصری خودکار توسط تیم هوش مصنوعی را دارد.</p>
              </div>
            )}

            <div>
              <label className="label" htmlFor="provider">
                مدل هوش مصنوعی
              </label>
              <select
                id="provider"
                className="input"
                value={aiProvider}
                onChange={(event) => setAiProvider(event.target.value as ProviderInfo["id"])}
                disabled={providerLoading || providers.length === 0}
              >
                {providerLoading && <option value="">در حال دریافت مدل‌ها...</option>}
                {!providerLoading && providers.length === 0 && <option value="">مدلی در دسترس نیست</option>}
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id} disabled={!provider.available}>
                    {provider.label}
                    {provider.available ? ` — ${provider.model}` : " (غیرفعال)"}
                  </option>
                ))}
              </select>
              {providerError && (
                <p className="form-hint !text-danger-fg">دریافت فهرست مدل‌ها ناموفق بود: {providerError}</p>
              )}
            </div>
          </div>

          <div className="panel-muted p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
              <Icon name="layers" size={16} className="text-primary" />
              خلاصهٔ تنظیمات پروژه
            </h3>
            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <p className="text-muted">نوع محصول</p>
                <p className="mt-1 font-bold text-fg">{kind === "app" ? "اپلیکیشن اندروید" : "وب‌سایت"}</p>
              </div>
              <div>
                <p className="text-muted">زیرساخت</p>
                <p className="mt-1 font-bold text-fg">
                  {!online
                    ? "محلی، بدون سرور"
                    : effectiveHosting === "vercel"
                      ? "Vercel + Neon"
                      : effectiveHosting === "free-vps"
                        ? `VPS رایگان — ${vpsProvider?.toUpperCase() ?? ""}`
                        : "VPS اختصاصی"}
                </p>
              </div>
              {kind === "app" && (
                <div>
                  <p className="text-muted">فناوری اپ</p>
                  <p className="mt-1 font-bold text-fg">
                    {template === "capacitor" ? "React + Capacitor" : "React Native + Expo"}
                  </p>
                </div>
              )}
              <div>
                <p className="text-muted">مدل هوش مصنوعی</p>
                <p className="mt-1 font-bold text-fg">
                  {providers.find((provider) => provider.id === aiProvider)?.label ?? "انتخاب نشده"}
                </p>
              </div>
            </div>
          </div>
        </Question>
      )}

      {error && (
        <div role="alert" className="alert alert-danger">
          <Icon name="alert-circle" className="mt-1" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
        {mode === "advanced" ? (
          <button type="button" onClick={goBack} disabled={safeStep === 0 || busy} className="btn-secondary">
            <Icon name="arrow-right" size={16} />
            مرحله قبل
          </button>
        ) : (
          <span className="text-xs text-muted">
            پس از این مرحله، معمار هوش مصنوعی نقشهٔ صفحات و امکانات را به زبان ساده برایتان آماده می‌کند.
          </span>
        )}

        {isLastStep ? (
          <button
            key="submit-project"
            type="submit"
            disabled={
              busy ||
              !kind ||
              idea.trim().length < 15 ||
              providerLoading ||
              !aiProvider ||
              !providers.some((provider) => provider.id === aiProvider && provider.available)
            }
            className="btn-primary btn-lg"
          >
            {busy ? (
              <>
                <span className="spinner" aria-hidden="true" />
                در حال ساخت پروژه…
              </>
            ) : (
              <>
                <Icon name="sparkles" size={16} />
                ساخت پروژه و شروع کار تیم هوشمند
              </>
            )}
          </button>
        ) : (
          <button
            key="next-step"
            type="button"
            onClick={(event) => {
              event.preventDefault();
              goNext();
            }}
            disabled={busy}
            className="btn-primary btn-lg"
          >
            ادامه
            <Icon name="arrow-left" size={16} />
          </button>
        )}
      </div>
    </form>
  );
}
