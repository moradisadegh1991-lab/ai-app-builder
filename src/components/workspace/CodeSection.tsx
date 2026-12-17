"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { AGENT_LABELS } from "@/lib/agents/contracts";
import { assessProjectComplexity, type BuildQualityProfileId } from "@/lib/ai/build-advisor";
import type { BusinessModuleId } from "@/lib/business-modules/catalog";
import type { PreviewEditTarget } from "@/lib/edit-target";
import {
  addVisualAnnotation,
  canSubmitVisualAnnotations,
  composeMultiPinEditInstruction,
  removeVisualAnnotation,
  updateVisualAnnotationNote,
  type VisualAnnotation,
} from "@/lib/visual-annotations";
import {
  agentRoleLabel,
  formatLocalizedDateTime,
  formatLocalizedNumber,
  pickLang,
  templateLabel,
  type AppLanguage,
} from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import type { ShowcaseCategory } from "@/lib/showcase-shared";
import { Icon, type IconName } from "../ui/Icon";
import { BrandAssetsCard } from "./BrandAssetsCard";
import { BuildQualitySelector } from "./BuildQualitySelector";
import { BusinessModulesPicker } from "./BusinessModulesPicker";
import { CloudApkBuildCard } from "./CloudApkBuildCard";
import { DiffSummaryPanel } from "./DiffSummaryPanel";
import { InstantPublishCard } from "./InstantPublishCard";
import { InteractiveProductPreview } from "./InteractiveProductPreview";
import { Section } from "./parts";
import { StudioBuilderRail } from "./StudioBuilderRail";
import { estimateTokens } from "./token-estimate";

type GeneratedFile = { path: string; content: string };
type ViewMode = "studio" | "source" | "diff" | "tools";

const INLINE_EDIT_CHIPS: Record<AppLanguage, string[]> = {
  fa: [
    "ظاهر صفحات مدرن‌تر و خلوت‌تر شود",
    "داده‌های نمونه واقعی فارسی بیشتر اضافه کن",
    "جست‌وجو و فیلتر سریع به صفحه اصلی اضافه کن",
    "دکمه‌ها و فرم‌ها خواناتر و لمسی‌تر شوند",
  ],
  ar: [
    "اجعل مظهر الصفحات أكثر عصرية وبساطة",
    "أضف المزيد من البيانات التجريبية الواقعية باللغة العربية",
    "أضف بحثاً وتصفية سريعة إلى الصفحة الرئيسية",
    "اجعل الأزرار والنماذج أوضح وأسهل للمس",
  ],
  en: [
    "Make the layout cleaner and more modern",
    "Add more realistic sample data",
    "Add quick search and filtering to the home page",
    "Make buttons and forms more readable and touch-friendly",
  ],
};

const TARGETED_EDIT_CHIPS: Record<AppLanguage, string[]> = {
  fa: [
    "متن این بخش را حرفه‌ای‌تر و جذاب‌تر کن",
    "رنگ و ظاهر این بخش را برجسته‌تر کن",
    "این بخش را ساده‌تر و خلوت‌تر کن",
    "یک دکمه یا اقدام کاربردی به این بخش اضافه کن",
  ],
  ar: [
    "اجعل نص هذا القسم أكثر احترافية وجاذبية",
    "أبرز ألوان ومظهر هذا القسم بشكل أوضح",
    "اجعل هذا القسم أبسط وأقل ازدحاماً",
    "أضف زراً أو إجراءً عملياً إلى هذا القسم",
  ],
  en: [
    "Make the copy in this section sharper and more engaging",
    "Make the colors and styling of this section stand out more",
    "Simplify and declutter this section",
    "Add a useful button or action to this section",
  ],
};

