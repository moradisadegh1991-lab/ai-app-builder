"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AGENT_LABELS } from "@/lib/agents/contracts";
import { assessProjectComplexity, type BuildQualityProfileId } from "@/lib/ai/build-advisor";
import type { BusinessModuleId } from "@/lib/business-modules/catalog";
import type { PreviewEditTarget } from "@/lib/edit-target";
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
import { estimateTokens } from "./token-estimate";

type GeneratedFile = { path: string; content: string };
type ViewMode = "product" | "source";

const INLINE_EDIT_CHIPS = [
  "ظاهر صفحات مدرن‌تر و خلوت‌تر شود",
  "داده‌های نمونه واقعی فارسی بیشتر اضافه کن",
  "جست‌وجو و فیلتر سریع به صفحه اصلی اضافه کن",
  "دکمه‌ها و فرم‌ها خواناتر و لمسی‌تر شوند",
];

const TARGETED_EDIT_CHIPS = [
  "متن این بخش را حرفه‌ای‌تر و جذاب‌تر کن",
  "رنگ و ظاهر این بخش را برجسته‌تر کن",
  "این بخش را ساده‌تر و خلوت‌تر کن",
  "یک دکمه یا اقدام کاربردی به این بخش اضافه کن",
];

const TEMPLATE_LABELS: Record<string, string> = {
  web: "وب‌سایت واکنش‌گرا (React + Tailwind)",
  capacitor: "اپ اندروید (Capacitor + React)",
  expo: "اپ بومی اندروید (Expo / React Native)",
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

function friendlyCheckLabel(name: string): string {
  const map: Record<string, string> = {
    typecheck: "ساختار TypeScript و JSX",
    "entry-exports": "فایل‌های ورودی اصلی",
    "relative-imports": "ایمپورت‌های داخلی فایل‌ها",
    "source-contract": "پکیج‌ها و استاندارد قالب",
    "security-scan": "بررسی امنیتی کد",
    "api-alignment": "هماهنگی API فرانت‌اند و سرور",
    render: "آماده‌سازی فایل‌ها",
  };
  return map[name] ?? name;
}

/**
 * Redesigned Code Generation Studio:
 * 1. Pre-generation: Shows a crisp Stage-1 Approved Spec Bridge + streamlined 3-step engine preview + 1-click Build CTA.
 * 2. During generation: Live progress view directly inside the Code Studio with active stage & checkpoint reassurance.
 * 3. Post-generation: Real TypeScript compiler verification badges, Interactive Product Preview, inline quick-edit bar, and full source explorer.
 */
const GENERATION_KIND_LABELS: Record<string, string> = {
  code: "ساخت اولیه",
  edit: "ویرایش هوشمند",
  fix: "اصلاح خطا",
};

function formatVersionTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("fa-IR", {
      timeZone: "Asia/Tehran",
      dateStyle: "short",
      timeStyle: "short",
    });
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
  onEditRequirements?: () => void;
  onContinue?: () => void;
  providerLabel?: string;
}) {
  const files = useMemo(() => project.generation?.files ?? [], [project.generation?.files]);
  const generations = useMemo(() => project.generations ?? [], [project.generations]);
  const [viewMode, setViewMode] = useState<ViewMode>("product");
  const [selectedPath, setSelectedPath] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [quickEdit, setQuickEdit] = useState("");
  const [selectedTarget, setSelectedTarget] = useState<PreviewEditTarget | null>(null);
  const [inspectedDiffId, setInspectedDiffId] = useState<string | null>(null);
  const [diffDismissedForId, setDiffDismissedForId] = useState<string | null>(null);
  const [showTokenDetails, setShowTokenDetails] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoredBanner, setRestoredBanner] = useState<string | null>(null);
  const quickEditInputRef = useRef<HTMLInputElement | null>(null);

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
          title: "۱. قرارداد یکپارچه API و دیتابیس",
          detail: "مسیرهای دقیق سرور و جدول‌های PostgreSQL از روی نقشهٔ تأییدشده قفل می‌شوند",
        },
        {
          icon: "code",
          title: "۲. ساخت هم‌زمان فرانت‌اند و سرور",
          detail: "رابط کاربری فارسی و سرور Hono به‌صورت موازی و هماهنگ نوشته می‌شوند",
        },
        {
          icon: "shield",
          title: "۳. اعتبارسنجی کامپایلر و اصلاح خودکار",
          detail: "بررسی TypeScript، ایمپورت‌ها، پکیج‌ها و هماهنگی API پیش از تحویل",
        },
      ]
    : [
        {
          icon: "layers",
          title: "۱. تبدیل مستقیم نقشه به ساختار فنی",
          detail: "تمام صفحات، امکانات و رنگ برند مرحلهٔ قبل بدون خطا و اتلاف زمان آماده می‌شوند",
        },
        {
          icon: "sparkles",
          title: "۲. کدنویسی کامل رابط کاربری",
          detail: "صفحات تعاملی، داده‌های نمونه فارسی و طراحی واکنش‌گرا در یک گام دقیق ساخته می‌شوند",
        },
        {
          icon: "shield",
          title: "۳. اعتبارسنجی کامپایلر و رفع خودکار خطا",
          detail: "بررسی خودکار TypeScript، ایمپورت‌ها و کتابخانه‌ها تا کد بدون خطا تحویل شود",
        },
      ];

  // ---------------------------------------------------------------- Live Building View (when generating first version)
  if (files.length === 0 && isBuildingCode && wf) {
    const runningTask = wf.tasks.find((t) => t.status === "running");
    const completedCount = wf.tasks.filter((t) => t.status === "succeeded").length;
    const activeRoleName = runningTask
      ? (AGENT_LABELS[runningTask.role as keyof typeof AGENT_LABELS] ?? runningTask.role)
      : "آماده‌سازی موتور ساخت کد";

    return (
      <Section
        icon="sparkles"
        title={`در حال ساخت ${isWebsite ? "وب‌سایت" : "اپلیکیشن"} شما…`}
        description="کد پروژه دقیقاً بر اساس نقشهٔ تأییدشده مرحلهٔ قبل در حال تولید و بررسی فنی است."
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
                    {wf.status === "queued" ? "در نوبت شروع فوری" : `مرحلهٔ فعال: ${activeRoleName}`}
                  </div>
                  <h3 className="mt-0.5 text-base font-extrabold text-fg">
                    {spec?.appName ?? project.name} در حال ساخت است
                  </h3>
                </div>
              </div>
              <span className="badge badge-info">
                {completedCount > 0
                  ? `${completedCount.toLocaleString("fa-IR")} مرحله ذخیره‌شده`
                  : "پردازش در پس‌زمینه"}
              </span>
            </div>

            <p className="mt-3 text-xs leading-6 text-fg-2">
              موتور هوشمند پس از نوشتن کد، به‌صورت خودکار ساختار TypeScript، ایمپورت‌ها و کتابخانه‌ها را بررسی و در صورت نیاز اصلاح می‌کند تا خروجی بدون خطا تحویل شما شود. می‌توانید با خیال راحت صفحه را ببندید و بعداً برگردید.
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
        title="ساخت هوشمند کد پروژه"
        description="بر اساس نقشهٔ تأییدشدهٔ مرحله قبل، کد کامل و بررسی‌شدهٔ محصول شما به‌صورت خودکار ساخته می‌شود."
        actions={
          onEditRequirements ? (
            <button type="button" className="btn-secondary btn-sm" onClick={onEditRequirements}>
              <Icon name="pencil" size={14} />
              بازبینی نقشه مرحله قبل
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
                      نقشهٔ مرحله قبل تأیید و آمادهٔ ساخت است
                    </div>
                    <h3 className="mt-0.5 text-base font-extrabold text-fg">{spec.appName}</h3>
                    <p className="mt-1 text-xs leading-6 text-fg-2">{spec.summary}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="badge">{TEMPLATE_LABELS[project.template] ?? project.template}</span>
                  <span className={`badge ${needsBackend ? "badge-info" : "badge-success"}`}>
                    <Icon name={needsBackend ? "cloud" : "zap"} size={12} />
                    {needsBackend ? "با سرور و دیتابیس ابری" : "سریع و مستقل (بدون نیاز به سرور)"}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid gap-3 border-t border-line pt-3.5 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-[11px] font-bold text-muted">
                    صفحاتی که ساخته می‌شوند ({spec.screens.length.toLocaleString("fa-IR")}):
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
                    امکانات کلیدی ({spec.features.length.toLocaleString("fa-IR")}):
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
                        و {(spec.features.length - 4).toLocaleString("fa-IR")} قابلیت دیگر…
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
              ساخت خودکار کد {isWebsite ? "وب‌سایت" : "اپلیکیشن"}
            </button>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1">
                <Icon name="zap" size={13} className="text-primary" />
                زمان تقریبی: {needsBackend ? "۱ تا ۲ دقیقه" : "۳۰ تا ۶۰ ثانیه"}
              </span>
              <span className="inline-flex items-center gap-1">
                <Icon name="shield" size={13} className="text-success" />
                بررسی خودکار TypeScript و ایمپورت‌ها
              </span>
              <span className="inline-flex items-center gap-1">
                <Icon name="check-circle" size={13} className="text-primary" />
                ذخیره خودکار پیشرفت (Checkpoint)
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowTokenDetails((v) => !v)}
              className="mt-1 text-[11px] font-medium text-muted underline-offset-4 hover:text-fg hover:underline"
            >
              {showTokenDetails ? "بستن جزئیات برآورد توکن" : "مشاهده برآورد تقریبی توکن (اختیاری)"}
            </button>

            {showTokenDetails && (
              <div className="mt-1 w-full max-w-lg rounded-xl border border-line bg-surface p-3 text-start text-xs text-muted">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    برآورد تقریبی مجموع توکن:{" "}
                    <strong className="text-fg">
                      {(tokenRange.input[0] + tokenRange.output[0]).toLocaleString("fa-IR")} تا{" "}
                      {(tokenRange.input[1] + tokenRange.output[1]).toLocaleString("fa-IR")} توکن
                    </strong>
                  </span>
                  {providerLabel && <span className="badge">{providerLabel}</span>}
                </div>
                <p className="mt-1 text-[11px] leading-5">
                  موتور جدید با حذف مراحل تکراری، مصرف توکن را نسبت به تیم کلاسیک به‌طور چشمگیری کاهش داده است.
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

  function downloadProjectBundle() {
    const payload = {
      project: {
        id: project.id,
        name: project.name,
        slug: project.slug,
        kind: project.kind,
        template: project.template,
      },
      generatedAt: generation?.createdAt ?? new Date().toISOString(),
      model: generation?.model ?? null,
      files,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }),
    );
    try {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${project.slug || "idea2app"}-source.json`;
      anchor.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <Section
      icon="code"
      title={viewMode === "product" ? "محصول ساخته‌شده و تأییدشده" : "مرورگر فایل‌های کد پروژه"}
      description={
        <>
          {files.length.toLocaleString("fa-IR")} فایل آماده ({aiFileCount.toLocaleString("fa-IR")} فایل کد اختصاصی)
          {generation?.model && (
            <>
              {" · "}
              {generation.model.startsWith("starter-kit:") ? (
                <span className="font-semibold text-primary">تمپلیت آماده (ریمیکس)</span>
              ) : generation.model.startsWith("modules:") ? (
                <span className="font-semibold text-primary">ماژول‌های کسب‌وکار</span>
              ) : (
                <span className="ltr">{generation.model}</span>
              )}
            </>
          )}
        </>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group" aria-label="حالت نمایش بخش کد">
            <button
              type="button"
              aria-pressed={viewMode === "product"}
              onClick={() => setViewMode("product")}
            >
              <Icon name="eye" size={14} />
              نمای ساده محصول
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "source"}
              onClick={() => setViewMode("source")}
            >
              <Icon name="code" size={14} />
              مشاهده کدها ({files.length.toLocaleString("fa-IR")})
            </button>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={downloadProjectBundle}>
            <Icon name="download" size={14} />
            دانلود سورس
          </button>
          <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={() => onGenerate(selectedProfile)}>
            <Icon name="refresh" size={14} />
            ساخت مجدد از اول
          </button>
        </div>
      }
    >
      {viewMode === "product" ? (
        <div className="flex flex-col gap-5">
          {/* Verified Quality Success Banner */}
          <div className="flex flex-col gap-4 rounded-2xl border border-success-line bg-success-soft/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-success-fg">
                  <Icon name="check-circle" size={15} />
                  ساخت کد و اعتبارسنجی فنی با موفقیت انجام شد
                </span>
                {totalChecks > 0 && (
                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-success-fg ring-1 ring-success-line">
                    {passedChecks.length.toLocaleString("fa-IR")} از {totalChecks.toLocaleString("fa-IR")} آزمون کامپایلر موفق
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 text-base font-extrabold text-fg">
                {spec?.appName ?? project.name} آمادهٔ مرحلهٔ دریافت خروجی و انتشار است
              </h3>
              <p className="mt-1 text-xs leading-6 text-fg-2">
                تمام فایل‌ها از نظر ساختار TypeScript، ایمپورت‌ها و کتابخانه‌های مجاز بررسی شده‌اند. می‌توانید همین‌جا درخواست تغییر بدهید یا مستقیم به مرحلهٔ بعد بروید.
              </p>
            </div>
            {onContinue && (
              <button type="button" className="btn-primary shrink-0" onClick={onContinue}>
                {isWebsite ? "مرحلهٔ بعد: ساخت و انتشار سایت" : "مرحلهٔ بعد: ساخت فایل نصب APK"}
                <Icon name="arrow-left" size={16} />
              </button>
            )}
          </div>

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
                  <span className="truncate font-semibold text-fg">{friendlyCheckLabel(check.name)}</span>
                </div>
              ))}
            </div>
          )}

          {autoFixes.length > 0 && (
            <div className="rounded-xl border border-primary-line/60 bg-primary-soft/35 px-3.5 py-2.5 text-xs text-fg-2">
              <strong className="text-fg">بهینه‌سازی خودکار موتور ساخت:</strong>{" "}
              {autoFixes.length.toLocaleString("fa-IR")} اصلاح پیشگیرانه (مانند تنظیم کتابخانه‌ها و مسیرهای ایمپورت) به‌صورت خودکار انجام شد تا در مرحلهٔ Build خطایی رخ ندهد.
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

          {/* Interactive Prototype Preview with Click-to-Edit */}
          <InteractiveProductPreview
            project={project}
            onContinue={onContinue}
            selectedTarget={selectedTarget}
            editDisabled={disabled || !onEdit}
            onSelectTarget={
              onEdit
                ? (target) => {
                    setSelectedTarget(target);
                    if (target) {
                      setTimeout(() => {
                        quickEditInputRef.current?.focus();
                        quickEditInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }, 40);
                    }
                  }
                : undefined
            }
          />

          {/* Inline Plain-Language Quick Edit Bar (supports surgical Click-to-Edit target) */}
          {onEdit && (
            <form
              className={`rounded-2xl border p-4 transition sm:p-5 ${
                selectedTarget
                  ? "border-primary bg-primary-soft/30 ring-1 ring-primary-line/60"
                  : "border-line bg-surface-2"
              }`}
              onSubmit={async (event) => {
                event.preventDefault();
                if (quickEdit.trim().length < 5 || disabled) return;
                const ok = await onEdit(quickEdit.trim(), selectedTarget);
                if (ok) {
                  setQuickEdit("");
                  setSelectedTarget(null);
                }
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="code-studio-quick-edit" className="flex items-center gap-2 text-sm font-extrabold text-fg">
                  <Icon name={selectedTarget ? "pencil" : "sparkles"} size={16} className="text-primary" />
                  {selectedTarget
                    ? "ویرایش نقطه‌ای بخش انتخاب‌شده از پیش‌نمایش"
                    : "می‌خواهید تغییری در برنامه ایجاد کنید؟ (بدون نیاز به کدنویسی)"}
                </label>
                <span className="text-[11px] text-muted">
                  {selectedTarget
                    ? "تغییر دقیقاً روی همین بخش اعمال می‌شود"
                    : "فقط فایل‌های مرتبط ویرایش و دوباره اعتبارسنجی می‌شوند"}
                </span>
              </div>

              {selectedTarget && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-line bg-surface px-3 py-2 text-xs">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="badge badge-brand !py-0 !text-[10px]">هدف انتخاب‌شده</span>
                    <strong className="truncate text-fg">{selectedTarget.label}</strong>
                    {selectedTarget.sectionHint && (
                      <span className="truncate text-[11px] text-muted">در {selectedTarget.sectionHint}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTarget(null)}
                    className="btn-ghost btn-sm !min-h-6 !px-2 text-[11px]"
                  >
                    <Icon name="x" size={12} />
                    لغو انتخاب
                  </button>
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {(selectedTarget ? TARGETED_EDIT_CHIPS : INLINE_EDIT_CHIPS).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setQuickEdit((cur) => (cur.includes(chip) ? cur : cur.trim() ? `${cur.trim()}؛ ${chip}` : chip))
                    }
                    className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] text-fg-2 transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  ref={quickEditInputRef}
                  id="code-studio-quick-edit"
                  type="text"
                  className="input flex-1 text-sm"
                  placeholder={
                    selectedTarget
                      ? `چه تغییری روی ${selectedTarget.label} اعمال شود؟ مثلاً: رنگش را سبز کن یا متنش را کوتاه‌تر کن…`
                      : "مثلاً: رنگ دکمه‌ها را آبی کن، یا بخش تخفیف به سبد خرید اضافه کن…"
                  }
                  maxLength={3000}
                  disabled={disabled}
                  value={quickEdit}
                  onChange={(e) => setQuickEdit(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-primary shrink-0"
                  disabled={disabled || quickEdit.trim().length < 5}
                >
                  <Icon name="sparkles" size={15} />
                  {selectedTarget ? "اعمال ویرایش نقطه‌ای" : "اعمال تغییر هوشمند"}
                </button>
              </div>
            </form>
          )}

          {/* Transparent File & Line Diff Summary for the latest or selected version */}
          {inspectedDiffId && diffDismissedForId !== inspectedDiffId && (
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

          {/* Version History & Instant 1-Click Rollback */}
          {generations.length > 0 && (
            <details
              className="rounded-2xl border border-line bg-surface p-4 shadow-xs"
              open={generations.length > 1 && generations.length <= 4}
            >
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
                    <Icon name="clock" size={16} />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-fg sm:text-sm">
                      تاریخچهٔ نسخه‌ها و بازگشت ۱-کلیکی ({generations.length.toLocaleString("fa-IR")} نسخه)
                    </div>
                    <div className="text-[11px] text-muted">
                      هر تغییر بدون ریسک ذخیره می‌شود؛ هر زمان بخواهید رایگان و فوری به نسخهٔ قبلی برگردید
                    </div>
                  </div>
                </div>
                <span className="badge">
                  <Icon name="refresh" size={12} />
                  بدون مصرف توکن
                </span>
              </summary>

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
                    aria-label="بستن اعلان"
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
                            نسخهٔ {versionNumber.toLocaleString("fa-IR")}
                          </strong>
                          <span className="badge !py-0 !text-[10px]">
                            {GENERATION_KIND_LABELS[item.kind] ?? item.kind}
                          </span>
                          {item.isCurrent && (
                            <span className="badge badge-success !py-0 !text-[10px]">
                              نسخهٔ فعال
                            </span>
                          )}
                          <span className="text-[11px] text-muted">
                            {formatVersionTime(item.createdAt)}
                          </span>
                        </div>
                        {item.notes && (
                          <p className="line-clamp-2 text-[11px] leading-5 text-fg-2">{item.notes}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted">
                          <span>{item.fileCount.toLocaleString("fa-IR")} فایل</span>
                          <span>·</span>
                          {item.model.startsWith("starter-kit:") ? (
                            <span className="font-semibold text-primary">تمپلیت واقعی (ریمیکس)</span>
                          ) : item.model.startsWith("modules:") ? (
                            <span className="font-semibold text-primary">ماژول‌های کسب‌وکار</span>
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
                          تغییرات
                        </button>

                        {!item.isCurrent && onRestoreGeneration && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm shrink-0"
                            disabled={disabled || restoringId !== null}
                            onClick={async () => {
                              setRestoringId(item.id);
                              setRestoredBanner(null);
                              try {
                                const ok = await onRestoreGeneration(item.id);
                                if (ok) {
                                  setRestoredBanner(
                                    `نسخهٔ ${versionNumber.toLocaleString("fa-IR")} با موفقیت بازیابی و فعال شد.`,
                                  );
                                }
                              } finally {
                                setRestoringId(null);
                              }
                            }}
                          >
                            <Icon name="refresh" size={13} />
                            {isRestoringThis ? "در حال بازیابی…" : "بازگشت به این نسخه"}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </details>
          )}

          {screenshots.length > 0 && (
            <div>
              <h4 className="mb-2.5 text-sm font-bold text-fg">تصاویر واقعی برنامه از آزمایش خودکار</h4>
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
                      alt={s.name === "mobile" ? "تصویر واقعی در نمای موبایل" : "تصویر واقعی در نمای دسکتاپ"}
                      src={`${projectBase}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                      className="aspect-video w-full object-cover object-top"
                    />
                    <div className="flex items-center justify-between px-3 py-2 text-xs text-fg-2 group-hover:text-primary">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Icon name={s.name === "mobile" ? "smartphone" : "monitor"} size={14} />
                        {s.name === "mobile" ? "نمای موبایل" : "نمای دسکتاپ"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                        بزرگ‌نمایی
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
                  صفحات پیاده‌سازی‌شده ({spec.screens.length.toLocaleString("fa-IR")})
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
                  امکانات اصلی ({spec.features.length.toLocaleString("fa-IR")})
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
            aria-label="فایل‌های پروژه"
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
                  placeholder="جست‌وجوی فایل"
                  aria-label="جست‌وجوی فایل"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  dir="ltr"
                />
              </div>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-1.5" dir="ltr">
              {filtered.length === 0 && <p className="p-3 text-center text-xs text-muted">فایلی پیدا نشد.</p>}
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
            <div className="flex items-center justify-between gap-3 border-b border-code-line px-4 py-2.5" dir="ltr">
              <span className="min-w-0 truncate font-mono text-xs text-code-fg" title={current.path}>
                {current.path}
              </span>
              <div className="flex shrink-0 items-center gap-3 text-[11px] text-code-fg/60">
                <span>{lines.length.toLocaleString("en-US")} lines</span>
                <button
                  type="button"
                  className="touch-target inline-flex items-center gap-1 rounded-md px-2 py-1 text-code-fg/80 transition hover:bg-white/10 hover:text-code-fg"
                  onClick={() =>
                    navigator.clipboard.writeText(current.content).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    })
                  }
                >
                  <Icon name={copied ? "check" : "copy"} size={13} />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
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
          </div>
        </div>
      )}
    </Section>
  );
}
