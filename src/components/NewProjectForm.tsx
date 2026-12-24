"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button, SegmentedControl, Select } from "glisse";
import type { Attachment } from "@/lib/attachments";
import { prepareAttachments } from "@/lib/attachments-client";
import { formatLocalizedNumber, formatLocalizedToman, pickLang, projectKindLabel, type AppLanguage } from "@/lib/i18n";
import { estimateProjectPrice, inferPricingProfile } from "@/lib/billing/project-pricing";
import { api, type ProviderInfo, type ProvidersResponse } from "./api";
import { AttachmentPicker } from "./AttachmentPicker";
import { useLanguage } from "./LanguageProvider";
import { Icon, type IconName } from "./ui/Icon";
import { COMMERCIAL_BLUEPRINTS, type CommercialBlueprint } from "@/lib/blueprints";
import { IDEA_DRAFT_KEY, IDEA_DRAFT_PRODUCT_KEY, type ProductTypeChoice } from "@/lib/idea-draft";
import { FAST_TRACK_QUERY_PARAM } from "@/lib/fast-track";
import {
  composeIdeaWithCapabilities,
  getCapabilityChipsForProduct,
  pickLuckyIdea,
  type CapabilityChipId,
} from "@/lib/studio-prompt";
import { appendVoiceTranscript } from "@/lib/voice-input";
import type { StarterKitId } from "@/lib/starter-kits/catalog";
import type { StarterKitMeta } from "@/lib/starter-kits/types";
import { StarterKitGallery } from "./StarterKitGallery";
import { VoiceInputButton } from "./ui/VoiceInputButton";

type Kind = "app" | "website";
type Hosting = "none" | "vps" | "vercel";
type VpsProvider = "own" | "oracle" | "gcp" | "aws";
type Template = "capacitor" | "expo";
type StepKey = "kind" | "cloud" | "hosting" | "details";
type FormMode = "simple" | "advanced";

const STARTER_BLUEPRINTS: CommercialBlueprint[] = COMMERCIAL_BLUEPRINTS;

const BLUEPRINT_I18N: Record<string, { ar: { title: string; subtitle: string; idea: string }; en: { title: string; subtitle: string; idea: string } }> = {
  shop: {
    ar: {
      title: "متجر إلكتروني وطلب سريع",
      subtitle: "بديل احترافي للبيع عبر الرسائل مع سلة تسوّق وتصنيفات وتتبع الطلبات",
      idea: "موقع متجر إلكتروني حديث وسريع لعرض المنتجات حسب الفئة، بحث فوري، بطاقات منتجات مع الأسعار وحالة التوفر، سلة تسوّق جانبية، نموذج إتمام الطلب ولوحة متابعة حالة الطلبات.",
    },
    en: {
      title: "Online Store & Fast Ordering",
      subtitle: "Upgrade from DM orders to a full storefront with cart, categories & checkout",
      idea: "A modern, fast e-commerce website featuring categorized product listings, instant search, product cards with stock badges, slide-over shopping cart, customer checkout form, and an order status tracker.",
    },
  },
  booking: {
    ar: {
      title: "نظام حجز مواعيد أونلاين",
      subtitle: "مناسب للعيادات، صالونات التجميل، المستشارين ومراكز الخدمات",
      idea: "نظام حجز مواعيد إلكتروني احترافي لعيادة أو صالون أو مركز استشارات يشمل عرض الخدمات والأسعار، اختيار اليوم والوقت، بيانات العميل، ولوحة لإدارة وتأكيد المواعيد.",
    },
    en: {
      title: "Online Appointment & Booking System",
      subtitle: "Ideal for clinics, salons, consultants, and service businesses",
      idea: "A professional online booking portal for a clinic, salon, or consultancy featuring services and pricing, interactive date and time slot selection, visitor contact form, and a dashboard to confirm and manage bookings.",
    },
  },
  "field-report": {
    ar: {
      title: "تطبيق تقارير وفحص ميداني",
      subtitle: "قوائم تحقق يومية، ضبط الجودة ومتابعة التقدم على هاتف أندرويد",
      idea: "تطبيق أندرويد لتسجيل التقارير والفحص الميداني اليومي مع قوائم تحقق حسب الأولوية، حالة الإنجاز، ملاحظات فنية لكل عنصر، وملخص نسبة التقدم اليومي على الهاتف.",
    },
    en: {
      title: "Field Inspection & Checklist App",
      subtitle: "Daily checklists, quality checks, and progress tracking on Android",
      idea: "An offline-capable Android app for daily field reports and inspections with customizable checklists, priority levels, completion toggles, technical notes per item, and a daily completion progress summary.",
    },
  },
  maintenance: {
    ar: {
      title: "تطبيق متابعة الصيانة والخدمات الفنية",
      subtitle: "تسجيل أعطال، إسناد للفني وسجل الصيانة الدورية",
      idea: "تطبيق تسجيل ومتابعة طلبات الصيانة والخدمات الفنية (CMMS خفيف) يشمل المعدة أو الموقع، وصف العطل، مستوى الأولوية، تتبع الحالة (جديد، قيد التنفيذ، مكتمل)، التكلفة التقديرية وسجل الصيانة الكامل.",
    },
    en: {
      title: "Maintenance & Technical Service Tracker",
      subtitle: "Log repair tickets, assign technicians, and keep service history",
      idea: "A lightweight maintenance and repair tracking app (CMMS) with asset/location tagging, issue description, urgency level, status workflow (New, In Progress, Completed), estimated cost, and complete maintenance history.",
    },
  },
  academy: {
    ar: {
      title: "أكاديمية إلكترونية وتسجيل دورات",
      subtitle: "عرض الدورات والمناهج والمدربين وتسجيل الطلاب أونلاين",
      idea: "موقع أكاديمية تعليمية حديثة يعرض الدورات التدريبية مع تصفية حسب المستوى، صفحة تفاصيل المنهج والمدرب، الرسوم، آراء المتدربين، ونموذج التسجيل والاستشارة أونلاين.",
    },
    en: {
      title: "Online Academy & Course Enrollment",
      subtitle: "Showcase courses, syllabus, instructors, and student registration",
      idea: "A modern online academy website with a course catalog, skill-level filters, syllabus detail pages, instructor profiles, tuition details, student reviews, and an online enrollment and inquiry form.",
    },
  },
  crm: {
    ar: {
      title: "إدارة العملاء ومتابعة المبيعات",
      subtitle: "تسجيل العملاء المحتملين، تذكيرات المتابعة وسجل المبيعات",
      idea: "نظام خفيف لإدارة علاقات العملاء (CRM) ومتابعة المبيعات للشركات الصغيرة مع تسجيل اسم العميل ورقمه، قيمة الصفقة، مرحلة التفاوض (جديد، تفاوض، ناجح، مفقود) ولوحة ملخص المبيعات.",
    },
    en: {
      title: "Customer CRM & Sales Pipeline",
      subtitle: "Track sales leads, follow-up reminders, and purchase history",
      idea: "A lightweight CRM and sales pipeline app for small businesses to record customer contacts, deal value, negotiation stages (New Lead, Negotiating, Won, Lost), follow-up notes, and a monthly sales summary dashboard.",
    },
  },
};

function localizeBlueprint(bp: CommercialBlueprint, lang: AppLanguage): CommercialBlueprint {
  if (lang === "fa") return bp;
  const localized = BLUEPRINT_I18N[bp.id]?.[lang];
  if (!localized) return bp;
  return { ...bp, ...localized };
}

const EXAMPLES: Record<AppLanguage, Record<Kind, string[]>> = {
  fa: {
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
  },
  ar: {
    app: [
      "تطبيق إدارة المصاريف مع تسجيل الدخل وتصنيف النفقات والتقارير الشهرية والرسوم البيانية",
      "تطبيق تسجيل ومتابعة طلبات صيانة معدات المصنع مع الحالة والأولوية والسجل",
      "تطبيق بناء العادات اليومية مع التذكيرات وعدّاد الأيام المتتالية والإحصائيات الأسبوعية",
    ],
    website: [
      "موقع تعريفي لمقهى مع القائمة ومعرض الصور وساعات العمل ونموذج حجز طاولة",
      "موقع شخصي وسيرة ذاتية لمهندس صيانة مع معرض الأعمال ونموذج التواصل",
      "موقع تسجيل لدورة تدريبية مع التعريف بالدورة والمحاور ونموذج التسجيل",
    ],
  },
  en: {
    app: [
      "A personal expense tracker app with income logging, expense categories, monthly reports, and charts",
      "A factory equipment maintenance request tracker with status, priority levels, and repair history",
      "A daily habit tracker app with reminders, streak counters, and weekly progress stats",
    ],
    website: [
      "A cozy café website with menu, photo gallery, opening hours, and a table reservation form",
      "A personal portfolio website for a maintenance engineer with projects and a contact form",
      "An online course registration website with curriculum overview, modules, and enrollment form",
    ],
  },
};

const BASE_QUESTIONS: Record<
  AppLanguage,
  { key: string; label: string; placeholder: string; options: string[] }[]
> = {
  fa: [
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
  ],
  ar: [
    {
      key: "audience",
      label: "من سيستخدم هذا المنتج؟",
      placeholder: "مثلاً: عملاء المتجر، مرضى العيادة، أو أنا فقط",
      options: ["أنا فقط (استخدام شخصي)", "العملاء والزوار العموميون", "الموظفون والفريق الداخلي"],
    },
    {
      key: "problem",
      label: "ما أهم مهمة يجب أن ينجزها المستخدم بسهولة؟",
      placeholder: "مثلاً: إتمام طلب أو حجز موعد في أقل من دقيقة",
      options: ["إرسال طلب أو حجز سريع", "استعراض الخدمات والتواصل", "تسجيل ومتابعة المهام والتقارير"],
    },
    {
      key: "features",
      label: "ما أهم 3 أقسام أو مزايا في النسخة الأولى؟",
      placeholder: "مثلاً: قائمة الخدمات، البحث ونموذج إرسال طلب",
      options: ["البحث والتصنيفات", "نموذج إدخال وسجل البيانات", "لوحة إحصائيات وتقارير مختصرة"],
    },
    {
      key: "design",
      label: "ما النمط البصري والإحساس الذي تفضّله؟",
      placeholder: "مثلاً: بسيط ونظيف، رسمي للشركات، أو دافئ وودود",
      options: ["بسيط ونظيف (Minimal)", "عصري وحيوي", "رسمي ومؤسسي"],
    },
  ],
  en: [
    {
      key: "audience",
      label: "Who will use this product?",
      placeholder: "e.g., store customers, clinic patients, or just myself",
      options: ["Just me (personal use)", "Public customers & visitors", "Internal staff & team"],
    },
    {
      key: "problem",
      label: "What is the #1 action users should complete effortlessly?",
      placeholder: "e.g., place an order or book an appointment in under a minute",
      options: ["Fast ordering or booking", "Browse services & get in touch", "Log & track tasks and reports"],
    },
    {
      key: "features",
      label: "What are the 3 core features for version 1?",
      placeholder: "e.g., service catalog, search, and request form",
      options: ["Search & category filters", "Submission form & history list", "Summary KPI dashboard & reports"],
    },
    {
      key: "design",
      label: "What visual style and mood do you prefer?",
      placeholder: "e.g., clean and minimal, formal corporate, or warm and friendly",
      options: ["Clean & minimal", "Modern & vibrant", "Formal & corporate"],
    },
  ],
};