function groupByFolder(files: GeneratedFile[]) {
  const groups = new Map<string, GeneratedFile[]>();
  for (const file of files) {
    const slash = file.path.lastIndexOf("/");
    const folder = slash === -1 ? "" : file.path.slice(0, slash);
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  return [...groups.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
}

function fileName(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

function isEditableSourcePath(path: string): boolean {
  return (
    path === "src/App.tsx" ||
    path === "App.tsx" ||
    path === "server/app.ts" ||
    path === "db/schema.sql" ||
    (path.startsWith("src/") &&
      !["src/main.tsx", "src/index.css", "src/vite-env.d.ts", "src/lib/fa.ts", "src/lib/storage.ts", "src/lib/api.ts", "src/theme.ts"].includes(
        path,
      ))
  );
}

function friendlyCheckLabel(name: string, lang: AppLanguage): string {
  switch (name) {
    case "typecheck":
      return pickLang(lang, "ساختار و تایپ TypeScript", "بنية وأنواع TypeScript", "TypeScript types & structure");
    case "entry-exports":
      return pickLang(lang, "فایل‌های ورودی اصلی", "ملفات الدخول الرئيسية", "Entry files & exports");
    case "relative-imports":
      return pickLang(lang, "ایمپورت‌ها و خروجی‌های داخلی", "الاستيرادات والروابط الداخلية", "Internal imports & exports");
    case "source-contract":
      return pickLang(lang, "پکیج‌ها و استاندارد قالب", "الحزم ومعيار القالب", "Packages & template contract");
    case "security-scan":
      return pickLang(lang, "بررسی امنیتی کد", "الفحص الأمني للكود", "Code security scan");
    case "api-alignment":
      return pickLang(lang, "هماهنگی API و دیتابیس", "توافق API وقاعدة البيانات", "API & database alignment");
    case "bundle-check":
      return pickLang(lang, "بسته‌بندی زنده (esbuild + Tailwind)", "التجميع المباشر (esbuild + Tailwind)", "Live bundle (esbuild + Tailwind)");
    case "render":
      return pickLang(lang, "آماده‌سازی فایل‌ها", "تجهيز الملفات", "File rendering");
    default:
      return name;
  }
}

/**
 * Redesigned Code Generation Studio:
 * 1. Pre-generation: Shows a crisp Stage-1 Approved Spec Bridge + streamlined 3-step engine preview + 1-click Build CTA.
 * 2. During generation: Live progress view directly inside the Code Studio with active stage & checkpoint reassurance.
 * 3. Post-generation: Real TypeScript compiler verification badges, Interactive Product Preview, inline quick-edit bar, and full source explorer.
 */
function generationKindLabel(kind: string, lang: AppLanguage): string {
  switch (kind) {
    case "code":
      return pickLang(lang, "ساخت اولیه", "بناء أولي", "Initial build");
    case "edit":
      return pickLang(lang, "ویرایش هوشمند", "تعديل ذكي", "AI edit");
    case "fix":
      return pickLang(lang, "اصلاح خطا", "إصلاح خطأ", "Error fix");
    default:
      return kind;
  }
}

function formatVersionTime(iso: string, lang: AppLanguage): string {
  try {
    return formatLocalizedDateTime(iso, lang);
  } catch {
    return iso;
  }
}

export function CodeSection({
  project,
  base,
  disabled,
  onGenerate,
  onEdit,
  onApplyModules,
  onPublishManaged,
  onUnpublishManaged,
  onToggleShowcase,
  onStartCloudApk,
  onRestoreGeneration,
  onSaveManualFile,
  onEditRequirements,
  onContinue,
  providerLabel,
}: {
  project: ProjectView;
  base?: string;
  disabled: boolean;
  onGenerate: (qualityProfile?: BuildQualityProfileId) => void;
  onEdit?: (instruction: string, target?: PreviewEditTarget | null) => Promise<boolean>;
  onApplyModules?: (modules: BusinessModuleId[], applyWithAi: boolean) => Promise<boolean>;
  onPublishManaged?: (subdomain?: string) => Promise<boolean>;
  onUnpublishManaged?: () => Promise<boolean>;
  onToggleShowcase?: (input: { enabled: boolean; category?: ShowcaseCategory; tagline?: string }) => Promise<boolean>;
  onStartCloudApk?: () => Promise<boolean>;
  onRestoreGeneration?: (generationId: string) => Promise<boolean>;
  onSaveManualFile?: (path: string, content: string) => Promise<boolean>;
  onEditRequirements?: () => void;
  onContinue?: () => void;
  providerLabel?: string;
}) {
  const { lang } = useLanguage();
  const files = useMemo(() => project.generation?.files ?? [], [project.generation?.files]);
  const generations = useMemo(() => project.generations ?? [], [project.generations]);
  const [viewMode, setViewMode] = useState<ViewMode>("studio");
  const [stageExpanded, setStageExpanded] = useState(false);
  const [selectedPath, setSelectedPath] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [quickEdit, setQuickEdit] = useState("");
  const [selectedTarget, setSelectedTarget] = useState<PreviewEditTarget | null>(null);
  const [annotations, setAnnotations] = useState<VisualAnnotation[]>([]);
  const [inspectedDiffId, setInspectedDiffId] = useState<string | null>(null);
  const [diffDismissedForId, setDiffDismissedForId] = useState<string | null>(null);
  const [showTokenDetails, setShowTokenDetails] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoredBanner, setRestoredBanner] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState(false);
  const [editorDraft, setEditorDraft] = useState("");
  const [savingCode, setSavingCode] = useState(false);
  const [savedCodeNotice, setSavedCodeNotice] = useState<string | null>(null);
  const quickEditInputRef = useRef<HTMLTextAreaElement | null>(null);

  const advisorInput = useMemo(
    () => ({
      kind: "code" as const,
      idea: project.idea,
      spec: project.spec,
      textLength: project.idea.length,
      screens: project.spec?.screens.length ?? 1,
      needsBackend: project.spec?.needsBackend ?? project.needsCloud ?? false,
      attachments: project.attachments.length,
      template: project.template,
    }),
    [project.idea, project.spec, project.needsCloud, project.attachments.length, project.template],
  );
  const recommendedProfile = useMemo(() => assessProjectComplexity(advisorInput).recommendedProfile, [advisorInput]);
  const [selectedProfile, setSelectedProfile] = useState<BuildQualityProfileId>(recommendedProfile);

  useEffect(() => {
    setSelectedProfile(recommendedProfile);
  }, [recommendedProfile]);

  const activeGenerationId = project.generation?.id ?? null;

  useEffect(() => {
    setSelectedTarget(null);
    setAnnotations([]);
    if (activeGenerationId && generations.length > 1) {
      setInspectedDiffId(activeGenerationId);
      setDiffDismissedForId(null);
    } else if (generations.length <= 1) {
      setInspectedDiffId(null);
    }
  }, [activeGenerationId, generations.length]);

  useEffect(() => {
    setSelectedPath((current) => {
      if (files.some((file) => file.path === current)) return current;
      return (files.find((file) => /(^|\/)App\.tsx$/.test(file.path)) ?? files[0])?.path ?? "";
    });
  }, [files]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? files.filter((file) => file.path.toLowerCase().includes(q)) : files;
  }, [files, query]);

  useEffect(() => {
    setEditingCode(false);
    setSavedCodeNotice(null);
  }, [selectedPath, activeGenerationId]);

  const current = files.find((file) => file.path === selectedPath) ?? files[0];
  const isWebsite = project.kind === "website";
  const spec = project.spec;
  const needsBackend = Boolean(spec?.needsBackend ?? project.needsCloud);
  const wf = project.workflow;
  const isBuildingCode = Boolean(
    wf && ["queued", "running"].includes(wf.status) && (wf.kind === "code" || wf.kind === "edit" || wf.kind === "fix"),
  );

  const tokenRange = useMemo(
    () =>
      estimateTokens({
        kind: "code",
        textLength: project.idea.length,
        screens: spec?.screens.length ?? 1,
        needsBackend,
        attachments: project.attachments.length,
      }),
    [project.idea.length, spec?.screens.length, needsBackend, project.attachments.length],
  );

  const evalReport = wf?.evaluation?.report as
    | {
        autoFixes?: string[];
        verification?: {
          status?: string;
          checks?: { name: string; status: string; detail: string }[];
        };
      }
    | undefined;

  const passedChecks = evalReport?.verification?.checks?.filter((c) => c.status === "passed") ?? [];
  const totalChecks = evalReport?.verification?.checks?.filter((c) => c.status !== "skipped").length ?? 0;
  const autoFixes = evalReport?.autoFixes ?? [];

  const engineSteps: { icon: IconName; title: string; detail: string }[] = needsBackend
    ? [
        {
          icon: "layers",
          title: pickLang(lang, "۱. قرارداد یکپارچه API و دیتابیس", "١. عقد موحّد للـ API وقاعدة البيانات", "1. Unified API & database contract"),
          detail: pickLang(
            lang,
            "مسیرهای دقیق سرور و جدول‌های PostgreSQL از روی نقشهٔ تأییدشده قفل می‌شوند",
            "تُحدَّد مسارات الخادم وجداول PostgreSQL بدقة انطلاقاً من الخطة المعتمدة",
            "Exact server routes and PostgreSQL tables are locked directly from your approved blueprint",
          ),
        },
        {
          icon: "code",
          title: pickLang(lang, "۲. ساخت هم‌زمان فرانت‌اند و سرور", "٢. بناء الواجهة والخادم بالتوازي", "2. Parallel frontend & backend build"),
          detail: pickLang(
            lang,
            "رابط کاربری فارسی و سرور Hono به‌صورت موازی و هماهنگ نوشته می‌شوند",
            "تُكتب واجهة المستخدم وخادم Hono بالتوازي وبتناغم تام",
            "The responsive UI and Hono API server are generated together in full sync",
          ),
        },
        {
          icon: "shield",
          title: pickLang(lang, "۳. اعتبارسنجی کامپایلر و اصلاح خودکار", "٣. التحقّق بالمُصرّف والإصلاح التلقائي", "3. Compiler verification & auto-fix"),
          detail: pickLang(
            lang,
            "بررسی TypeScript، ایمپورت‌ها، پکیج‌ها و هماهنگی API پیش از تحویل",
            "فحص TypeScript والاستيرادات والحزم وتوافق الـ API قبل التسليم",
            "TypeScript, imports, packages, and API alignment are verified before delivery",
          ),
        },
      ]
    : [
        {
          icon: "layers",
          title: pickLang(lang, "۱. تبدیل مستقیم نقشه به ساختار فنی", "١. تحويل الخطة مباشرةً إلى بنية تقنية", "1. Blueprint to technical structure"),
          detail: pickLang(
            lang,
            "تمام صفحات، امکانات و رنگ برند مرحلهٔ قبل بدون خطا و اتلاف زمان آماده می‌شوند",
            "تُجهَّز جميع الصفحات والمزايا وألوان العلامة من المرحلة السابقة بدقة وسرعة",
            "Every screen, feature, and brand style from your blueprint is mapped cleanly",
          ),
        },
        {
          icon: "sparkles",
          title: pickLang(lang, "۲. کدنویسی کامل رابط کاربری", "٢. برمجة كاملة لواجهة المستخدم", "2. Complete interactive UI build"),
          detail: pickLang(
            lang,
            "صفحات تعاملی، داده‌های نمونه فارسی و طراحی واکنش‌گرا در یک گام دقیق ساخته می‌شوند",
            "تُبنى الصفحات التفاعلية والبيانات التجريبية والتصميم المتجاوب في خطوة واحدة متقنة",
            "Interactive screens, realistic sample data, and responsive layouts built in one crisp pass",
          ),
        },
        {
          icon: "shield",
          title: pickLang(lang, "۳. اعتبارسنجی کامپایلر و رفع خودکار خطا", "٣. التحقّق بالمُصرّف وإصلاح الأخطاء تلقائياً", "3. Compiler verification & auto-heal"),
          detail: pickLang(
            lang,
            "بررسی خودکار TypeScript، ایمپورت‌ها و کتابخانه‌ها تا کد بدون خطا تحویل شود",
            "فحص تلقائي لـ TypeScript والاستيرادات والمكتبات لتسليم كود خالٍ من الأخطاء",
            "Automated TypeScript, import, and package checks ensure error-free code delivery",
          ),
        },
      ];

  // ---------------------------------------------------------------- Live Building View (when generating first version)
  if (files.length === 0 && isBuildingCode && wf) {
    const runningTask = wf.tasks.find((t) => t.status === "running");
    const completedCount = wf.tasks.filter((t) => t.status === "succeeded").length;
    const activeRoleName = runningTask
      ? agentRoleLabel(runningTask.role, lang)
      : pickLang(lang, "آماده‌سازی موتور ساخت کد", "تجهيز محرّك توليد الكود", "Preparing code generation engine");

    return (
      <Section
        icon="sparkles"
        title={
          isWebsite
            ? pickLang(lang, "در حال ساخت وب‌سایت شما…", "جارٍ بناء موقعك الإلكتروني…", "Building your website…")
            : pickLang(lang, "در حال ساخت اپلیکیشن شما…", "جارٍ بناء تطبيقك…", "Building your app…")
        }
        description={pickLang(
          lang,
          "کد پروژه دقیقاً بر اساس نقشهٔ تأییدشده مرحلهٔ قبل در حال تولید و بررسی فنی است.",
          "جارٍ توليد كود المشروع وفحصه تقنياً وفق الخطة المعتمدة من المرحلة السابقة.",
          "Your project code is being generated and verified directly from your approved blueprint.",
        )}
      >
        <div className="flex flex-col gap-5">
          <div className="rounded-2xl border border-primary-line bg-primary-soft/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-fg shadow-xs">
                  <span className="spinner !size-5 !border-white/40 !border-t-white" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-xs font-bold text-primary-soft-fg">
                    {wf.status === "queued"
                      ? pickLang(lang, "در نوبت شروع فوری", "في طابور البدء الفوري", "Queued for immediate start")
                      : pickLang(lang, `مرحلهٔ فعال: ${activeRoleName}`, `المرحلة النشطة: ${activeRoleName}`, `Active stage: ${activeRoleName}`)}
                  </div>
                  <h3 className="mt-0.5 text-base font-extrabold text-fg">
                    {pickLang(
                      lang,
                      `${spec?.appName ?? project.name} در حال ساخت است`,
                      `جارٍ بناء ${spec?.appName ?? project.name}`,
                      `Building ${spec?.appName ?? project.name}`,
                    )}
                  </h3>
                </div>
              </div>
              <span className="badge badge-info">
                {completedCount > 0
                  ? pickLang(
                      lang,
                      `${formatLocalizedNumber(completedCount, lang)} مرحله ذخیره‌شده`,
                      `${formatLocalizedNumber(completedCount, lang)} مراحل محفوظة`,
                      `${formatLocalizedNumber(completedCount, lang)} checkpoints saved`,
                    )
                  : pickLang(lang, "پردازش در پس‌زمینه", "المعالجة في الخلفية", "Running in background")}
              </span>
            </div>

            <p className="mt-3 text-xs leading-6 text-fg-2">
              {pickLang(
                lang,
                "موتور هوشمند پس از نوشتن کد، به‌صورت خودکار ساختار TypeScript، ایمپورت‌ها و کتابخانه‌ها را بررسی و در صورت نیاز اصلاح می‌کند تا خروجی بدون خطا تحویل شما شود. می‌توانید با خیال راحت صفحه را ببندید و بعداً برگردید.",
                "بعد كتابة الكود، يفحص المحرّك الذكي تلقائياً بنية TypeScript والاستيرادات والمكتبات ويُصلح أي مشكلة لتسليمك نتيجة خالية من الأخطاء. يمكنك إغلاق الصفحة والعودة لاحقاً بأمان.",
                "After writing the code, the engine automatically validates TypeScript types, imports, and packages and auto-fixes any issues before delivery. You can safely close this page and come back later.",
              )}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {engineSteps.map((step) => (
              <div key={step.title} className="panel-muted p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-fg">
                  <Icon name={step.icon} size={15} className="text-primary" />
                  <span>{step.title}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-5 text-muted">{step.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>
    );
  }

  // ---------------------------------------------------------------- Pre-Generation View (Stage 1 -> Stage 2 Bridge)
  if (files.length === 0 || !current) {
    return (
      <Section
        icon="sparkles"
        title={pickLang(lang, "ساخت هوشمند کد پروژه", "التوليد الذكي لكود المشروع", "AI Code Studio")}
        description={pickLang(
          lang,
          "بر اساس نقشهٔ تأییدشدهٔ مرحله قبل، کد کامل و بررسی‌شدهٔ محصول شما به‌صورت خودکار ساخته می‌شود.",
          "انطلاقاً من الخطة المعتمدة في المرحلة السابقة، يُولَّد كود منتجك الكامل والمفحوص تلقائياً.",
          "Your complete, compiler-verified codebase is generated automatically from your approved blueprint.",
        )}
        actions={
          onEditRequirements ? (
            <button type="button" className="btn-secondary btn-sm" onClick={onEditRequirements}>
              <Icon name="pencil" size={14} />
              {pickLang(lang, "بازبینی نقشه مرحله قبل", "مراجعة خطة المرحلة السابقة", "Review blueprint")}
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-5">
          {/* Approved Stage 1 Spec Bridge Card */}
          {spec && (
            <div className="rounded-2xl border border-line bg-surface-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl border border-line text-white shadow-xs"
                    style={{ backgroundColor: spec.primaryColor }}
                    aria-hidden="true"
                  >
                    <Icon name={isWebsite ? "globe" : "smartphone"} size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-success-fg">
                      <Icon name="check-circle" size={13} />
                      {pickLang(lang, "نقشهٔ مرحله قبل تأیید و آمادهٔ ساخت است", "خطة المرحلة السابقة معتمدة وجاهزة للبناء", "Blueprint approved and ready to build")}
                    </div>
                    <h3 className="mt-0.5 text-base font-extrabold text-fg">{spec.appName}</h3>
                    <p className="mt-1 text-xs leading-6 text-fg-2">{spec.summary}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="badge">{templateLabel(project.template, lang)}</span>
                  <span className={`badge ${needsBackend ? "badge-info" : "badge-success"}`}>
                    <Icon name={needsBackend ? "cloud" : "zap"} size={12} />
                    {needsBackend
                      ? pickLang(lang, "با سرور و دیتابیس ابری", "مع خادم وقاعدة بيانات سحابية", "With cloud backend & DB")
                      : pickLang(lang, "سریع و مستقل (بدون نیاز به سرور)", "سريع ومستقل (دون حاجة لخادم)", "Fast & standalone (no server needed)")}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid gap-3 border-t border-line pt-3.5 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-[11px] font-bold text-muted">
                    {pickLang(
                      lang,
                      `صفحاتی که ساخته می‌شوند (${formatLocalizedNumber(spec.screens.length, lang)}):`,
                      `الصفحات التي ستُبنى (${formatLocalizedNumber(spec.screens.length, lang)}):`,
                      `Screens to be built (${formatLocalizedNumber(spec.screens.length, lang)}):`,
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {spec.screens.map((screen) => (
                      <span
                        key={screen.name}
                        className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-fg"
                      >
                        {screen.name}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[11px] font-bold text-muted">
                    {pickLang(
                      lang,
                      `امکانات کلیدی (${formatLocalizedNumber(spec.features.length, lang)}):`,
                      `المزايا الأساسية (${formatLocalizedNumber(spec.features.length, lang)}):`,
                      `Key features (${formatLocalizedNumber(spec.features.length, lang)}):`,
                    )}
                  </div>
                  <ul className="space-y-1 text-xs text-fg-2">
                    {spec.features.slice(0, 4).map((feature) => (
                      <li key={feature} className="flex items-start gap-1.5">
                        <Icon name="check" size={13} className="mt-0.5 shrink-0 text-success" />
                        <span className="line-clamp-1">{feature}</span>
                      </li>
                    ))}
                    {spec.features.length > 4 && (
                      <li className="text-[11px] text-muted">
                        {pickLang(
                          lang,
                          `و ${formatLocalizedNumber(spec.features.length - 4, lang)} قابلیت دیگر…`,
                          `و ${formatLocalizedNumber(spec.features.length - 4, lang)} مزايا أخرى…`,
                          `and ${formatLocalizedNumber(spec.features.length - 4, lang)} more features…`,
                        )}
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Streamlined 3-Step Engine Explanation */}
          <div className="grid gap-3 sm:grid-cols-3">
            {engineSteps.map((step) => (
              <div key={step.title} className="rounded-xl border border-line bg-surface p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-fg">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-fg">
                    <Icon name={step.icon} size={14} />
                  </span>
                  <span>{step.title}</span>
                </div>
                <p className="mt-2 text-xs leading-6 text-muted">{step.detail}</p>
              </div>
            ))}
          </div>

          {/* 4-Tier Complexity, Cost & Quality Advisor */}
          <BuildQualitySelector
            input={advisorInput}
            base={base}
            selected={selectedProfile}
            onSelect={setSelectedProfile}
            disabled={disabled}
          />

          {/* One-Click Launch CTA */}
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-primary-line bg-primary-soft/45 p-5 text-center sm:p-6">
            <button
              type="button"
              className="btn-primary btn-lg min-h-12 px-7 text-sm font-extrabold shadow-xs"
              disabled={disabled}
              onClick={() => onGenerate(selectedProfile)}
            >
              <Icon name="sparkles" size={18} />
              {isWebsite
                ? pickLang(lang, "ساخت خودکار کد وب‌سایت", "توليد كود الموقع تلقائياً", "Generate website code")
                : pickLang(lang, "ساخت خودکار کد اپلیکیشن", "توليد كود التطبيق تلقائياً", "Generate app code")}
            </button>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1">
                <Icon name="zap" size={13} className="text-primary" />
                {needsBackend
                  ? pickLang(lang, "زمان تقریبی: ۱ تا ۲ دقیقه", "الوقت التقريبي: ١ إلى ٢ دقيقة", "Est. time: 1–2 minutes")
                  : pickLang(lang, "زمان تقریبی: ۳۰ تا ۶۰ ثانیه", "الوقت التقريبي: ٣٠ إلى ٦٠ ثانية", "Est. time: 30–60 seconds")}
              </span>
              <span className="inline-flex items-center gap-1">
                <Icon name="shield" size={13} className="text-success" />
                {pickLang(lang, "بررسی خودکار TypeScript و ایمپورت‌ها", "فحص تلقائي لـ TypeScript والاستيرادات", "Auto TypeScript & import verification")}
              </span>
              <span className="inline-flex items-center gap-1">
                <Icon name="check-circle" size={13} className="text-primary" />
                {pickLang(lang, "ذخیره خودکار پیشرفت (Checkpoint)", "حفظ تلقائي للتقدّم (Checkpoint)", "Auto-saved progress (Checkpoints)")}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowTokenDetails((v) => !v)}
              className="mt-1 text-[11px] font-medium text-muted underline-offset-4 hover:text-fg hover:underline"
            >
              {showTokenDetails
                ? pickLang(lang, "بستن جزئیات برآورد توکن", "إغلاق تفاصيل تقدير الرموز", "Hide token estimate details")
                : pickLang(lang, "مشاهده برآورد تقریبی توکن (اختیاری)", "عرض التقدير التقريبي للرموز (اختياري)", "View estimated token range (optional)")}
            </button>

            {showTokenDetails && (
              <div className="mt-1 w-full max-w-lg rounded-xl border border-line bg-surface p-3 text-start text-xs text-muted">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {pickLang(lang, "برآورد تقریبی مجموع توکن:", "التقدير التقريبي لإجمالي الرموز:", "Estimated total tokens:")}{" "}
                    <strong className="text-fg">
                      {formatLocalizedNumber(tokenRange.input[0] + tokenRange.output[0], lang)}{" "}
                      {pickLang(lang, "تا", "إلى", "to")}{" "}
                      {formatLocalizedNumber(tokenRange.input[1] + tokenRange.output[1], lang)}{" "}
                      {pickLang(lang, "توکن", "رمز", "tokens")}
                    </strong>
                  </span>
                  {providerLabel && <span className="badge">{providerLabel}</span>}
                </div>
                <p className="mt-1 text-[11px] leading-5">
                  {pickLang(
                    lang,
                    "موتور جدید با حذف مراحل تکراری، مصرف توکن را نسبت به تیم کلاسیک به‌طور چشمگیری کاهش داده است.",
                    "يقلّل المحرّك الجديد استهلاك الرموز بشكل ملحوظ عبر إزالة الخطوات المكررة.",
                    "The streamlined engine eliminates redundant passes to significantly reduce token usage.",
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      </Section>
    );
  }

  // ---------------------------------------------------------------- Post-Generation Code Studio
  const lines = current.content.split("\n");
  const generation = project.generation;
  const screenshots = project.workflow?.screenshots ?? [];
  const projectBase = base ?? `/api/projects/${project.id}`;
  const aiFileCount = files.filter((f) => isEditableSourcePath(f.path)).length;

  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  async function downloadProjectBundle() {
    if (zipBusy) return;
    setZipBusy(true);
    setZipError(null);
    try {
      const response = await fetch(`${projectBase}/export-zip`, { method: "GET" });
      if (!response.ok) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          err.error ??
            pickLang(
              lang,
              "برای دریافت فایل کامل پروژه (ZIP)، ابتدا تسویه حساب پروژه را تکمیل کنید.",
              "للحصول على ملف المشروع (ZIP)، يرجى إكمال تسوية الحساب أولاً.",
              "Complete project settlement to export the full ZIP archive.",
            ),
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${project.slug || "idea2app"}-source.zip`;
        anchor.click();
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      setZipError(error instanceof Error ? error.message : "خطا در دانلود فایل ZIP.");
    } finally {
      setZipBusy(false);
    }
  }

  async function handleQuickEditSubmit() {
    if (!onEdit || disabled || !canSubmitVisualAnnotations(annotations, quickEdit)) return;
    const composed = composeMultiPinEditInstruction(annotations, quickEdit, lang);
    const singleTarget = annotations.length === 1 ? annotations[0]!.target : selectedTarget;
    const ok = await onEdit(composed, singleTarget);
    if (ok) {
      setQuickEdit("");
      setSelectedTarget(null);
      setAnnotations([]);
    }
  }

  async function handleRestoreVersion(generationId: string, versionNumber: number) {
    if (!onRestoreGeneration || disabled || restoringId !== null) return;
    setRestoringId(generationId);
    setRestoredBanner(null);
    try {
      const ok = await onRestoreGeneration(generationId);
      if (ok) {
        setRestoredBanner(
          pickLang(
            lang,
            `نسخهٔ ${formatLocalizedNumber(versionNumber, lang)} با موفقیت بازیابی و فعال شد.`,
            `تمت استعادة وتفعيل الإصدار ${formatLocalizedNumber(versionNumber, lang)} بنجاح.`,
            `Version ${formatLocalizedNumber(versionNumber, lang)} restored and activated.`,
          ),
        );
      }
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <Section
      icon="code"
      title={
        viewMode === "studio"
          ? pickLang(lang, "استودیوی ساخت و پیش‌نمایش زنده", "استوديو البناء والمعاينة الحية", "Live Build & Preview Studio")
          : viewMode === "source"
            ? pickLang(lang, "مرورگر فایل‌های کد پروژه", "متصفّح ملفات كود المشروع", "Project source code explorer")
            : viewMode === "diff"
              ? pickLang(lang, "تغییرات نسخه‌ها و بازگشت ۱-کلیکی", "تغييرات الإصدارات والتراجع الفوري", "Version diffs & 1-click rollback")
              : pickLang(lang, "انتشار، بیلد ابری و ابزارهای کسب‌وکار", "النشر والبناء السحابي وأدوات الأعمال", "Publish, cloud build & business tools")
      }
      description={
        <>
          {pickLang(
            lang,
            `${formatLocalizedNumber(files.length, lang)} فایل آماده (${formatLocalizedNumber(aiFileCount, lang)} فایل کد اختصاصی)`,
            `${formatLocalizedNumber(files.length, lang)} ملفاً جاهزاً (${formatLocalizedNumber(aiFileCount, lang)} ملف كود مخصّص)`,
            `${formatLocalizedNumber(files.length, lang)} files ready (${formatLocalizedNumber(aiFileCount, lang)} custom source files)`,
          )}
          {generation?.model && (
            <>
              {" · "}
              {generation.model.startsWith("starter-kit:") ? (
                <span className="font-semibold text-primary">
                  {pickLang(lang, "تمپلیت آماده (ریمیکس)", "قالب جاهز (ريمكس)", "Starter kit (Remix)")}
                </span>
              ) : generation.model.startsWith("modules:") ? (
                <span className="font-semibold text-primary">
                  {pickLang(lang, "ماژول‌های کسب‌وکار", "وحدات الأعمال", "Business modules")}
                </span>
              ) : (
                <span className="ltr">{generation.model}</span>
              )}
            </>
          )}
        </>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="segmented"
            role="group"
            aria-label={pickLang(lang, "حالت نمایش استودیوی کد", "وضع عرض استوديو الكود", "Code studio view mode")}
          >
            <button
              type="button"
              aria-pressed={viewMode === "studio"}
              onClick={() => setViewMode("studio")}
            >
              <Icon name="eye" size={14} />
              {pickLang(lang, "استودیوی زنده", "الاستوديو الحي", "Live Studio")}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "source"}
              onClick={() => setViewMode("source")}
            >
              <Icon name="code" size={14} />
              {pickLang(
                lang,
                `کدها (${formatLocalizedNumber(files.length, lang)})`,
                `الأكواد (${formatLocalizedNumber(files.length, lang)})`,
                `Code (${formatLocalizedNumber(files.length, lang)})`,
              )}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "diff"}
              onClick={() => {
                if (!inspectedDiffId && activeGenerationId) setInspectedDiffId(activeGenerationId);
                setDiffDismissedForId(null);
                setViewMode("diff");
              }}
            >
              <Icon name="git-branch" size={14} />
              {pickLang(
                lang,
                `تغییرات (${formatLocalizedNumber(generations.length, lang)})`,
                `التغييرات (${formatLocalizedNumber(generations.length, lang)})`,
                `Diff (${formatLocalizedNumber(generations.length, lang)})`,
              )}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "tools"}
              onClick={() => setViewMode("tools")}
            >
              <Icon name="rocket" size={14} />
              {pickLang(lang, "انتشار و ابزارها", "النشر والأدوات", "Publish & Tools")}
            </button>
          </div>
          <button type="button" className="btn-secondary btn-sm" disabled={zipBusy} onClick={() => void downloadProjectBundle()}>
            <Icon name="download" size={14} />
            {zipBusy ? "…" : pickLang(lang, "دانلود ZIP", "تنزيل ZIP", "Download ZIP")}
          </button>
          <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={() => onGenerate(selectedProfile)}>
            <Icon name="refresh" size={14} />
            {pickLang(lang, "ساخت مجدد", "إعادة البناء", "Regenerate")}
          </button>
        </div>
      }
    >
      {zipError && (
        <div role="alert" className="alert alert-warning mb-3 text-xs">
          <Icon name="alert" size={15} />
          <span>{zipError}</span>
        </div>
      )}
      {viewMode === "studio" ? (
        <div className="flex flex-col gap-4">
          {/* Compact Google AI Studio–style Status & Quick Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success-line/80 bg-success-soft/55 px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-success-fg">
                <Icon name="check-circle" size={15} />
                {pickLang(
                  lang,
                  `${spec?.appName ?? project.name} آماده و تأییدشده`,
                  `${spec?.appName ?? project.name} جاهز ومعتمد`,
                  `${spec?.appName ?? project.name} verified & ready`,
                )}
              </span>
              {totalChecks > 0 && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-success-fg ring-1 ring-success-line">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(passedChecks.length, lang)}/${formatLocalizedNumber(totalChecks, lang)} آزمون کامپایلر`,
                    `${formatLocalizedNumber(passedChecks.length, lang)}/${formatLocalizedNumber(totalChecks, lang)} فحوصات`,
                    `${formatLocalizedNumber(passedChecks.length, lang)}/${formatLocalizedNumber(totalChecks, lang)} checks`,
                  )}
                </span>
              )}
              {autoFixes.length > 0 && (
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-soft-fg">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(autoFixes.length, lang)} بهینه‌سازی خودکار`,
                    `${formatLocalizedNumber(autoFixes.length, lang)} إصلاحات تلقائية`,
                    `${formatLocalizedNumber(autoFixes.length, lang)} auto-fixes`,
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm hidden xl:inline-flex"
                onClick={() => setStageExpanded((prev) => !prev)}
                aria-pressed={stageExpanded}
              >
                <Icon name={stageExpanded ? "grid" : "monitor"} size={14} />
                {stageExpanded
                  ? pickLang(lang, "نمایش پنل مکالمه", "إظهار لوحة المحادثة", "Show builder rail")
                  : pickLang(lang, "گسترش پیش‌نمایش", "توسيع المعاينة", "Expand preview")}
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setViewMode("tools")}
              >
                <Icon name="rocket" size={14} />
                {pickLang(lang, "انتشار فوری و ماژول‌ها", "النشر الفوري والوحدات", "Publish & Modules")}
              </button>
              {onContinue && (
                <button type="button" className="btn-primary btn-sm" onClick={onContinue}>
                  {isWebsite
                    ? pickLang(lang, "انتشار سایت", "نشر الموقع", "Deploy site")
                    : pickLang(lang, "ساخت APK", "بناء APK", "Build APK")}
                  <Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Side-by-Side Split Build Studio (Builder Rail + Live Interactive Stage) */}
          <div
            className={`grid min-w-0 items-start gap-4 ${
              onEdit && !stageExpanded ? "xl:grid-cols-[21rem_minmax(0,1fr)]" : "grid-cols-1"
            }`}
          >
            {onEdit && !stageExpanded && (
              <StudioBuilderRail
                project={project}
                disabled={disabled}
                isBuildingCode={isBuildingCode}
                passedChecksCount={passedChecks.length}
                totalChecksCount={totalChecks}
                quickEdit={quickEdit}
                onQuickEditChange={setQuickEdit}
                quickEditInputRef={quickEditInputRef}
                selectedTarget={selectedTarget}
                onClearTarget={() => setSelectedTarget(null)}
                annotations={annotations}
                onUpdateAnnotationNote={(id, note) =>
                  setAnnotations((prev) => updateVisualAnnotationNote(prev, id, note))
                }
                onRemoveAnnotation={(id) =>
                  setAnnotations((prev) => removeVisualAnnotation(prev, id))
                }
                onClearAnnotations={() => setAnnotations([])}
                chips={annotations.length > 0 || selectedTarget ? TARGETED_EDIT_CHIPS[lang] : INLINE_EDIT_CHIPS[lang]}
                onSubmitEdit={handleQuickEditSubmit}
                onInspectDiff={(genId) => {
                  setInspectedDiffId(genId);
                  setDiffDismissedForId(null);
                  setViewMode("diff");
                }}
                onRestoreGeneration={onRestoreGeneration ? handleRestoreVersion : undefined}
                restoringId={restoringId}
                restoredBanner={restoredBanner}
                onDismissRestoredBanner={() => setRestoredBanner(null)}
              />
            )}

            <div className="min-w-0 flex flex-col gap-4">
              <InteractiveProductPreview
                project={project}
                onContinue={onContinue}
                selectedTarget={selectedTarget}
                annotations={annotations}
                editDisabled={disabled || !onEdit}
                onAddAnnotation={
                  onEdit
                    ? (target) => {
                        setAnnotations((prev) => addVisualAnnotation(prev, target));
                        setStageExpanded(false);
                        setTimeout(() => {
                          quickEditInputRef.current?.focus();
                        }, 40);
                      }
                    : undefined
                }
                onRemoveAnnotation={(id) => setAnnotations((prev) => removeVisualAnnotation(prev, id))}
                onClearAnnotations={() => setAnnotations([])}
                onAutoFixRuntimeError={
                  onEdit
                    ? (detail) =>
                        onEdit(
                          pickLang(
                            lang,
                            `خطای زمان اجرای زیر در پیش‌نمایش زنده رخ داده است. علت اصلی را پیدا و با حداقل تغییر جراحی برطرف کن تا برنامه بدون خطا اجرا شود:\n${detail}`,
                            `حدث خطأ التشغيل التالي في المعاينة المباشرة. حدّد السبب الجذري وأصلحه بأقل تعديل دقيق ليعمل التطبيق دون أخطاء:\n${detail}`,
                            `The following runtime error occurred in live preview. Find the root cause and fix it with minimal surgical changes so the app runs cleanly:\n${detail}`,
                          ),
                          null,
                        )
                    : undefined
                }
                onSelectTarget={
                  onEdit
                    ? (target) => {
                        setSelectedTarget(target);
                        if (target) {
                          setStageExpanded(false);
                          setTimeout(() => {
                            quickEditInputRef.current?.focus();
                            quickEditInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }, 40);
                        }
                      }
                    : undefined
                }
              />
            </div>
          </div>
        </div>
      ) : viewMode === "diff" ? (
        <div className="flex flex-col gap-5">
          {inspectedDiffId && diffDismissedForId !== inspectedDiffId ? (
            <DiffSummaryPanel
              projectId={project.id}
              generationId={inspectedDiffId}
              versionNumber={(() => {
                const idx = generations.findIndex((g) => g.id === inspectedDiffId);
                return idx >= 0 ? generations.length - idx : undefined;
              })()}
              onOpenFile={(filePath) => {
                setSelectedPath(filePath);
                setViewMode("source");
              }}
              onClose={() => setDiffDismissedForId(inspectedDiffId)}
            />
          ) : (
            <div className="rounded-2xl border border-line bg-surface-2 p-5 text-center text-xs text-muted">
              {pickLang(
                lang,
                "یکی از نسخه‌های زیر را برای مشاهدهٔ مقایسهٔ خط‌به‌خط انتخاب کنید.",
                "اختر أحد الإصدارات أدناه لعرض المقارنة سطراً بسطر.",
                "Select any version below to inspect its line-by-line diff.",
              )}
            </div>
          )}

          {/* Full Version History & Instant 1-Click Rollback */}
          {generations.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
                    <Icon name="clock" size={16} />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-fg sm:text-sm">
                      {pickLang(
                        lang,
                        `تاریخچهٔ نسخه‌ها و بازگشت ۱-کلیکی (${formatLocalizedNumber(generations.length, lang)} نسخه)`,
                        `سجل الإصدارات والتراجع بنقرة واحدة (${formatLocalizedNumber(generations.length, lang)} إصدارات)`,
                        `Version history & 1-click rollback (${formatLocalizedNumber(generations.length, lang)} versions)`,
                      )}
                    </div>
                    <div className="text-[11px] text-muted">
                      {pickLang(
                        lang,
                        "هر تغییر بدون ریسک ذخیره می‌شود؛ هر زمان بخواهید رایگان و فوری به نسخهٔ قبلی برگردید",
                        "يُحفظ كل تعديل بأمان؛ يمكنك العودة مجاناً وفوراً لأي إصدار سابق متى شئت",
                        "Every change is safely versioned — roll back to any previous snapshot instantly and free",
                      )}
                    </div>
                  </div>
                </div>
                <span className="badge">
                  <Icon name="refresh" size={12} />
                  {pickLang(lang, "بدون مصرف توکن", "دون استهلاك رموز", "Zero token cost")}
                </span>
              </div>

              {restoredBanner && (
                <div
                  role="status"
                  className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-success-line bg-success-soft px-3.5 py-2 text-xs font-semibold text-success-fg"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="check-circle" size={14} />
                    {restoredBanner}
                  </span>
                  <button
                    type="button"
                    className="btn-ghost btn-sm !min-h-6 !px-1.5 !text-success-fg"
                    onClick={() => setRestoredBanner(null)}
                    aria-label={pickLang(lang, "بستن اعلان", "إغلاق الإشعار", "Dismiss notice")}
                  >
                    <Icon name="x" size={13} />
                  </button>
                </div>
              )}

              <ol className="mt-3.5 space-y-2 border-t border-line pt-3.5">
                {generations.map((item, idx) => {
                  const versionNumber = generations.length - idx;
                  const isRestoringThis = restoringId === item.id;
                  return (
                    <li
                      key={item.id}
                      className={`flex flex-col gap-2.5 rounded-xl border px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                        item.isCurrent
                          ? "border-primary-line bg-primary-soft/40"
                          : "border-line bg-surface-2"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-fg">
                            {pickLang(
                              lang,
                              `نسخهٔ ${formatLocalizedNumber(versionNumber, lang)}`,
                              `الإصدار ${formatLocalizedNumber(versionNumber, lang)}`,
                              `Version ${formatLocalizedNumber(versionNumber, lang)}`,
                            )}
                          </strong>
                          <span className="badge !py-0 !text-[10px]">
                            {generationKindLabel(item.kind, lang)}
                          </span>
                          {item.isCurrent && (
                            <span className="badge badge-success !py-0 !text-[10px]">
                              {pickLang(lang, "نسخهٔ فعال", "الإصدار النشط", "Active version")}
                            </span>
                          )}
                          <span className="text-[11px] text-muted">
                            {formatVersionTime(item.createdAt, lang)}
                          </span>
                        </div>
                        {item.notes && (
                          <p className="line-clamp-2 text-[11px] leading-5 text-fg-2">{item.notes}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted">
                          <span>
                            {pickLang(
                              lang,
                              `${formatLocalizedNumber(item.fileCount, lang)} فایل`,
                              `${formatLocalizedNumber(item.fileCount, lang)} ملفات`,
                              `${formatLocalizedNumber(item.fileCount, lang)} files`,
                            )}
                          </span>
                          <span>·</span>
                          {item.model.startsWith("starter-kit:") ? (
                            <span className="font-semibold text-primary">
                              {pickLang(lang, "تمپلیت واقعی (ریمیکس)", "قالب حقيقي (ريمكس)", "Starter kit (Remix)")}
                            </span>
                          ) : item.model.startsWith("modules:") ? (
                            <span className="font-semibold text-primary">
                              {pickLang(lang, "ماژول‌های کسب‌وکار", "وحدات الأعمال", "Business modules")}
                            </span>
                          ) : (
                            <span className="ltr font-mono">{item.model}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          className={`btn-sm ${
                            inspectedDiffId === item.id && diffDismissedForId !== item.id
                              ? "btn-primary"
                              : "btn-secondary"
                          }`}
                          onClick={() => {
                            setInspectedDiffId(item.id);
                            setDiffDismissedForId(null);
                          }}
                        >
                          <Icon name="git-branch" size={13} />
                          {pickLang(lang, "تغییرات", "التغييرات", "Diff")}
                        </button>

                        {!item.isCurrent && onRestoreGeneration && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm shrink-0"
                            disabled={disabled || restoringId !== null}
                            onClick={() => void handleRestoreVersion(item.id, versionNumber)}
                          >
                            <Icon name="refresh" size={13} />
                            {isRestoringThis
                              ? pickLang(lang, "در حال بازیابی…", "جارٍ الاستعادة…", "Restoring…")
                              : pickLang(lang, "بازگشت به این نسخه", "العودة لهذا الإصدار", "Restore version")}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      ) : viewMode === "tools" ? (
        <div className="flex flex-col gap-5">
          {/* Compiler Verification Checks Strip */}
          {passedChecks.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {passedChecks.map((check) => (
                <div
                  key={check.name}
                  className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs"
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-md bg-success-soft text-success-fg">
                    <Icon name="check" size={12} strokeWidth={3} />
                  </span>
                  <span className="truncate font-semibold text-fg">{friendlyCheckLabel(check.name, lang)}</span>
                </div>
              ))}
            </div>
          )}

          {/* 1-Click Managed Instant Subdomain Publish (*.idea2app.ir) */}
          {onPublishManaged && onUnpublishManaged && (
            <InstantPublishCard
              project={project}
              disabled={disabled}
              onPublish={onPublishManaged}
              onUnpublish={onUnpublishManaged}
              onToggleShowcase={onToggleShowcase}
            />
          )}

          {/* 1-Click Managed Cloud APK Build (No Personal GitHub Needed) */}
          {onStartCloudApk && (
            <CloudApkBuildCard
              project={project}
              disabled={disabled}
              compact
              onStartCloudApk={onStartCloudApk}
            />
          )}

          {/* Auto-Generated Brand & APK Assets Showcase */}
          {spec && <BrandAssetsCard spec={spec} productKind={project.kind} slug={project.slug} />}

          {/* Plug-and-Play Business Modules (1-click install / AI wire-up) */}
          {onApplyModules && spec && (
            <BusinessModulesPicker
              mode="code"
              selected={spec.businessModules ?? []}
              disabled={disabled}
              onApply={onApplyModules}
            />
          )}

          {screenshots.length > 0 && (
            <div>
              <h4 className="mb-2.5 text-sm font-bold text-fg">
                {pickLang(lang, "تصاویر واقعی برنامه از آزمایش خودکار", "لقطات حقيقية للتطبيق من الفحص التلقائي", "Automated visual check screenshots")}
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                {screenshots.map((s) => (
                  <a
                    key={`${s.taskId}-${s.name}`}
                    href={`${projectBase}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group overflow-hidden rounded-xl border border-line bg-surface-2 transition hover:border-primary-line"
                  >
                    <img
                      loading="lazy"
                      alt={
                        s.name === "mobile"
                          ? pickLang(lang, "تصویر واقعی در نمای موبایل", "لقطة حقيقية بعرض الجوال", "Real screenshot in mobile view")
                          : pickLang(lang, "تصویر واقعی در نمای دسکتاپ", "لقطة حقيقية بعرض سطح المكتب", "Real screenshot in desktop view")
                      }
                      src={`${projectBase}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                      className="aspect-video w-full object-cover object-top"
                    />
                    <div className="flex items-center justify-between px-3 py-2 text-xs text-fg-2 group-hover:text-primary">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Icon name={s.name === "mobile" ? "smartphone" : "monitor"} size={14} />
                        {s.name === "mobile"
                          ? pickLang(lang, "نمای موبایل", "عرض الجوال", "Mobile view")
                          : pickLang(lang, "نمای دسکتاپ", "عرض سطح المكتب", "Desktop view")}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                        {pickLang(lang, "بزرگ‌نمایی", "تكبير", "Open full size")}
                        <Icon name="external" size={12} />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {spec && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="panel-muted p-4">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-fg">
                  <Icon name="layers" size={14} className="text-primary" />
                  {pickLang(
                    lang,
                    `صفحات پیاده‌سازی‌شده (${formatLocalizedNumber(spec.screens.length, lang)})`,
                    `الصفحات المُنفَّذة (${formatLocalizedNumber(spec.screens.length, lang)})`,
                    `Implemented screens (${formatLocalizedNumber(spec.screens.length, lang)})`,
                  )}
                </h4>
                <ul className="space-y-1.5 text-xs text-fg-2">
                  {spec.screens.map((screen) => (
                    <li key={screen.name} className="flex items-center gap-2">
                      <Icon name="check" size={13} className="text-success" />
                      <span className="font-semibold">{screen.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="panel-muted p-4">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-fg">
                  <Icon name="sparkles" size={14} className="text-primary" />
                  {pickLang(
                    lang,
                    `امکانات اصلی (${formatLocalizedNumber(spec.features.length, lang)})`,
                    `المزايا الأساسية (${formatLocalizedNumber(spec.features.length, lang)})`,
                    `Core features (${formatLocalizedNumber(spec.features.length, lang)})`,
                  )}
                </h4>
                <ul className="space-y-1.5 text-xs text-fg-2">
                  {spec.features.slice(0, 6).map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Icon name="check" size={13} className="mt-0.5 text-success" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <nav
            aria-label={pickLang(lang, "فایل‌های پروژه", "ملفات المشروع", "Project files")}
            className="panel-muted flex max-h-64 min-w-0 flex-col overflow-hidden lg:max-h-[34rem]"
          >
            <div className="border-b border-line p-2">
              <div className="relative">
                <Icon
                  name="search"
                  size={15}
                  className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  type="search"
                  className="input !py-1.5 !ps-8 text-xs"
                  placeholder={pickLang(lang, "جست‌وجوی فایل", "البحث عن ملف", "Search files")}
                  aria-label={pickLang(lang, "جست‌وجوی فایل", "البحث عن ملف", "Search files")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  dir="ltr"
                />
              </div>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-1.5" dir="ltr">
              {filtered.length === 0 && (
                <p className="p-3 text-center text-xs text-muted">
                  {pickLang(lang, "فایلی پیدا نشد.", "لم يُعثر على أي ملف.", "No matching files.")}
                </p>
              )}
              {groupByFolder(filtered).map(([folder, items]) => (
                <div key={folder || "/"} className="mb-1">
                  {folder && (
                    <div className="flex items-center gap-1.5 px-2 pb-0.5 pt-2 font-mono text-[11px] text-faint">
                      <Icon name="folder" size={13} />
                      <span className="truncate">{folder}/</span>
                    </div>
                  )}
                  {items.map((file) => {
                    const selected = file.path === current.path;
                    const aiOwned = isEditableSourcePath(file.path);
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        aria-current={selected ? "true" : undefined}
                        title={file.path}
                        className={`touch-target flex w-full min-w-0 items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-start font-mono text-xs transition ${
                          folder ? "ps-5" : ""
                        } ${selected ? "bg-primary-soft font-semibold text-primary-soft-fg" : "text-fg-2 hover:bg-surface-3"}`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Icon name="file" size={13} className={selected ? "" : "text-faint"} />
                          <span className="truncate">{fileName(file.path)}</span>
                        </span>
                        {aiOwned && (
                          <span className="shrink-0 rounded bg-primary-soft/80 px-1 py-0.5 text-[9px] font-bold text-primary-soft-fg">
                            AI
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>

          <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-code-line bg-code-bg">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-code-line px-4 py-2.5" dir="ltr">
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate font-mono text-xs text-code-fg" title={current.path}>
                  {current.path}
                </span>
                {editingCode && editorDraft !== current.content && (
                  <span className="rounded bg-warning/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {pickLang(lang, "ویرایش‌شده", "معدّل", "Modified")}
                  </span>
                )}
                {savedCodeNotice && (
                  <span className="rounded bg-success/25 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                    {savedCodeNotice}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] text-code-fg/60">
                <span>
                  {formatLocalizedNumber(lines.length, lang)}{" "}
                  {pickLang(lang, "خط", "سطر", "lines")}
                </span>
                {onSaveManualFile && !editingCode && (
                  <button
                    type="button"
                    disabled={disabled}
                    className="touch-target inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-code-fg transition hover:bg-white/15 disabled:opacity-50"
                    onClick={() => {
                      setEditorDraft(current.content);
                      setSavedCodeNotice(null);
                      setEditingCode(true);
                    }}
                  >
                    <Icon name="pencil" size={12} />
                    {pickLang(lang, "ویرایش مستقیم", "تعديل مباشر", "Edit file")}
                  </button>
                )}
                {onSaveManualFile && editingCode && (
                  <>
                    <button
                      type="button"
                      disabled={savingCode || disabled || editorDraft === current.content}
                      className="touch-target inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 font-bold text-primary-fg transition hover:opacity-90 disabled:opacity-50"
                      onClick={async () => {
                        if (savingCode || disabled || editorDraft === current.content) return;
                        setSavingCode(true);
                        try {
                          const ok = await onSaveManualFile(current.path, editorDraft);
                          if (ok) {
                            setEditingCode(false);
                            setSavedCodeNotice(
                              pickLang(lang, "ذخیره شد · پیش‌نمایش به‌روز شد", "تم الحفظ وتحديث المعاينة", "Saved · preview updated"),
                            );
                          }
                        } finally {
                          setSavingCode(false);
                        }
                      }}
                    >
                      <Icon name="check" size={12} />
                      {savingCode
                        ? pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…")
                        : pickLang(lang, "ذخیره و پیش‌نمایش (رایگان)", "حفظ ومعاينة (مجاني)", "Save & Preview (Free)")}
                    </button>
                    <button
                      type="button"
                      disabled={savingCode}
                      className="touch-target inline-flex items-center gap-1 rounded-md px-2 py-1 text-code-fg/75 transition hover:bg-white/10 hover:text-code-fg"
                      onClick={() => {
                        setEditingCode(false);
                        setEditorDraft(current.content);
                      }}
                    >
                      <Icon name="x" size={12} />
                      {pickLang(lang, "انصراف", "إلغاء", "Cancel")}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="touch-target inline-flex items-center gap-1 rounded-md px-2 py-1 text-code-fg/80 transition hover:bg-white/10 hover:text-code-fg"
                  onClick={() =>
                    navigator.clipboard.writeText(editingCode ? editorDraft : current.content).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    })
                  }
                >
                  <Icon name={copied ? "check" : "copy"} size={13} />
                  {copied ? pickLang(lang, "کپی شد", "تم النسخ", "Copied") : pickLang(lang, "کپی", "نسخ", "Copy")}
                </button>
              </div>
            </div>
            {editingCode ? (
              <div className="flex flex-col" dir="ltr">
                <textarea
                  aria-label={`Edit ${current.path}`}
                  spellCheck={false}
                  value={editorDraft}
                  onChange={(e) => setEditorDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                      e.preventDefault();
                      if (onSaveManualFile && !savingCode && !disabled && editorDraft !== current.content) {
                        setSavingCode(true);
                        void onSaveManualFile(current.path, editorDraft)
                          .then((ok) => {
                            if (ok) {
                              setEditingCode(false);
                              setSavedCodeNotice(
                                pickLang(lang, "ذخیره شد · پیش‌نمایش به‌روز شد", "تم الحفظ وتحديث المعاينة", "Saved · preview updated"),
                              );
                            }
                          })
                          .finally(() => setSavingCode(false));
                      }
                    }
                  }}
                  className="scroll-thin min-h-[26rem] max-h-[34rem] w-full resize-y bg-code-bg p-4 font-mono text-xs leading-6 text-code-fg focus:outline-none"
                />
                <div className="flex items-center justify-between border-t border-code-line bg-white/5 px-4 py-1.5 text-[10px] text-code-fg/60">
                  <span>Ctrl/Cmd + S</span>
                  <span>
                    {pickLang(
                      lang,
                      "ذخیره به‌عنوان نسخهٔ جدید در تاریخچه (بدون مصرف توکن)",
                      "يُحفظ كإصدار جديد في السجل (بدون استهلاك رموز)",
                      "Saves as a new version checkpoint (zero AI token cost)",
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="scroll-thin max-h-[34rem] min-h-[18rem] overflow-auto" dir="ltr">
                <pre className="min-w-max py-3 text-left font-mono text-xs leading-6 text-code-fg">
                  <code>
                    {lines.map((line, index) => (
                      <span key={index} className="flex">
                        <span className="sticky left-0 w-12 shrink-0 select-none bg-code-bg pe-3 text-right text-code-fg/30">
                          {index + 1}
                        </span>
                        <span className="pe-6 whitespace-pre">{line || " "}</span>
                      </span>
                    ))}
                  </code>
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
