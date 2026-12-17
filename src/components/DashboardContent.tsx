"use client";

import Link from "next/link";
import { UNLIMITED_TOKENS } from "@/lib/billing/plans";
import type { UsageSummary } from "@/lib/billing/subscription";
import {
  formatLocalizedNumber,
  formatLocalizedTokens,
  localizedPlanMeta,
  pickLang,
} from "@/lib/i18n";
import { useLanguage } from "./LanguageProvider";
import { NewProjectForm } from "./NewProjectForm";
import { ProjectList, type ProjectItem } from "./ProjectList";
import { Icon } from "./ui/Icon";
import { StudioAuraCanvas } from "./ui/StudioEffects";

export function DashboardContent({
  projects,
  displayName,
  usage = null,
  isAdmin = false,
}: {
  projects: ProjectItem[];
  displayName: string;
  usage?: UsageSummary | null;
  isAdmin?: boolean;
}) {
  const { lang } = useLanguage();
  const apps = projects.filter((project) => project.kind === "app").length;
  const websites = projects.length - apps;
  const onGitHub = projects.filter((project) => project.status === "pushed").length;

  const unlimited = usage ? usage.window.limit >= UNLIMITED_TOKENS : false;
  const planName = usage
    ? unlimited
      ? pickLang(lang, "توسعه‌دهنده", "مطوّر", "Developer")
      : localizedPlanMeta(usage.plan.id, lang, usage.plan.name).name
    : "";
  const windowPct =
    usage && !unlimited && usage.window.limit > 0
      ? Math.min(100, Math.round((usage.window.used / usage.window.limit) * 100))
      : 0;
  const weekPct =
    usage && !unlimited && usage.week.limit > 0
      ? Math.min(100, Math.round((usage.week.used / usage.week.limit) * 100))
      : 0;
  const nearLimit =
    Boolean(usage) &&
    (windowPct >= 70 ||
      weekPct >= 70 ||
      (usage!.plan.maxProjects !== null && projects.length >= usage!.plan.maxProjects));

  const newProject = (
    <section id="new-project" className="scroll-mt-24">
      <div className="card beam-surface !p-5 sm:!p-7">
        <NewProjectForm />
      </div>
    </section>
  );

  return (
    <main id="main-content" className="page-container flex flex-col gap-7 py-7">
      {/* Unified Studio Command Hero — replaces bulky stacked KPI + plan + welcome banners */}
      <section
        className="studio-aura-hero animate-fade-up p-6 sm:p-8"
        aria-label={pickLang(lang, "مرکز فرماندهی استودیو", "مركز قيادة الاستوديو", "Studio Command Center")}
      >
        <StudioAuraCanvas />

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                  <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
                  {pickLang(
                    lang,
                    "استودیوی هوشمند · ساخت سریع، کم‌هزینه و خودکار",
                    "الاستوديو الذكي · بناء سريع، اقتصادي وتلقائي",
                    "Smart Studio · Fast, affordable & automated builds",
                  )}
                </span>
                {usage && (
                  <Link
                    href="/pricing"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-semibold text-emerald-100/90 transition hover:border-emerald-300/50 hover:bg-white/12"
                  >
                    <Icon name="sparkles" size={12} className="text-amber-300" />
                    <span>{pickLang(lang, `طرح ${planName}`, `باقة ${planName}`, `${planName} Plan`)}</span>
                    {!unlimited && (
                      <span className="text-emerald-200/75">
                        {pickLang(
                          lang,
                          `· ${formatLocalizedNumber(windowPct, lang)}٪ سهمیه`,
                          `· ${formatLocalizedNumber(windowPct, lang)}٪ من الحصة`,
                          `· ${formatLocalizedNumber(windowPct, lang)}% quota`,
                        )}
                      </span>
                    )}
                  </Link>
                )}
              </div>

              <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                {pickLang(
                  lang,
                  `خوش آمدید ${displayName}، امروز چه محصولی طراحی می‌کنید؟`,
                  `مرحباً ${displayName}، ماذا ستبني اليوم؟`,
                  `Welcome ${displayName}, what are you building today?`,
                )}
              </h1>
              <p className="max-w-2xl text-sm leading-7 text-emerald-100/80">
                {pickLang(
                  lang,
                  "ایدهٔ خود را به فارسی شرح دهید یا یک الگوی آماده برگزینید؛ موتور هوشمند بدون نیاز به دانش فنی، محصولی استاندارد و آمادهٔ انتشار تولید می‌کند.",
                  "صف فكرتك ببساطة أو اختر قالباً جاهزاً؛ سيقوم المحرك الذكي ببناء كود احترافي وجاهز للنشر دون الحاجة لخبرة برمجية.",
                  "Describe your idea or pick a ready-made blueprint — our AI engine builds clean, production-ready software with zero technical setup.",
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
              <a href="#new-project" className="btn-primary btn-magic">
                <Icon name="plus" size={16} />
                {pickLang(lang, "ساخت پروژهٔ جدید", "إنشاء مشروع جديد", "New Project")}
              </a>
              <Link
                href="/showcase"
                className="ai-glass-pill inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition hover:border-emerald-300/60"
              >
                <Icon name="sparkles" size={14} className="text-emerald-300" />
                {pickLang(lang, "گالری نمونه‌کارها", "معرض النماذج", "Showcase Gallery")}
              </Link>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="ai-glass-pill inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition hover:border-amber-300/60"
                >
                  <Icon name="shield" size={14} className="text-amber-300" />
                  {pickLang(lang, "مدیریت پلتفرم", "إدارة المنصة", "Platform Admin")}
                </Link>
              )}
            </div>
          </div>

          {/* Inline frosted KPI strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="kpi-glass-chip">
                <Icon name="layers" size={14} className="text-emerald-300" />
                <strong className="font-black text-white">{formatLocalizedNumber(projects.length, lang)}</strong>
                <span className="text-emerald-100/75">
                  {pickLang(lang, "پروژه", "مشروع", projects.length === 1 ? "Project" : "Projects")}
                </span>
              </span>
              <span className="kpi-glass-chip">
                <Icon name="smartphone" size={14} className="text-teal-300" />
                <strong className="font-black text-white">{formatLocalizedNumber(apps, lang)}</strong>
                <span className="text-emerald-100/75">
                  {pickLang(lang, "اپ اندروید", "تطبيق أندرويد", apps === 1 ? "Android App" : "Android Apps")}
                </span>
              </span>
              <span className="kpi-glass-chip">
                <Icon name="globe" size={14} className="text-sky-300" />
                <strong className="font-black text-white">{formatLocalizedNumber(websites, lang)}</strong>
                <span className="text-emerald-100/75">
                  {pickLang(lang, "وب‌سایت", "موقع ويب", websites === 1 ? "Website" : "Websites")}
                </span>
              </span>
              <span className="kpi-glass-chip">
                <Icon name="git-branch" size={14} className="text-amber-300" />
                <strong className="font-black text-white">{formatLocalizedNumber(onGitHub, lang)}</strong>
                <span className="text-emerald-100/75">{pickLang(lang, "روی GitHub", "على GitHub", "On GitHub")}</span>
              </span>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link href="/admin/finance?tab=revenue" className="text-emerald-200/80 transition hover:text-white">
                  {pickLang(lang, "مالی و درآمد", "المالية والإيرادات", "Finance & Revenue")}
                </Link>
                <span className="text-white/20">·</span>
                <Link href="/admin/workflows" className="text-emerald-200/80 transition hover:text-white">
                  {pickLang(lang, "صف اجراها", "طابور التشغيل", "Workflow Queue")}
                </Link>
                <span className="text-white/20">·</span>
                <Link href="/developer" className="text-emerald-200/80 transition hover:text-white">
                  {pickLang(lang, "پنل توسعه‌دهنده", "لوحة المطوّر", "Developer Panel")}
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Focused quota notice only when nearing limits (keeps dashboard uncluttered) */}
      {usage && nearLimit && (
        <section
          aria-label={pickLang(lang, "هشدار سهمیه", "تنبيه الحصة", "Quota warning")}
          className="flex flex-col gap-3 rounded-2xl border border-warning-line bg-warning-soft/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2 font-bold text-warning-fg">
              <Icon name="alert-circle" size={15} />
              <span>
                {pickLang(
                  lang,
                  "به سقف سهمیهٔ فعلی نزدیک شده‌اید",
                  "اقتربت من الحد الأقصى لحصتك الحالية",
                  "You're approaching your current quota limit",
                )}
              </span>
            </div>
            <p className="text-fg-2">
              {pickLang(
                lang,
                `مصرف ۵ ساعته: ${formatLocalizedTokens(usage.window.used, lang)} از ${formatLocalizedTokens(usage.window.limit, lang)} (${formatLocalizedNumber(windowPct, lang)}٪) · ۷ روزه: ${formatLocalizedNumber(weekPct, lang)}٪`,
                `الاستهلاك خلال 5 ساعات: ${formatLocalizedTokens(usage.window.used, lang)} من ${formatLocalizedTokens(usage.window.limit, lang)} (${formatLocalizedNumber(windowPct, lang)}٪) · الأسبوعي: ${formatLocalizedNumber(weekPct, lang)}٪`,
                `5-hour usage: ${formatLocalizedTokens(usage.window.used, lang)} of ${formatLocalizedTokens(usage.window.limit, lang)} (${formatLocalizedNumber(windowPct, lang)}%) · 7-day: ${formatLocalizedNumber(weekPct, lang)}%`,
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/pricing" className="btn-primary btn-sm">
              {pickLang(lang, "ارتقا طرح", "ترقية الباقة", "Upgrade Plan")}
            </Link>
            <Link href="/settings" className="btn-secondary btn-sm">
              {pickLang(lang, "کلید شخصی", "مفتاح خاص", "Personal API Key")}
            </Link>
          </div>
        </section>
      )}

      {projects.length === 0 && newProject}

      <section aria-labelledby="projects-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="projects-title" className="section-title">
              {pickLang(lang, "فضای پروژه‌های من", "مساحة مشاريعي", "My Projects")}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {pickLang(
                lang,
                "برای ادامهٔ ساخت، ویرایش هوشمند یا انتشار روی هر پروژه کلیک کنید",
                "انقر على أي مشروع لمتابعة البناء أو التعديل الذكي أو النشر",
                "Click any project to continue building, edit with AI, or publish",
              )}
            </p>
          </div>
          <span className="badge badge-brand">
            {pickLang(
              lang,
              `${formatLocalizedNumber(projects.length, lang)} پروژه`,
              `${formatLocalizedNumber(projects.length, lang)} مشروع`,
              `${formatLocalizedNumber(projects.length, lang)} ${projects.length === 1 ? "project" : "projects"}`,
            )}
          </span>
        </div>
        <ProjectList projects={projects} />
      </section>

      {projects.length > 0 && newProject}
    </main>
  );
}