function getStepLabel(key: StepKey, lang: AppLanguage): string {
  switch (key) {
    case "kind":
      return pickLang(lang, "نوع محصول", "نوع المنتج", "Product Type");
    case "cloud":
      return pickLang(lang, "زیرساخت", "البنية التحتية", "Storage");
    case "hosting":
      return pickLang(lang, "محل انتشار", "الاستضافة", "Hosting");
    case "details":
      return pickLang(lang, "مشخصات پروژه", "تفاصيل المشروع", "Project Details");
  }
}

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
  lang,
  children,
}: {
  number: number;
  title: string;
  description?: string;
  lang: AppLanguage;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="flex items-center gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-soft-fg">
          {formatLocalizedNumber(number, lang)}
        </span>
        <span className="text-base font-bold text-fg">{title}</span>
      </legend>
      {description && <p className="-mt-1 text-sm leading-7 text-muted">{description}</p>}
      {children}
    </fieldset>
  );
}

/** Stepper: completed steps are ticked, the current one is highlighted. */
function Progress({
  steps,
  activeIndex,
  lang,
}: {
  steps: { key: StepKey; title: string }[];
  activeIndex: number;
  lang: AppLanguage;
}) {
  return (
    <ol
      className="flex items-center gap-2"
      aria-label={pickLang(lang, "مراحل ساخت پروژه", "خطوات إنشاء المشروع", "Project creation steps")}
    >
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
              {completed ? <Icon name="check" size={12} strokeWidth={3} /> : formatLocalizedNumber(index + 1, lang)}
            </span>
            <span className={`hidden truncate text-xs font-semibold sm:block ${active ? "text-fg" : "text-muted"}`}>
              {getStepLabel(step.key, lang)}
            </span>
            {index < steps.length - 1 && <span className={`h-px min-w-4 flex-1 ${completed ? "bg-success" : "bg-line"}`} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

type ExpandedBrief = {
  suggestedName: string;
  expandedIdea: string;
  targetPersona: string;
  valueProposition: string;
  userFlows: string[];
  recommendedScreens: { name: string; purpose: string }[];
  suggestedColor: string;
  needsCloudHint?: { recommended: boolean; reason: string };
  followUpQuestions: { question: string; hint: string; options: string[] }[];
};

export function NewProjectForm() {
  const router = useRouter();
  const { lang } = useLanguage();

  const [mode, setMode] = useState<FormMode>("simple");
  const [studioCategory, setStudioCategory] = useState<"business" | "game">("business");
  const [customGameTitle, setCustomGameTitle] = useState("");
  const [customGameIdea, setCustomGameIdea] = useState("");
  const [customGameTarget, setCustomGameTarget] = useState<"app" | "website">("app");
  const [productType, setProductType] = useState<ProductTypeChoice>("website");
  const [kind, setKind] = useState<Kind | null>("website");
  const [needsCloud, setNeedsCloud] = useState<boolean | null>(true);
  const [hosting, setHosting] = useState<Hosting | "free-vps" | null>("none");
  const [vpsProvider, setVpsProvider] = useState<VpsProvider | null>(null);

  const [idea, setIdea] = useState("");
  const [selectedCapabilities, setSelectedCapabilities] = useState<CapabilityChipId[]>([]);
  const [fastTrack, setFastTrack] = useState(false);
  const [starterKitId, setStarterKitId] = useState<StarterKitId | null>(null);
  const [previousIdea, setPreviousIdea] = useState<string | null>(null);
  const [expandedBrief, setExpandedBrief] = useState<ExpandedBrief | null>(null);
  const [expandBusy, setExpandBusy] = useState(false);
  const [expandError, setExpandError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [suggestedQuestions, setSuggestedQuestions] = useState<{ question: string; hint: string; options?: string[] }[]>([]);
  const [questionsBusy, setQuestionsBusy] = useState(false);
  const [questionsError, setQuestionsError] = useState("");

  const baseQuestions = BASE_QUESTIONS[lang];

  const questions = [
    ...baseQuestions,
    ...suggestedQuestions.map((question, index) => ({
      key: `ai-${index}`,
      label: question.question,
      placeholder: question.hint,
      options: question.options ?? [],
    })),
  ];

  const capabilityChips = useMemo(() => getCapabilityChipsForProduct(productType), [productType]);

  function toggleCapability(id: CapabilityChipId) {
    setSelectedCapabilities((cur) => (cur.includes(id) ? cur.filter((item) => item !== id) : [...cur, id]));
  }

  function applyLuckyIdea() {
    const lucky = pickLuckyIdea(productType, lang, idea);
    setStarterKitId(null);
    setIdea(lucky.idea[lang]);
    setSelectedCapabilities(lucky.suggestedChips);
    if (!name.trim()) setName(lucky.title[lang]);
    setError(null);
  }

  const enrichedIdea = [
    composeIdeaWithCapabilities(idea, selectedCapabilities, lang),
    ...questions.flatMap((q) => (answers[q.key]?.trim() ? [`${q.label}\n${answers[q.key]!.trim()}`] : [])),
  ]
    .filter(Boolean)
    .join("\n\n");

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

  const providerSelectItems = useMemo(() => {
    if (providerLoading) {
      return [{ value: "", label: pickLang(lang, "در حال دریافت مدل‌ها...", "جارٍ تحميل النماذج…", "Loading models…"), disabled: true }];
    }
    if (providers.length === 0) {
      return [{ value: "", label: pickLang(lang, "مدلی در دسترس نیست", "لا توجد نماذج متاحة", "No models available"), disabled: true }];
    }
    return providers.map((item) => ({
      value: item.id,
      label: `${item.label}${item.available ? ` — ${item.model}` : pickLang(lang, " (غیرفعال)", " (غير متاح)", " (Unavailable)")}`,
      disabled: !item.available,
    }));
  }, [providerLoading, providers, lang]);

  const templateSelectItems = useMemo(
    () => [
      {
        value: "capacitor",
        label: pickLang(
          lang,
          "React + Capacitor (پیشنهادی — با آزمون تصویری مرورگر)",
          "React + Capacitor (موصى به — مع اختبار بصري في المتصفح)",
          "React + Capacitor (Recommended — with browser visual testing)",
        ),
      },
      { value: "expo", label: "React Native (Expo)" },
    ],
    [lang],
  );

  useEffect(() => {
    try {
      const draft = sessionStorage.getItem(IDEA_DRAFT_KEY);
      const savedType = sessionStorage.getItem(IDEA_DRAFT_PRODUCT_KEY) as ProductTypeChoice | null;
      if (savedType === "website" || savedType === "webapp" || savedType === "app") {
        setProductType(savedType);
        if (savedType === "app") {
          setKind("app");
          setNeedsCloud(false);
          setHosting(null);
        } else {
          setKind("website");
          setNeedsCloud(true);
          setHosting("vercel");
        }
      }
      if (draft) {
        const clean = draft.slice(0, 5000);
        setIdea((current) => current || clean);
        if (!savedType && /اپلیکیشن|\bاپ\b|موبایل|اندروید|گوشی|تطبيق|أندرويد|\bandroid\b|\bmobile app\b/i.test(clean)) {
          setProductType("app");
          setKind("app");
          setNeedsCloud(false);
          setHosting(null);
        } else if (!savedType && /وب‌اپلیکیشن|سامانه|پنل|لوحة تحكم|dashboard|web app/i.test(clean)) {
          setProductType("webapp");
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

  async function expandIdeaWithCoFounder() {
    if (!kind || !aiProvider || idea.trim().length < 10) {
      setExpandError(
        pickLang(
          lang,
          "ابتدا حداقل یک جمله کوتاه (۱۰ کاراکتر) دربارهٔ ایدهٔ خود بنویسید تا دستیار هوشمند آن را عمیق‌تر کند.",
          "اكتب أولاً جملة قصيرة على الأقل (10 أحرف) عن فكرتك ليقوم المساعد الذكي بتعميقها.",
          "Write at least a short sentence (10 characters) about your idea first so AI can expand it.",
        ),
      );
      return;
    }
    setExpandError("");
    setExpandBusy(true);
    try {
      const result = await api<{ brief: ExpandedBrief }>("/api/ai/expand-idea", {
        method: "POST",
        body: JSON.stringify({
          idea: idea.trim(),
          kind,
          productType,
          provider: aiProvider,
          answers: questions
            .filter((q) => answers[q.key]?.trim())
            .slice(0, 8)
            .map((q) => ({ question: q.label, answer: answers[q.key]!.trim() })),
        }),
      });
      setExpandedBrief(result.brief);
      if (result.brief.followUpQuestions.length > 0) {
        setSuggestedQuestions(result.brief.followUpQuestions);
      }
    } catch (err) {
      setExpandError(
        err instanceof Error
          ? err.message
          : pickLang(
              lang,
              "تکمیل هوشمند ایده ناموفق بود؛ دوباره تلاش کنید.",
              "فشل توسيع الفكرة بالذكاء الاصطناعي؛ حاول مجدداً.",
              "Failed to expand your idea with AI; please try again.",
            ),
      );
    } finally {
      setExpandBusy(false);
    }
  }

  function applyExpandedBrief() {
    if (!expandedBrief) return;
    setPreviousIdea(idea);
    setIdea(expandedBrief.expandedIdea);
    if (!name.trim() && expandedBrief.suggestedName) {
      setName(expandedBrief.suggestedName.slice(0, 60));
    }
    setError(null);
  }

  async function suggestQuestions() {
    if (!kind || !aiProvider || idea.trim().length < 15) {
      setQuestionsError(
        pickLang(
          lang,
          "ابتدا حداقل یک جمله دربارهٔ ایدهٔ خود (حداقل ۱۵ کاراکتر) بنویسید.",
          "اكتب أولاً جملة واحدة على الأقل عن فكرتك (15 حرفاً على الأقل).",
          "Write at least one sentence about your idea first (at least 15 characters).",
        ),
      );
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
          answers: baseQuestions.filter((q) => answers[q.key]?.trim()).map((q) => ({
            question: q.label,
            answer: answers[q.key]!.trim(),
          })),
        }),
      });
      setSuggestedQuestions(result.questions);
    } catch (err) {
      setQuestionsError(
        err instanceof Error
          ? err.message
          : pickLang(lang, "دریافت پرسش‌ها ناموفق بود.", "تعذّر جلب الأسئلة.", "Failed to fetch questions."),
      );
    } finally {
      setQuestionsBusy(false);
    }
  }

  function applyAnswerChip(key: string, chip: string) {
    setAnswers((current) => {
      const existing = current[key]?.trim() ?? "";
      if (!existing) return { ...current, [key]: chip };
      if (existing.includes(chip)) return current;
      const sep = lang === "en" ? ", " : "، ";
      return { ...current, [key]: `${existing}${sep}${chip}`.slice(0, 600) };
    });
  }

  function selectProductType(next: ProductTypeChoice) {
    setStarterKitId(null);
    setProductType(next);
    setError(null);
    if (next === "app") {
      selectKind("app");
    } else {
      selectKind("website");
    }
  }

  function applyBlueprint(blueprint: CommercialBlueprint) {
    const nextType: ProductTypeChoice =
      blueprint.kind === "app" ? "app" : blueprint.needsCloud ? "webapp" : "website";
    setStarterKitId(null);
    setProductType(nextType);
    setKind(blueprint.kind);
    if (blueprint.kind === "website") {
      setNeedsCloud(true);
      if (mode === "simple") setHosting("none");
    } else {
      setNeedsCloud(blueprint.needsCloud);
      if (mode === "simple") setHosting(blueprint.needsCloud ? "none" : null);
    }
    setIdea(blueprint.idea);
    setError(null);
  }

  function applyStarterKit(kit: StarterKitMeta) {
    setStarterKitId(kit.id);
    const nextType: ProductTypeChoice =
      kit.kind === "app" ? "app" : kit.category === "business" ? "webapp" : "website";
    setProductType(nextType);
    setKind(kit.kind);
    if (kit.kind === "website") {
      setNeedsCloud(true);
      setHosting("none");
    } else {
      setNeedsCloud(kit.needsCloud);
      setHosting(kit.needsCloud ? "none" : null);
      setTemplate("capacitor");
    }
    setVpsProvider(null);
    setIdea(kit.idea);
    setError(null);
  }

  function switchMode(nextMode: FormMode) {
    setMode(nextMode);
    setError(null);
    if (nextMode === "simple") {
      const resolvedKind = kind ?? "website";
      setKind(resolvedKind);
      if (resolvedKind === "website") {
        setHosting("none");
        setVpsProvider(null);
      } else {
        const resolvedCloud = needsCloud ?? false;
        setNeedsCloud(resolvedCloud);
        setHosting(resolvedCloud ? "none" : null);
        setVpsProvider(null);
      }
      setTemplate("capacitor");
    }
  }

  const effectiveHosting = mode === "simple" ? (kind === "website" || needsCloud === true ? "none" : null) : hosting;
  const online = kind === "website" || needsCloud === true;
  const showHosting = kind === "website" || (kind === "app" && needsCloud === true);

  const hostingDone =
    kind !== null &&
    (!online ||
      effectiveHosting === "none" ||
      effectiveHosting === "vercel" ||
      (effectiveHosting === "vps" && vpsProvider === "own") ||
      (effectiveHosting === "free-vps" && vpsProvider !== null));

  const detailsReady = kind === "website" || (kind === "app" && needsCloud !== null && hostingDone);

  const steps: { key: StepKey; title: string }[] = [
    { key: "kind", title: pickLang(lang, "انتخاب نوع محصول", "اختيار نوع المنتج", "Choose product type") },
  ];
  if (kind === "app") {
    steps.push({ key: "cloud", title: pickLang(lang, "تعیین نیاز به سرور", "تحديد الحاجة للخادم", "Server & cloud storage") });
  }
  if (showHosting) {
    steps.push({ key: "hosting", title: pickLang(lang, "انتخاب زیرساخت انتشار", "اختيار بنية النشر", "Choose hosting") });
  }
  if (detailsReady) {
    steps.push({ key: "details", title: pickLang(lang, "توضیحات و تنظیمات نهایی", "التفاصيل والإعدادات النهائية", "Details & final setup") });
  }

  const safeStep = Math.min(activeStep, steps.length - 1);
  const currentStep = steps[safeStep]?.key ?? "kind";
  const isLastStep = mode === "simple" || currentStep === "details";

  function selectKind(value: Kind) {
    setStarterKitId(null);
    setKind(value);
    setError(null);
    if (mode === "simple") {
      if (value === "website") {
        setNeedsCloud(null);
        setHosting("none");
      } else {
        const cloud = needsCloud ?? false;
        setNeedsCloud(cloud);
        setHosting(cloud ? "none" : null);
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
      setError(pickLang(lang, "ابتدا نوع محصول موردنظر را انتخاب کنید.", "اختر نوع المنتج أولاً.", "Please select a product type first."));
      return;
    }
    if (currentStep === "cloud" && needsCloud === null) {
      setError(
        pickLang(
          lang,
          "مشخص کنید اپلیکیشن به سرور و دیتابیس ابری نیاز دارد یا خیر.",
          "حدّد ما إذا كان التطبيق يحتاج إلى خادم وقاعدة بيانات سحابية أم لا.",
          "Please specify whether the app needs a cloud server and database.",
        ),
      );
      return;
    }
    if (currentStep === "hosting" && !hostingDone) {
      setError(
        pickLang(
          lang,
          "لطفاً روش میزبانی و ارائه‌دهنده سرور را کامل انتخاب کنید.",
          "يرجى إكمال اختيار طريقة الاستضافة ومزوّد الخادم.",
          "Please complete the hosting method and server provider selection.",
        ),
      );
      return;
    }
    if (currentStep === "details") {
      if (idea.trim().length < 15) {
        setError(
          pickLang(
            lang,
            "توضیحات ایده باید حداقل ۱۵ کاراکتر باشد.",
            "يجب أن يكون وصف الفكرة 15 حرفاً على الأقل.",
            "Idea description must be at least 15 characters.",
          ),
        );
        return;
      }
      if (!aiProvider) {
        setError(
          pickLang(
            lang,
            "یک مدل هوش مصنوعی در دسترس انتخاب کنید.",
            "اختر نموذج ذكاء اصطناعي متاحاً.",
            "Please select an available AI model.",
          ),
        );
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
      setError(pickLang(lang, "نوع محصول انتخاب نشده است.", "لم يتم اختيار نوع المنتج.", "Product type is not selected."));
      return;
    }
    if (idea.trim().length < 15) {
      setError(
        pickLang(
          lang,
          "ایدهٔ خود را کمی بیشتر توضیح دهید (حداقل ۱۵ کاراکتر).",
          "اشرح فكرتك بشكل أوضح قليلاً (15 حرفاً على الأقل).",
          "Please describe your idea a bit more (at least 15 characters).",
        ),
      );
      return;
    }
    if (!aiProvider) {
      setError(
        pickLang(
          lang,
          "هیچ مدل هوش مصنوعی در دسترس نیست؛ از صفحه تنظیمات یک کلید API اضافه کنید.",
          "لا يوجد نموذج ذكاء اصطناعي متاح؛ أضف مفتاح API من صفحة الإعدادات.",
          "No AI model is available; add an API key in Settings.",
        ),
      );
      return;
    }
    if (!hostingDone) {
      setError(
        pickLang(
          lang,
          "تنظیمات میزبانی پروژه کامل نشده است.",
          "إعدادات استضافة المشروع غير مكتملة.",
          "Project hosting settings are incomplete.",
        ),
      );
      return;
    }
    if (enrichedIdea.length > 5000) {
      setError(
        pickLang(
          lang,
          "مجموع ایده و پاسخ‌ها باید حداکثر ۵۰۰۰ کاراکتر باشد؛ لطفاً متن را کوتاه‌تر کنید.",
          "يجب ألا يتجاوز مجموع الفكرة والإجابات 5000 حرف؛ يرجى تقصير النص.",
          "Combined idea and answers must be at most 5,000 characters; please shorten the text.",
        ),
      );
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const { id, remixed } = await api<{ id: string; remixed?: boolean }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          idea: enrichedIdea,
          attachments,
          name: name || undefined,
          kind,
          template: mode === "simple" ? "capacitor" : template,
          needsCloud: kind === "app" ? needsCloud === true : true,
          hosting: !online
            ? "none"
            : effectiveHosting === "vps" || effectiveHosting === "free-vps"
              ? "vps"
              : "none",
          vpsProvider:
            effectiveHosting === "vps" || effectiveHosting === "free-vps" ? vpsProvider : undefined,
          aiProvider,
          starterKitId: starterKitId ?? undefined,
        }),
      });

      try {
        sessionStorage.removeItem(IDEA_DRAFT_KEY);
        sessionStorage.removeItem(IDEA_DRAFT_PRODUCT_KEY);
      } catch {
        /* Optional browser draft. */
      }
      router.push(
        remixed
          ? `/projects/${id}#code`
          : fastTrack
            ? `/projects/${id}?${FAST_TRACK_QUERY_PARAM}=1`
            : `/projects/${id}`,
      );
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function launchPhaserGameKit(
    kitId: "phaser-runner" | "phaser-puzzle" | "phaser-shooter",
    defaultIdea: string,
    defaultName: string,
  ) {
    setBusy(true);
    setError(null);
    try {
      const { id, remixed } = await api<{ id: string; remixed?: boolean }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          idea: defaultIdea,
          attachments: [],
          name: defaultName,
          kind: "app",
          template: "capacitor",
          needsCloud: false,
          hosting: "none",
          aiProvider,
          starterKitId: kitId,
        }),
      });
      router.push(remixed ? `/projects/${id}#code` : `/projects/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function launchCustomPhaserGame() {
    const trimmedIdea = customGameIdea.trim();
    if (trimmedIdea.length < 15) {
      setError("لطفاً ایده بازی را حداقل در ۱۵ کاراکتر توضیح دهید (مثلاً سبک بازی، کنترل و هدف بازیکن).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const enrichedGameIdea = `[Phaser 3 Game Studio] ${trimmedIdea}\nالزام فنی: پیاده‌سازی کامل بازی دوبعدی با موتور Phaser 3 (کتابخانه phaser)، کنترل لمسی موبایل + صفحه‌کلید، نمایش امتیاز و ذخیره بهترین رکورد.`;
      const { id } = await api<{ id: string }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          idea: enrichedGameIdea.slice(0, 5000),
          attachments: [],
          name: customGameTitle.trim() || undefined,
          kind: customGameTarget,
          template: "capacitor",
          needsCloud: false,
          hosting: "none",
          aiProvider,
        }),
      });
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

  const answeredCount = Object.values(answers).filter((v) => v.trim().length > 0).length;
  const ideaDepth =
    enrichedIdea.length >= 220 || answeredCount >= 2
      ? {
          label: pickLang(lang, "عالی و آمادهٔ ساخت دقیق", "ممتاز وجاهز للبناء الدقيق", "Great — ready for accurate build"),
          badge: "badge-success",
        }
      : enrichedIdea.length >= 70 || answeredCount >= 1
        ? {
            label: pickLang(lang, "خوب برای شروع", "جيد للبداية", "Good to start"),
            badge: "badge-info",
          }
        : {
            label: pickLang(lang, "کوتاه — پیشنهاد می‌کنیم عمیق‌تر کنید", "قصير — ننصح بتعميقه", "Short — we recommend expanding it"),
            badge: "badge-warning",
          };

  const discoveryPanel = (
    <div className="flex flex-col gap-3">
      {/* AI Product Co-Founder Bar */}
      <div className="rounded-2xl border border-primary-line bg-primary-soft/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-fg sm:text-sm">
                <Icon name="sparkles" size={16} className="text-primary" />
                {pickLang(
                  lang,
                  "هم‌بنیان‌گذار هوشمند ایده (AI Product Co-Founder)",
                  "المؤسّس المشارك الذكي للفكرة (AI Product Co-Founder)",
                  "AI Product Co-Founder",
                )}
              </span>
              <span className={`badge ${ideaDepth.badge} !text-[10px]`}>{ideaDepth.label}</span>
            </div>
            <p className="mt-1 text-xs leading-6 text-fg-2">
              {pickLang(
                lang,
                "فقط یک جمله نوشته‌اید؟ با یک کلیک، ایدهٔ شما را به توصیف کامل محصول شامل مخاطبان، جریان‌های کاربری، صفحات کلیدی و سؤالات اختصاصی حوزهٔ کسب‌وکارتان تبدیل می‌کنیم.",
                "كتبت جملة واحدة فقط؟ بنقرة واحدة نحوّلها إلى وصف كامل للمنتج يشمل الجمهور ومسارات المستخدم والشاشات الأساسية وأسئلة مخصصة لمجال عملك.",
                "Only wrote a single sentence? With one click we turn it into a full product brief with target users, user flows, key screens, and tailored domain questions.",
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {previousIdea !== null && (
              <button
                type="button"
                className="btn-ghost btn-sm text-xs"
                onClick={() => {
                  setIdea(previousIdea);
                  setPreviousIdea(null);
                }}
              >
                <Icon name="refresh" size={13} />
                {pickLang(lang, "بازگشت به متن قبلی", "العودة للنص السابق", "Restore previous text")}
              </button>
            )}
            <button
              type="button"
              className="btn-primary btn-sm shrink-0"
              onClick={() => void expandIdeaWithCoFounder()}
              disabled={expandBusy || busy || idea.trim().length < 10}
            >
              {expandBusy ? (
                <span className="spinner !size-3.5 !border-white/40 !border-t-white" aria-hidden="true" />
              ) : (
                <Icon name="sparkles" size={14} />
              )}
              {expandBusy
                ? pickLang(lang, "در حال عمیق‌سازی ایده…", "جارٍ تعميق الفكرة…", "Expanding idea…")
                : pickLang(lang, "تکمیل و عمیق‌سازی هوشمند ایده", "توسيع وتعميق الفكرة بالذكاء الاصطناعي", "Expand & Enrich Idea with AI")}
            </button>
          </div>
        </div>

        {expandError && (
          <p role="alert" className="mt-2.5 text-xs font-medium text-danger-fg">
            {expandError}
          </p>
        )}

        {expandedBrief && (
          <div className="mt-4 space-y-3 rounded-xl border border-line bg-surface p-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-white"
                  style={{ backgroundColor: expandedBrief.suggestedColor }}
                  aria-hidden="true"
                >
                  <Icon name="sparkles" size={14} />
                </span>
                <div>
                  <div className="text-sm font-extrabold text-fg">{expandedBrief.suggestedName}</div>
                  {expandedBrief.valueProposition && (
                    <p className="text-[11px] leading-5 text-muted">{expandedBrief.valueProposition}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={applyExpandedBrief}
              >
                <Icon name="check" size={14} />
                {pickLang(lang, "اعمال در ایده و نام پروژه", "تطبيق على الفكرة واسم المشروع", "Apply to idea & name")}
              </button>
            </div>

            <div className="rounded-lg border border-line bg-surface-2 p-3 leading-6 text-fg-2">
              {expandedBrief.expandedIdea}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {expandedBrief.recommendedScreens.length > 0 && (
                <div>
                  <div className="mb-1.5 font-bold text-fg">
                    {pickLang(lang, "صفحات پیشنهادی:", "الشاشات المقترحة:", "Recommended screens:")}
                  </div>
                  <ul className="space-y-1 text-fg-2">
                    {expandedBrief.recommendedScreens.map((sc) => (
                      <li key={sc.name} className="flex items-start gap-1.5">
                        <Icon name="layers" size={12} className="mt-1 shrink-0 text-primary" />
                        <span>
                          <strong className="text-fg">{sc.name}:</strong> {sc.purpose}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {expandedBrief.userFlows.length > 0 && (
                <div>
                  <div className="mb-1.5 font-bold text-fg">
                    {pickLang(lang, "جریان‌های کلیدی کاربر:", "مسارات المستخدم الأساسية:", "Key user flows:")}
                  </div>
                  <ul className="space-y-1 text-fg-2">
                    {expandedBrief.userFlows.map((flow) => (
                      <li key={flow} className="flex items-start gap-1.5">
                        <Icon
                          name={lang === "en" ? "arrow-right" : "arrow-left"}
                          size={12}
                          className="mt-1 shrink-0 text-success"
                        />
                        <span>{flow}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {expandedBrief.targetPersona && (
              <div className="border-t border-line pt-2 text-[11px] text-muted">
                <strong className="text-fg">
                  {pickLang(lang, "مخاطبان اصلی:", "الجمهور المستهدف:", "Target audience:")}
                </strong>{" "}
                {expandedBrief.targetPersona}
                {expandedBrief.needsCloudHint?.reason && (
                  <>
                    {" · "}
                    <strong className="text-fg">
                      {pickLang(lang, "پیشنهاد زیرساخت:", "اقتراح البنية التحتية:", "Infrastructure hint:")}
                    </strong>{" "}
                    {expandedBrief.needsCloudHint.reason}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <details
        className="idea-questions rounded-2xl border border-line bg-surface p-4"
        open={suggestedQuestions.length > 0}
      >
        <summary className="flex flex-wrap items-center justify-between gap-2 cursor-pointer font-bold text-fg">
          <span className="inline-flex items-center gap-2">
            <Icon name="list" size={16} className="text-primary" />
            {pickLang(
              lang,
              "پرسش‌های هوشمند برای شخصی‌سازی دقیق‌تر",
              "أسئلة ذكية لتخصيص أدق",
              "Smart questions for sharper results",
            )}
            {suggestedQuestions.length > 0 ? (
              <span className="badge badge-brand !text-[10px]">
                {pickLang(
                  lang,
                  `${formatLocalizedNumber(suggestedQuestions.length, lang)} سؤال اختصاصی آماده`,
                  `${formatLocalizedNumber(suggestedQuestions.length, lang)} أسئلة مخصصة جاهزة`,
                  `${formatLocalizedNumber(suggestedQuestions.length, lang)} tailored questions ready`,
                )}
              </span>
            ) : (
              <span className="text-xs font-normal text-muted">
                {pickLang(
                  lang,
                  "(اختیاری — با گزینه‌های ۱-کلیکی)",
                  "(اختياري — مع خيارات بنقرة واحدة)",
                  "(Optional — with 1-click chips)",
                )}
              </span>
            )}
          </span>
          <Icon name="chevron-down" size={15} className="text-muted" />
        </summary>
        <p className="mt-2 text-xs leading-6 text-muted">
          {pickLang(
            lang,
            "روی گزینه‌های آماده کلیک کنید یا به زبان خودتان بنویسید. هر موردی را که مطمئن نیستید خالی بگذارید؛ تیم ساخت بهترین حالت استاندارد را انتخاب می‌کند.",
            "انقر على الخيارات الجاهزة أو اكتب بأسلوبك. اترك أي سؤال غير متأكد منه فارغاً؛ سيختار فريق البناء أفضل إعداد قياسي.",
            "Click quick chips or type in your own words. Leave anything you're unsure about blank — the AI team will pick smart defaults.",
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => void suggestQuestions()}
            disabled={questionsBusy || busy}
          >
            {questionsBusy ? <span className="spinner !size-3.5" aria-hidden="true" /> : <Icon name="sparkles" size={14} />}
            {questionsBusy
              ? pickLang(
                  lang,
                  "در حال طراحی سؤالات متناسب با ایدهٔ شما…",
                  "جارٍ تصميم أسئلة مخصصة لفكرتك…",
                  "Generating tailored questions…",
                )
              : pickLang(
                  lang,
                  "پیشنهاد سؤالات اختصاصی برای همین ایده",
                  "اقتراح أسئلة مخصصة لهذه الفكرة",
                  "Suggest tailored questions for this idea",
                )}
          </button>
          <span className="text-[11px] text-muted">
            {pickLang(lang, "از سهمیهٔ مدل انتخابی استفاده می‌کند", "يستخدم من حصة النموذج المختار", "Uses selected model quota")}
          </span>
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
          {pickLang(
            lang,
            `مجموع متن ارسالی به تیم ساخت: ${formatLocalizedNumber(enrichedIdea.length, lang)} از ۵٬۰۰۰ کاراکتر`,
            `إجمالي النص المُرسل لفريق البناء: ${formatLocalizedNumber(enrichedIdea.length, lang)} من 5,000 حرف`,
            `Total text sent to AI build team: ${formatLocalizedNumber(enrichedIdea.length, lang)} of 5,000 characters`,
          )}
        </p>
      </details>
    </div>
  );

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col gap-6" aria-labelledby="new-project-title">
      <div className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 id="new-project-title" className="section-title">
            {pickLang(
              lang,
              "ساخت پروژهٔ جدید با تیم هوش مصنوعی",
              "إنشاء مشروع جديد مع فريق الذكاء الاصطناعي",
              "Create a New Project with AI",
            )}
          </h2>
        </div>
      </div>

      {/* Product Category Selector: Business Apps vs Dedicated Game Studio (Phaser 3) */}
      <div dir="rtl" className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setStudioCategory("business")}
          className={`flex flex-col items-start rounded-2xl border p-4 text-start transition ${
            studioCategory === "business"
              ? "border-primary bg-primary-soft/40 shadow-xs"
              : "border-line bg-surface-2 hover:border-primary-line"
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-sm font-extrabold text-fg">اپ و سایت کسب‌وکار</span>
            <span className="badge badge-success text-[10px]">فعال</span>
          </div>
          <p className="mt-1 text-xs leading-6 text-muted">
            فروشگاه، نوبت‌دهی، منوی دیجیتال، CRM، سایت شرکتی و اپلیکیشن اندروید (APK) اختصاصی.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStudioCategory("game")}
          className={`flex flex-col items-start rounded-2xl border p-4 text-start transition ${
            studioCategory === "game"
              ? "border-amber-400/60 bg-amber-500/10 shadow-xs"
              : "border-line bg-surface-2 hover:border-amber-400/40"
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-sm font-extrabold text-fg">استودیو بازی‌سازی</span>
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
              بتا فعال · Phaser 3
            </span>
          </div>
          <p className="mt-1 text-xs leading-6 text-muted">
            موتور اختصاصی بازی‌سازی دوبعدی مبتنی بر Phaser 3 (جدا از موتور ساخت اپ و سایت کسب‌وکار).
          </p>
        </button>
      </div>

      {studioCategory === "game" ? (
        <div dir="rtl" className="space-y-4 rounded-3xl border border-amber-400/30 bg-amber-500/10 p-6 text-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-fg">استودیو بازی‌سازی اختصاصی (مبتنی بر Phaser 3 — بتا)</h3>
              <p className="mt-1 text-xs leading-6 text-fg-2">
                قالب بازی را انتخاب کنید تا بلافاصله با موتور <strong>Phaser 3</strong> ساخته شود؛ سپس می‌توانید با هوش مصنوعی مراحل، گرافیک و قوانین آن را شخصی‌سازی کرده و خروجی وب یا اندروید (APK) بگیرید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioCategory("business")}
              className="btn-secondary btn-sm shrink-0"
            >
              بازگشت به اپ و سایت کسب‌وکار
            </button>
          </div>

          {error ? (
            <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-fg">دونده کویر (Desert Runner)</span>
                  <span className="badge badge-warning text-[10px]">اکشن / رکوردی</span>
                </div>
                <p className="mt-1.5 text-xs leading-6 text-muted">
                  بازی دوبعدی ۶۰ فریم با فیزیک پرش، جمع‌آوری سکه، موانع پویا، کنترل لمسی موبایل + صفحه‌کلید و ذخیره بهترین رکورد.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void launchPhaserGameKit(
                    "phaser-runner",
                    "یک بازی دوبعدی اکشن و رکوردی به نام «دونده کویر» با موتور Phaser 3 شامل فیزیک پرش، جمع‌آوری سکه، موانع پویا، افزایش تدریجی سرعت، کنترل لمسی موبایل و صفحه‌کلید و ذخیره بهترین رکورد.",
                    "دونده کویر",
                  )
                }
                className="btn-primary btn-sm w-full"
              >
                {busy ? "در حال ساخت بازی..." : "ساخت فوری و پیش‌نمایش زنده"}
              </button>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-fg">برج جواهرات (Gem Match)</span>
                  <span className="badge badge-info text-[10px]">پازل Match-3</span>
                </div>
                <p className="mt-1.5 text-xs leading-6 text-muted">
                  بازی پازل دوبعدی با شبکه ۶×۶ جواهرات رنگی، جابه‌جایی لمسی، تشخیص ردیف ۳تایی، شمارش حرکت و ذخیره رکورد.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void launchPhaserGameKit(
                    "phaser-puzzle",
                    "یک بازی پازل Match-3 به نام «برج جواهرات» با موتور Phaser 3 شامل شبکه ۶×۶ جواهرات رنگی، جابه‌جایی لمسی، تشخیص ردیف‌های سه‌تایی افقی و عمودی، شمارش حرکات باقی‌مانده و ذخیره رکورد.",
                    "برج جواهرات",
                  )
                }
                className="btn-primary btn-sm w-full"
              >
                {busy ? "در حال ساخت بازی..." : "ساخت فوری و پیش‌نمایش زنده"}
              </button>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-fg">شکارچی ستارگان (Space Shooter)</span>
                  <span className="badge badge-success text-[10px]">آرکید فضایی</span>
                </div>
                <p className="mt-1.5 text-xs leading-6 text-muted">
                  بازی تیراندازی فضایی با شلیک لیزر خودکار و دستی، امواج دشمنان با سرعت افزایشی، سیستم ۳ جان و ذخیره رکورد.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void launchPhaserGameKit(
                    "phaser-shooter",
                    "یک بازی آرکید تیراندازی فضایی به نام «شکارچی ستارگان» با موتور Phaser 3 شامل حرکت لمسی و صفحه‌کلید سفینه، شلیک لیزر، موج دشمنان با افزایش تدریجی سرعت، ۳ جان و ذخیره بهترین رکورد.",
                    "شکارچی ستارگان",
                  )
                }
                className="btn-primary btn-sm w-full"
              >
                {busy ? "در حال ساخت بازی..." : "ساخت فوری و پیش‌نمایش زنده"}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-fg">ساخت بازی دلخواه با هوش مصنوعی (Phaser 3)</h4>
                <p className="text-[11px] text-muted">
                  ایده بازی دوبعدی خود را بنویسید (مثلاً آجرشکن، مار کلاسیک، دفاع از قلعه یا بازی آموزشی کودکان) تا با موتور Phaser 3 طراحی و کدنویسی شود.
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCustomGameTarget("app")}
                  className={`rounded-lg border px-2.5 py-1 font-bold ${
                    customGameTarget === "app"
                      ? "border-primary bg-primary-soft text-primary-soft-fg"
                      : "border-line bg-surface-2 text-muted"
                  }`}
                >
                  اپ اندروید (APK)
                </button>
                <button
                  type="button"
                  onClick={() => setCustomGameTarget("website")}
                  className={`rounded-lg border px-2.5 py-1 font-bold ${
                    customGameTarget === "website"
                      ? "border-primary bg-primary-soft text-primary-soft-fg"
                      : "border-line bg-surface-2 text-muted"
                  }`}
                >
                  بازی وب (HTML5)
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={customGameTitle}
                onChange={(e) => setCustomGameTitle(e.target.value)}
                placeholder="نام بازی (اختیاری، مثلاً آجرشکن فضایی)"
                className="input text-xs sm:col-span-1"
              />
              <input
                type="text"
                value={customGameIdea}
                onChange={(e) => setCustomGameIdea(e.target.value)}
                placeholder="قوانین، سبک، مراحل و کنترل بازی را توضیح دهید..."
                className="input text-xs sm:col-span-2"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => void launchCustomPhaserGame()}
                className="btn-primary btn-sm"
              >
                {busy ? "در حال ایجاد پروژه بازی..." : "شروع طراحی بازی سفارشی با Phaser 3"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className={studioCategory === "game" ? "hidden" : "flex flex-col gap-6"}>
      <div className="hidden">
        <div>
          <h2 className="hidden">
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {mode === "simple"
              ? pickLang(
                  lang,
                  "بدون نیاز به دانش برنامه‌نویسی؛ فقط بگویید چه می‌خواهید تا تیم تخصصی آن را طراحی و پیاده‌سازی کند.",
                  "دون الحاجة لخبرة برمجية؛ فقط صف ما تريده ليقوم الفريق المتخصص بتصميمه وتطويره.",
                  "No coding needed — just describe what you want and our AI team will design and build it.",
                )
              : pickLang(
                  lang,
                  "انتخاب گام‌به‌گام نوع محصول، سرور، فناوری ساخت و مدل هوش مصنوعی.",
                  "اختيار خطوة بخطوة لنوع المنتج والخادم وتقنية البناء ونموذج الذكاء الاصطناعي.",
                  "Step-by-step control over product type, hosting, stack, and AI model.",
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            aria-label={pickLang(lang, "حالت فرم ساخت پروژه", "وضع نموذج إنشاء المشروع", "Project form mode")}
            size="md"
            value={mode}
            onValueChange={(next) => {
              if (next === "simple" || next === "advanced") switchMode(next);
            }}
            items={[
              {
                value: "simple",
                label: (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Icon name="sparkles" size={14} />
                    {pickLang(lang, "شروع آسان (پیشنهادی)", "بداية سهلة (موصى به)", "Easy Start (Recommended)")}
                  </span>
                ),
              },
              {
                value: "advanced",
                label: (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Icon name="settings" size={14} />
                    {pickLang(lang, "تنظیمات پیشرفته", "إعدادات متقدمة", "Advanced Setup")}
                  </span>
                ),
              },
            ]}
          />
        </div>
      </div>

      {mode === "advanced" && (
        <div className="w-full max-w-xl">
          <Progress steps={steps} activeIndex={safeStep} lang={lang} />
        </div>
      )}

      {/* ============================== SIMPLE MODE (Non-Technical Default) ============================== */}
      {mode === "simple" && (
        <div className="flex flex-col gap-6">
          <Question
            number={1}
            lang={lang}
            title={pickLang(
              lang,
              "می‌خواهید وب‌سایت، وب‌اپلیکیشن یا اپلیکیشن موبایل بسازید؟",
              "هل تريد بناء موقع ويب، تطبيق ويب أم تطبيق موبايل؟",
              "Do you want to build a Website, Web App, or Mobile App?",
            )}
            description={pickLang(
              lang,
              "تنظیمات فنی، معماری و سرور به شکل خودکار و استاندارد برای شما انتخاب می‌شوند.",
              "يتم اختيار الإعدادات التقنية والمعمارية والخادم تلقائياً وبأفضل المعايير لك.",
              "Technical architecture, stack, and hosting are automatically configured with best practices.",
            )}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Choice
                selected={productType === "website"}
                onClick={() => selectProductType("website")}
                icon="globe"
                title={pickLang(lang, "وب‌سایت آنلاین", "موقع ويب أونلاين", "Online Website")}
                text={pickLang(
                  lang,
                  "مناسب معرفی کسب‌وکار، فروشگاه، منوی آنلاین و صفحات فرود سریع و واکنش‌گرا.",
                  "مناسب للتعريف بالأعمال، المتاجر، القوائم الرقمية وصفحات الهبوط السريعة والمتجاوبة.",
                  "Great for business sites, stores, digital menus, and fast responsive landing pages.",
                )}
                badge={pickLang(lang, "سریع و آماده", "سريع وجاهز", "Fast & Ready")}
              />
              <Choice
                selected={productType === "webapp"}
                onClick={() => selectProductType("webapp")}
                icon="layers"
                title={pickLang(lang, "وب‌اپلیکیشن و سامانه", "تطبيق ويب ونظام", "Web App & Platform")}
                text={pickLang(
                  lang,
                  "مناسب پنل مدیریت، نوبت‌دهی، CRM، داشبورد و سرویس‌های تعاملی با دیتابیس.",
                  "مناسب للوحات الإدارة، الحجوزات، CRM، التقارير والخدمات التفاعلية مع قاعدة بيانات.",
                  "Built for admin dashboards, booking portals, CRMs, and interactive database-backed apps.",
                )}
                badge={pickLang(lang, "فول‌استک", "متكامل Full-Stack", "Full-Stack")}
              />
              <Choice
                selected={productType === "app"}
                onClick={() => selectProductType("app")}
                icon="smartphone"
                title={pickLang(lang, "اپلیکیشن موبایل (اندروید)", "تطبيق موبايل (أندرويد)", "Mobile App (Android)")}
                text={pickLang(
                  lang,
                  "ساخت فایل نصب اندروید (APK) برای استفاده مستقیم روی گوشی همراه.",
                  "إنشاء ملف تثبيت أندرويد (APK) جاهز للاستخدام المباشر على الهاتف.",
                  "Builds an installable Android APK package ready to run directly on phones.",
                )}
                badge={pickLang(lang, "خروجی APK", "ملف APK", "APK Output")}
              />
            </div>

            {kind === "app" && (
              <div className="panel-muted mt-1 flex flex-col gap-3 p-4">
                <div>
                  <h3 className="text-sm font-bold text-fg">
                    {pickLang(
                      lang,
                      "اطلاعات اپلیکیشن کجا ذخیره شود؟",
                      "أين يجب حفظ بيانات التطبيق؟",
                      "Where should app data be stored?",
                    )}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    {pickLang(
                      lang,
                      "برای ابزارهای شخصی گزینهٔ اول سریع‌تر و بدون نیاز به راه‌اندازی اینترنت و سرور است.",
                      "للأدوات الشخصية، الخيار الأول أسرع ويعمل دون الحاجة لإنترنت أو خادم.",
                      "For personal tools, on-device storage is faster and works offline with no server setup.",
                    )}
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
                    title={pickLang(lang, "فقط روی خود گوشی (شخصی)", "على الهاتف فقط (شخصي)", "On Device Only (Personal)")}
                    text={pickLang(
                      lang,
                      "همهٔ اطلاعات داخل گوشی ذخیره می‌شود و بدون اینترنت هم کار می‌کند. مناسب حسابداری شخصی، یادداشت و چک‌لیست.",
                      "تُحفظ جميع البيانات داخل الهاتف ويعمل دون إنترنت. مناسب للمصاريف الشخصية، الملاحظات وقوائم التحقق.",
                      "All data stays on the phone and works offline. Ideal for personal finance, notes, and checklists.",
                    )}
                    badge={pickLang(lang, "ساده‌ترین حالت", "الأبسط", "Simplest")}
                  />
                  <Choice
                    selected={needsCloud === true}
                    onClick={() => {
                      setNeedsCloud(true);
                      setHosting("none");
                      setError(null);
                    }}
                    icon="cloud"
                    title={pickLang(lang, "آنلاین و مشترک بین کاربران", "أونلاين ومشترك بين المستخدمين", "Online & Shared Across Users")}
                    text={pickLang(
                      lang,
                      "مناسب زمانی که مشتریان یا همکاران مختلف باید اطلاعات مشترک ثبت و مشاهده کنند.",
                      "مناسب عندما يحتاج العملاء أو أعضاء الفريق لتسجيل وعرض بيانات مشتركة.",
                      "Best when customers or team members need to sync and share live data across devices.",
                    )}
                  />
                </div>
              </div>
            )}
          </Question>

          <Question
            number={2}
            lang={lang}
            title={pickLang(
              lang,
              "با یک تمپلیت واقعی شروع کنید یا ایده‌تان را از صفر بنویسید",
              "ابدأ بقالب حقيقي جاهز أو اكتب فكرتك من الصفر",
              "Start from a real Starter Kit or describe your idea from scratch",
            )}
            description={pickLang(
              lang,
              "می‌توانید یکی از تمپلیت‌های کد واقعیِ زیر را با ۱ کلیک ریمیکس کنید (تحویل فوری و کیفیت تضمینی)، یا ایدهٔ اختصاصی خودتان را بنویسید.",
              "يمكنك عمل ريمكس لأحد القوالب البرمجية الحقيقية أدناه بنقرة واحدة (تسليم فوري وجودة مضمونة)، أو كتابة فكرتك الخاصة.",
              "Remix one of the production starter kits below in 1 click (instant setup, guaranteed quality), or write your own custom idea.",
            )}
          >
            <StarterKitGallery
              selectedId={starterKitId}
              disabled={busy}
              onSelect={applyStarterKit}
              onClear={() => setStarterKitId(null)}
            />

            <details className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
              <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-muted hover:text-fg">
                <span>
                  {pickLang(
                    lang,
                    "ایده‌های پیشنهادی بیشتر برای شروع از صفر (الگوهای متنی)",
                    "أفكار مقترحة إضافية للبدء من الصفر (قوالب نصية)",
                    "More starter prompt ideas to build from scratch",
                  )}
                </span>
                <Icon name="chevron-down" size={14} />
              </summary>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {STARTER_BLUEPRINTS.map((rawBp) => {
                  const bp = localizeBlueprint(rawBp, lang);
                  const active = !starterKitId && idea.trim() === bp.idea.trim();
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
                            {bp.kind === "website"
                              ? pickLang(lang, "سایت", "موقع", "Web")
                              : pickLang(lang, "اپ", "تطبيق", "App")}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-5 text-muted">{bp.subtitle}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </details>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-bold text-fg" htmlFor="idea-simple">
                  {pickLang(lang, "شرح ایده و امکانات موردنظر", "وصف الفكرة والمزايا المطلوبة", "Describe your idea & desired features")}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={applyLuckyIdea}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-full border border-primary-line/70 bg-primary-soft/60 px-2.5 py-1 text-[11px] font-bold text-primary-soft-fg transition hover:bg-primary-soft"
                  >
                    <Icon name="sparkles" size={13} />
                    {pickLang(lang, "پیشنهاد شانسی ایده", "فكرة عشوائية ملهمة", "I'm Feeling Lucky")}
                  </button>
                  <VoiceInputButton
                    disabled={busy}
                    onTranscript={(chunk) => setIdea((prev) => appendVoiceTranscript(prev, chunk, 5000))}
                  />
                  <span className={`text-xs ${idea.trim().length >= 15 ? "text-success-fg" : "text-faint"}`}>
                    {pickLang(
                      lang,
                      `${formatLocalizedNumber(idea.trim().length, lang)} / حداقل ۱۵ کاراکتر`,
                      `${formatLocalizedNumber(idea.trim().length, lang)} / 15 حرفاً على الأقل`,
                      `${formatLocalizedNumber(idea.trim().length, lang)} / min 15 chars`,
                    )}
                  </span>
                </div>
              </div>
              <textarea
                id="idea-simple"
                aria-label={pickLang(lang, "توضیحات ایده", "وصف الفكرة", "Idea description")}
                className="input min-h-36 resize-y leading-7"
                placeholder={pickLang(
                  lang,
                  "به زبان ساده بنویسید: این سایت یا برنامه برای چه کاری است؟ کاربر در آن چه صفحاتی می‌بیند و چه دکمه‌ها یا فرم‌هایی نیاز دارد؟ (حتی یک یا دو جمله هم برای شروع کافی است)",
                  "اكتب بلغة بسيطة: ما هدف هذا الموقع أو التطبيق؟ ما الشاشات التي يراها المستخدم وما الأزرار أو النماذج المطلوبة؟ (جملة أو جملتان تكفي للبدء)",
                  "Describe in plain language: What is this site or app for? What pages should users see and what actions or forms do they need? (Even 1–2 sentences is enough to start.)",
                )}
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

              {/* Google AI Studio–style Supercharge Capability Chips */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface-2/70 p-2.5">
                <span className="inline-flex items-center gap-1 px-1 text-[11px] font-bold text-muted">
                  <Icon name="zap" size={12} className="text-primary" />
                  {pickLang(lang, "افزودن سریع قابلیت‌ها:", "إضافة سريعة للمزايا:", "Supercharge with:")}
                </span>
                {capabilityChips.map((chip) => {
                  const active = selectedCapabilities.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={active}
                      onClick={() => toggleCapability(chip.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-primary bg-primary-soft font-bold text-primary-soft-fg"
                          : "border-line bg-surface text-fg-2 hover:border-primary-line hover:text-fg"
                      }`}
                    >
                      <Icon name={active ? "check" : chip.icon} size={12} />
                      {chip.label[lang]}
                    </button>
                  );
                })}
              </div>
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

            {/* Google AI Studio–style Fast-Track Prompt-to-Live Mode Selector */}
            {!starterKitId && (
              <div className="rounded-2xl border border-line bg-surface-2/80 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-fg">
                    <Icon name="zap" size={15} className="text-primary" />
                    {pickLang(lang, "نحوهٔ اجرای ساخت محصول", "طريقة تنفيذ بناء المنتج", "Build execution mode")}
                  </div>
                  <div className="inline-flex rounded-xl border border-line bg-surface p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      aria-pressed={!fastTrack}
                      onClick={() => setFastTrack(false)}
                      className={`rounded-lg px-2.5 py-1 transition ${
                        !fastTrack ? "bg-primary text-primary-fg shadow-xs" : "text-muted hover:text-fg"
                      }`}
                    >
                      {pickLang(lang, "گام‌به‌گام (با بررسی نقشه)", "خطوة بخطوة (مراجعة الخطة)", "Step-by-step (review blueprint)")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={fastTrack}
                      onClick={() => setFastTrack(true)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                        fastTrack ? "bg-primary text-primary-fg shadow-xs" : "text-muted hover:text-fg"
                      }`}
                    >
                      <Icon name="rocket" size={12} />
                      {pickLang(lang, "ساخت سریع (مستقیم تا پیش‌نمایش زنده)", "بناء سريع (مباشرة للمعاينة الحية)", "Fast-Track (straight to live preview)")}
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] leading-5 text-muted">
                  {fastTrack
                    ? pickLang(
                        lang,
                        "به سبک Google AI Studio: تحلیل ایده، تأیید نقشه و ساخت کد به‌صورت خودکار و پیوسته انجام می‌شود تا مستقیماً وارد پیش‌نمایش زنده شوید (هر لحظه قابل توقف است).",
                        "بأسلوب Google AI Studio: يتم تحليل الفكرة واعتماد الخطة وتوليد الكود تلقائياً للوصول مباشرة إلى المعاينة الحية (يمكنك الإيقاف في أي لحظة).",
                        "Google AI Studio style: analyzes your idea, approves the blueprint, and builds code automatically straight into Live Preview (can be paused anytime).",
                      )
                    : pickLang(
                        lang,
                        "ابتدا نقشهٔ صفحات و رنگ‌بندی را می‌بینید و ویرایش می‌کنید، سپس کد ساخته می‌شود.",
                        "تراجع الخطة والألوان وتعدّلها أولاً، ثم ينطلق توليد الكود.",
                        "Review and customize your blueprint screens and colors first, then generate code.",
                      )}
                </p>
              </div>
            )}

            <details className="rounded-xl border border-line bg-surface-2 px-4 py-3">
              <summary className="flex items-center justify-between gap-2 text-xs font-semibold text-fg-2">
                <span className="inline-flex items-center gap-2">
                  <Icon name="settings" size={14} className="text-muted" />
                  {pickLang(
                    lang,
                    "تنظیمات اختیاری (نام پروژه و انتخاب هوش مصنوعی)",
                    "إعدادات اختيارية (اسم المشروع واختيار نموذج الذكاء الاصطناعي)",
                    "Optional settings (project name & AI model)",
                  )}
                </span>
                <span className="text-[11px] font-normal text-muted">
                  {pickLang(lang, "مدل فعال:", "النموذج النشط:", "Active model:")}{" "}
                  {providers.find((p) => p.id === aiProvider)?.label ?? pickLang(lang, "خودکار", "تلقائي", "Auto")}
                </span>
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="simple-name">
                    {pickLang(lang, "نام دلخواه پروژه", "الاسم المفضّل للمشروع", "Custom project name")}{" "}
                    <span className="ms-1 font-normal text-faint">
                      {pickLang(lang, "(اختیاری)", "(اختياري)", "(optional)")}
                    </span>
                  </label>
                  <input
                    id="simple-name"
                    className="input"
                    placeholder={
                      kind === "website"
                        ? pickLang(lang, "مثلاً: فروشگاه گل نرگس", "مثلاً: متجر زهور النرجس", "e.g., Bloom Flower Shop")
                        : pickLang(lang, "مثلاً: حسابداری شخصی من", "مثلاً: مصاريفي الشخصية", "e.g., My Expense Tracker")
                    }
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={60}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="simple-provider">
                    {pickLang(lang, "هوش مصنوعی سازنده", "نموذج الذكاء الاصطناعي", "AI Builder Model")}
                  </label>
                  <Select
                    id="simple-provider"
                    size="lg"
                    className="w-full"
                    items={providerSelectItems}
                    value={aiProvider}
                    onValueChange={(val) => setAiProvider(val as ProviderInfo["id"])}
                    disabled={providerLoading || providers.length === 0}
                  />
                  {providerError && (
                    <p className="form-hint !text-danger-fg">
                      {pickLang(
                        lang,
                        `دریافت فهرست مدل‌ها ناموفق بود: ${providerError}`,
                        `تعذّر جلب قائمة النماذج: ${providerError}`,
                        `Failed to load AI models: ${providerError}`,
                      )}
                    </p>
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
          lang={lang}
          title={pickLang(lang, "چه چیزی می‌خواهید بسازید؟", "ماذا تريد أن تبني؟", "What would you like to build?")}
          description={pickLang(
            lang,
            "نوع محصول خروجی را انتخاب کنید. در مراحل بعدی تنظیمات مربوط به همان محصول نمایش داده می‌شود.",
            "اختر نوع المنتج النهائي. ستظهر في الخطوات التالية الإعدادات الخاصة بهذا المنتج.",
            "Choose your target output. The next steps will adapt to the product type you pick.",
          )}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice
              selected={kind === "website"}
              onClick={() => selectKind("website")}
              icon="globe"
              title={pickLang(lang, "وب‌سایت", "موقع ويب", "Website")}
              text={pickLang(
                lang,
                "سایت واکنش‌گرا برای موبایل و دسکتاپ؛ مناسب معرفی کسب‌وکار، پنل‌ها و سرویس‌های تحت وب.",
                "موقع متجاوب للموبايل وسطح المكتب؛ مناسب للأعمال واللوحات والخدمات السحابية.",
                "Responsive site for mobile & desktop — ideal for business pages, dashboards, and web services.",
              )}
            />
            <Choice
              selected={kind === "app"}
              onClick={() => selectKind("app")}
              icon="smartphone"
              title={pickLang(lang, "اپ اندروید", "تطبيق أندرويد", "Android App")}
              text={pickLang(
                lang,
                "ساخت اپلیکیشن اندروید و آماده‌سازی فایل APK با استفاده از GitHub Actions.",
                "بناء تطبيق أندرويد وتجهيز ملف APK عبر GitHub Actions أو البناء السحابي.",
                "Build an Android app and generate an installable APK package via Cloud Builder or GitHub Actions.",
              )}
            />
          </div>
        </Question>
      )}

      {mode === "advanced" && currentStep === "cloud" && (
        <Question
          number={2}
          lang={lang}
          title={pickLang(
            lang,
            "اپلیکیشن به سرور و فضای ابری نیاز دارد؟",
            "هل يحتاج التطبيق إلى خادم ومساحة سحابية؟",
            "Does your app need a cloud server & database?",
          )}
          description={pickLang(
            lang,
            "اگر کاربران باید اطلاعات مشترک داشته باشند یا از چند دستگاه استفاده کنند، گزینه ابری مناسب‌تر است.",
            "إذا كان المستخدمون يحتاجون لمشاركة البيانات أو المزامنة عبر عدة أجهزة، فالخيار السحابي أنسب.",
            "If users need shared data, accounts, or multi-device sync, choose the cloud option.",
          )}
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
              title={pickLang(lang, "فقط روی گوشی (محلی)", "على الهاتف فقط (محلي)", "On Device Only (Local)")}
              text={pickLang(
                lang,
                "اطلاعات روی خود گوشی ذخیره می‌شوند؛ سرور لازم نیست. مناسب ابزارهای آفلاین، دفترچه و حسابداری شخصی.",
                "تُحفظ البيانات على الهاتف دون الحاجة لخادم. مناسب للأدوات غير المتصلة والملاحظات والمصاريف الشخصية.",
                "Data is stored locally on the phone with no server required. Great for offline utilities, notes, and personal trackers.",
              )}
              badge={pickLang(lang, "ساده‌تر", "أبسط", "Simpler")}
            />
            <Choice
              selected={needsCloud === true}
              onClick={() => {
                setNeedsCloud(true);
                setError(null);
              }}
              icon="cloud"
              title={pickLang(lang, "با سرور و دیتابیس ابری", "مع خادم وقاعدة بيانات سحابية", "Cloud Server & Database")}
              text={pickLang(
                lang,
                "مناسب ورود کاربران، ذخیره اطلاعات مشترک، همگام‌سازی بین دستگاه‌ها و پنل مدیریت.",
                "مناسب لتسجيل دخول المستخدمين، البيانات المشتركة، المزامنة بين الأجهزة ولوحات الإدارة.",
                "Best for user login, shared records, multi-device sync, and admin dashboards.",
              )}
            />
          </div>
        </Question>
      )}

      {mode === "advanced" && currentStep === "hosting" && (
        <Question
          number={kind === "website" ? 2 : 3}
          lang={lang}
          title={pickLang(lang, "محل اجرای پروژه را انتخاب کنید", "اختر مكان استضافة المشروع", "Choose where to host your project")}
          description={pickLang(
            lang,
            "مشخص کنید پروژه روی زیرساخت اختصاصی شما اجرا شود یا از سرویس میزبانی ابری استفاده کند.",
            "حدّد ما إذا كان المشروع سيعمل على خادمك الخاص أو عبر استضافة سحابية مُدارة.",
            "Decide whether to deploy on managed cloud hosting or your own Linux VPS.",
          )}
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Choice
              selected={hosting === "none" || hosting === "vercel"}
              onClick={() => {
                setHosting("none");
                setVpsProvider(null);
                setError(null);
              }}
              icon="globe"
              title={pickLang(lang, "زیردامنهٔ پلتفرم / دریافت ZIP", "النطاق الفرعي / تنزيل ZIP", "Platform Subdomain / ZIP")}
              text={pickLang(
                lang,
                "پس از تسویه، بستهٔ کامل پروژه (ZIP) را دریافت کنید یا با انتخاب دورهٔ استقرار روی زیردامنهٔ اختصاصی پلتفرم منتشر کنید.",
                "بعد التسوية، نزّل حزمة ZIP الكاملة أو انشر مشروعك على النطاق الفرعي للمنصة.",
                "Once settled, export the full ZIP package or deploy to a managed platform subdomain.",
              )}
              badge={pickLang(lang, "پیشنهادی · بدون مدیریت سرور", "موصى به · استضافة مُدارة", "Recommended · Managed")}
            />
            <Choice
              selected={hosting === "vps"}
              onClick={() => {
                setHosting("vps");
                setVpsProvider("own");
                setError(null);
              }}
              icon="server"
              title={pickLang(lang, "VPS خودم را دارم", "لديّ خادم VPS خاص", "I have my own VPS")}
              text={pickLang(
                lang,
                "یک دستور روی سرور اجرا می‌کنید؛ ایجنت Idea2App کد را از GitHub دریافت می‌کند، Build و با HTTPS اجرا می‌کند.",
                "تنفّذ أمراً واحداً على الخادم؛ يجلب وكيل Idea2App الكود من GitHub ويبنيه ويشغّله مع HTTPS تلقائياً.",
                "Run one command on your server — the Idea2App agent pulls from GitHub, builds, and serves over HTTPS.",
              )}
            />
            <Choice
              selected={hosting === "free-vps"}
              onClick={() => {
                setHosting("free-vps");
                setVpsProvider(null);
                setError(null);
              }}
              icon="sparkles"
              title={pickLang(lang, "VPS رایگان می‌خواهم", "أريد خادم VPS مجاني", "I want a Free-Tier VPS")}
              text={pickLang(
                lang,
                "انتخاب ارائه‌دهنده و دریافت راهنمای راه‌اندازی سرور از Oracle، Google یا AWS.",
                "اختر مزوّد الخدمة واحصل على دليل إعداد الخادم من Oracle أو Google أو AWS.",
                "Pick a cloud provider and get a guided setup walkthrough for Oracle, Google Cloud, or AWS.",
              )}
            />
          </div>

          {hosting === "free-vps" && (
            <div className="panel-muted space-y-3 p-4">
              <div>
                <h3 className="text-sm font-bold text-fg">
                  {pickLang(lang, "ارائه‌دهنده VPS را انتخاب کنید", "اختر مزوّد خادم VPS", "Choose a VPS provider")}
                </h3>
                <p className="mt-1 text-xs text-muted">
                  {pickLang(
                    lang,
                    "شرایط ثبت‌نام و دسترسی به پلن‌های رایگان به سیاست‌های هر ارائه‌دهنده بستگی دارد.",
                    "تخضع شروط التسجيل والباقات المجانية لسياسات كل مزوّد خدمة.",
                    "Sign-up requirements and free-tier availability depend on each provider's current policies.",
                  )}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Choice
                  selected={vpsProvider === "oracle"}
                  onClick={() => setVpsProvider("oracle")}
                  icon="cloud"
                  title="Oracle Cloud"
                  text={pickLang(
                    lang,
                    "گزینه‌های Always Free برای برخی منابع محاسباتی.",
                    "خيارات Always Free لبعض موارد الحوسبة.",
                    "Always Free compute tier options for eligible regions.",
                  )}
                  badge={pickLang(lang, "پیشنهادی", "موصى به", "Recommended")}
                />
                <Choice
                  selected={vpsProvider === "gcp"}
                  onClick={() => setVpsProvider("gcp")}
                  icon="cloud"
                  title="Google Cloud"
                  text={pickLang(
                    lang,
                    "پلن‌های رایگان محدود و اعتبارهای آزمایشی.",
                    "باقات مجانية محدودة ورصيد تجريبي.",
                    "Limited free-tier VM and trial cloud credits.",
                  )}
                />
                <Choice
                  selected={vpsProvider === "aws"}
                  onClick={() => setVpsProvider("aws")}
                  icon="cloud"
                  title="Amazon AWS"
                  text={pickLang(
                    lang,
                    "پلن‌های رایگان و اعتبارهای مشروط به شرایط حساب.",
                    "باقات مجانية ورصيد مشروط بسياسات الحساب.",
                    "Free-tier instances and introductory credits subject to account terms.",
                  )}
                />
              </div>
              <p className="rounded-xl border border-warning-line bg-warning-soft p-3 text-xs leading-6 text-warning-fg">
                {pickLang(
                  lang,
                  "توجه: پیش از ثبت‌نام، شرایط احراز هویت، روش پرداخت، محدودیت منطقه‌ای و اعتبار پلن رایگان را در وب‌سایت رسمی سرویس بررسی کنید.",
                  "تنبيه: قبل التسجيل، تحقّق من شروط التوثيق وطرق الدفع والقيود الجغرافية وصلاحية الباقة المجانية على الموقع الرسمي للمزوّد.",
                  "Note: Before signing up, verify identity checks, payment card requirements, regional eligibility, and free-tier terms on the provider's official site.",
                )}
              </p>
            </div>
          )}
        </Question>
      )}

      {mode === "advanced" && currentStep === "details" && kind && (
        <Question
          number={kind === "website" ? 3 : showHosting ? 4 : 3}
          lang={lang}
          title={pickLang(lang, "مشخصات پروژه را وارد کنید", "أدخل تفاصيل المشروع", "Enter your project details")}
          description={pickLang(
            lang,
            "هرچه توضیحات دقیق‌تر باشد، تحلیل نیازمندی‌ها و خروجی اولیه پروژه هدفمندتر خواهد بود.",
            "كلما كان الوصف أدق، كان تحليل المتطلبات والنتيجة الأولية للمشروع أكثر دقة.",
            "The clearer your description, the more accurate the specification and initial build will be.",
          )}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-bold text-fg" htmlFor="idea">
                {pickLang(lang, "توضیحات ایده", "وصف الفكرة", "Idea description")}
              </label>
              <span className={`text-xs ${idea.trim().length >= 15 ? "text-success-fg" : "text-faint"}`}>
                {pickLang(
                  lang,
                  `${formatLocalizedNumber(idea.trim().length, lang)} / حداقل ۱۵ کاراکتر`,
                  `${formatLocalizedNumber(idea.trim().length, lang)} / 15 حرفاً على الأقل`,
                  `${formatLocalizedNumber(idea.trim().length, lang)} / min 15 chars`,
                )}
              </span>
            </div>

            <textarea
              id="idea"
              aria-label={pickLang(lang, "توضیحات ایده", "وصف الفكرة", "Idea description")}
              className="input min-h-36 resize-y leading-7"
              placeholder={pickLang(
                lang,
                "با جزئیات توضیح دهید: محصول برای چه کسانی است؟ چه امکاناتی دارد؟ چه صفحاتی لازم است؟ چه اطلاعاتی باید ثبت یا نمایش داده شود؟",
                "اشرح بالتفصيل: لمن هذا المنتج؟ ما المزايا المطلوبة؟ ما الشاشات اللازمة؟ وما البيانات التي يجب تسجيلها أو عرضها؟",
                "Describe in detail: Who is this product for? What features and screens are needed? What data should be saved or displayed?",
              )}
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
              {EXAMPLES[lang][kind].map((example, index) => (
                <button
                  type="button"
                  key={example}
                  onClick={() => setIdea(example)}
                  className="rounded-full border border-line bg-surface px-3 py-1.5 text-start text-xs text-fg-2 transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
                >
                  {pickLang(
                    lang,
                    `نمونه ${formatLocalizedNumber(index + 1, lang)}: ${example.slice(0, 35)}…`,
                    `مثال ${formatLocalizedNumber(index + 1, lang)}: ${example.slice(0, 35)}…`,
                    `Example ${index + 1}: ${example.slice(0, 38)}…`,
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className={`grid gap-4 ${kind === "app" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <div>
              <label className="label" htmlFor="name">
                {pickLang(lang, "نام پروژه", "اسم المشروع", "Project name")}{" "}
                <span className="ms-1 font-normal text-faint">
                  {pickLang(lang, "(اختیاری)", "(اختياري)", "(optional)")}
                </span>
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
                  {pickLang(lang, "فناوری اپلیکیشن", "تقنية التطبيق", "App Framework")}
                </label>
                <Select
                  id="template"
                  size="lg"
                  className="w-full"
                  items={templateSelectItems}
                  value={template}
                  onValueChange={(val) => {
                    if (val === "capacitor" || val === "expo") setTemplate(val);
                  }}
                />
                <p className="form-hint">
                  {pickLang(
                    lang,
                    "Capacitor امکان پیش‌نمایش و آزمون بصری خودکار توسط تیم هوش مصنوعی را دارد.",
                    "يتيح Capacitor المعاينة الحية والاختبار البصري التلقائي عبر فريق الذكاء الاصطناعي.",
                    "Capacitor enables instant browser preview and automated visual QA by the AI team.",
                  )}
                </p>
              </div>
            )}

            <div>
              <label className="label" htmlFor="provider">
                {pickLang(lang, "مدل هوش مصنوعی", "نموذج الذكاء الاصطناعي", "AI Model")}
              </label>
              <Select
                id="provider"
                size="lg"
                className="w-full"
                items={providerSelectItems}
                value={aiProvider}
                onValueChange={(val) => setAiProvider(val as ProviderInfo["id"])}
                disabled={providerLoading || providers.length === 0}
              />
              {providerError && (
                <p className="form-hint !text-danger-fg">
                  {pickLang(
                    lang,
                    `دریافت فهرست مدل‌ها ناموفق بود: ${providerError}`,
                    `تعذّر جلب قائمة النماذج: ${providerError}`,
                    `Failed to load AI models: ${providerError}`,
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="panel-muted p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
              <Icon name="layers" size={16} className="text-primary" />
              {pickLang(lang, "خلاصهٔ تنظیمات پروژه", "ملخص إعدادات المشروع", "Project Configuration Summary")}
            </h3>
            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <p className="text-muted">{pickLang(lang, "نوع محصول", "نوع المنتج", "Product Type")}</p>
                <p className="mt-1 font-bold text-fg">{projectKindLabel(kind, lang)}</p>
              </div>
              <div>
                <p className="text-muted">{pickLang(lang, "زیرساخت", "البنية التحتية", "Infrastructure")}</p>
                <p className="mt-1 font-bold text-fg">
                  {!online
                    ? pickLang(lang, "محلی، بدون سرور", "محلي، دون خادم", "Local, no server")
                    : effectiveHosting === "none" || effectiveHosting === "vercel"
                      ? pickLang(lang, "زیردامنهٔ پلتفرم / فایل ZIP", "النطاق الفرعي / ملف ZIP", "Platform Subdomain / ZIP")
                      : effectiveHosting === "free-vps"
                        ? pickLang(
                            lang,
                            `VPS رایگان — ${vpsProvider?.toUpperCase() ?? ""}`,
                            `VPS مجاني — ${vpsProvider?.toUpperCase() ?? ""}`,
                            `Free VPS — ${vpsProvider?.toUpperCase() ?? ""}`,
                          )
                        : pickLang(lang, "VPS اختصاصی", "VPS خاص", "Self-hosted VPS")}
                </p>
              </div>
              {kind === "app" && (
                <div>
                  <p className="text-muted">{pickLang(lang, "فناوری اپ", "تقنية التطبيق", "App Stack")}</p>
                  <p className="mt-1 font-bold text-fg">
                    {template === "capacitor" ? "React + Capacitor" : "React Native + Expo"}
                  </p>
                </div>
              )}
              <div>
                <p className="text-muted">{pickLang(lang, "مدل هوش مصنوعی", "نموذج الذكاء الاصطناعي", "AI Model")}</p>
                <p className="mt-1 font-bold text-fg">
                  {providers.find((provider) => provider.id === aiProvider)?.label ??
                    pickLang(lang, "انتخاب نشده", "غير محدد", "Not selected")}
                </p>
              </div>
              <div className="sm:col-span-2 rounded-xl border border-primary-line/50 bg-primary-soft/35 px-3 py-2.5">
                {(() => {
                  const est = estimateProjectPrice({
                    profileId: inferPricingProfile(kind, online, enrichedIdea.length),
                    modelTier: "balanced",
                  });
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-primary">
                          {pickLang(lang, "برآورد شفاف هزینه ساخت این پروژه:", "التكلفة التقديرية لهذا المشروع:", "Estimated Build Cost:")}
                        </span>{" "}
                        <strong className="font-black text-fg">{formatLocalizedToman(est.totalToman, lang)}</strong>
                      </div>
                      <span className="text-[11px] text-muted">
                        {kind === "app"
                          ? pickLang(
                              lang,
                              "شامل بیلد مستقیم APK روی سرور (بدون نیاز به GitHub)",
                              "يشمل بناء APK المباشر على الخادم بدون GitHub",
                              "Includes native in-server APK build (no GitHub needed)",
                            )
                          : pickLang(
                              lang,
                              "شامل خروجی ZIP کامل پس از تسویه · میزبانی زیردامنه اختیاری",
                              "يشمل تصدير ZIP الكامل بعد التسوية",
                              "Includes full ZIP export after settlement · optional hosting",
                            )}
                      </span>
                    </div>
                  );
                })()}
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
            <Icon name={lang === "en" ? "arrow-left" : "arrow-right"} size={16} />
            {pickLang(lang, "مرحله قبل", "الخطوة السابقة", "Previous step")}
          </button>
        ) : (
          <span className="text-xs text-muted">
            {pickLang(
              lang,
              "پس از این مرحله، معمار هوش مصنوعی نقشهٔ صفحات و امکانات را به زبان ساده برایتان آماده می‌کند.",
              "بعد هذه الخطوة، يُعدّ المهندس الذكي خريطة الشاشات والمزايا بلغة واضحة لك.",
              "Next, our AI Architect prepares a clear blueprint of screens and features for your review.",
            )}
          </span>
        )}

        {isLastStep ? (
          <Button
            key="submit-project"
            type="submit"
            variant="filled"
            size="lg"
            loading={busy}
            icon={<Icon name="sparkles" size={16} />}
            disabled={
              busy ||
              !kind ||
              idea.trim().length < 15 ||
              providerLoading ||
              !aiProvider ||
              !providers.some((provider) => provider.id === aiProvider && provider.available)
            }
            className="min-h-11 justify-center text-sm font-bold"
          >
            {busy
              ? pickLang(lang, "در حال آماده‌سازی پروژه…", "جارٍ تجهيز المشروع…", "Preparing project…")
              : starterKitId
                ? pickLang(
                    lang,
                    "ریمیکس فوری تمپلیت و مشاهدهٔ پیش‌نمایش زنده",
                    "ريمكس فوري للقالب ومعاينة حية",
                    "Instant Remix & Live Preview",
                  )
                : pickLang(
                    lang,
                    "ساخت پروژه و شروع کار تیم هوشمند",
                    "إنشاء المشروع وبدء عمل الفريق الذكي",
                    "Create Project & Launch AI Team",
                  )}
          </Button>
        ) : (
          <Button
            key="next-step"
            type="button"
            variant="filled"
            size="lg"
            icon={<Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={16} />}
            onClick={(event) => {
              event.preventDefault();
              goNext();
            }}
            disabled={busy}
            className="min-h-11 justify-center text-sm font-bold"
          >
            {pickLang(lang, "ادامه", "متابعة", "Continue")}
          </Button>
        )}
      </div>
      </div>
    </form>
  );
}
