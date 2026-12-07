import Link from "next/link";
import { UNLIMITED_TOKENS } from "@/lib/billing/plans";
import type { UsageSummary } from "@/lib/billing/subscription";
import { NewProjectForm } from "./NewProjectForm";
import { ProjectList, type ProjectItem } from "./ProjectList";
import { Icon } from "./ui/Icon";
import { StudioAuraCanvas } from "./ui/StudioEffects";

function formatTokensCompact(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} میلیون`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000).toLocaleString("fa-IR")} هزار`;
  }
  return value.toLocaleString("fa-IR");
}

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
  const apps = projects.filter((project) => project.kind === "app").length;
  const websites = projects.length - apps;
  const onGitHub = projects.filter((project) => project.status === "pushed").length;

  const unlimited = usage ? usage.window.limit >= UNLIMITED_TOKENS : false;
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
      <section className="studio-aura-hero p-6 sm:p-8" aria-label="مرکز فرماندهی استودیو">
        <StudioAuraCanvas />

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                  <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
                  استودیوی هوشمند · ساخت سریع، کم‌هزینه و خودکار
                </span>
                {usage && (
                  <Link
                    href="/pricing"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-semibold text-emerald-100/90 transition hover:border-emerald-300/50 hover:bg-white/12"
                  >
                    <Icon name="sparkles" size={12} className="text-amber-300" />
                    <span>طرح {usage.plan.name}</span>
                    {!unlimited && (
                      <span className="text-emerald-200/75">· {windowPct.toLocaleString("fa-IR")}٪ سهمیه</span>
                    )}
                  </Link>
                )}
              </div>

              <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                سلام {displayName}، امروز چه محصولی می‌سازی؟
              </h1>
              <p className="max-w-2xl text-sm leading-7 text-emerald-100/80">
                فقط ایده‌ات را به فارسی بنویس یا یک الگوی آماده انتخاب کن؛ موتور هوشمند بدون نیاز به دانش فنی، کد استاندارد و قابل انتشار می‌سازد.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
              <a href="#new-project" className="btn-primary btn-magic">
                <Icon name="plus" size={16} />
                ساخت پروژهٔ جدید
              </a>
              <Link
                href="/showcase"
                className="ai-glass-pill inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition hover:border-emerald-300/60"
              >
                <Icon name="sparkles" size={14} className="text-emerald-300" />
                گالری نمونه‌کارها
              </Link>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="ai-glass-pill inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition hover:border-amber-300/60"
                >
                  <Icon name="shield" size={14} className="text-amber-300" />
                  مدیریت پلتفرم
                </Link>
              )}
            </div>
          </div>

          {/* Inline frosted KPI strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="kpi-glass-chip">
                <Icon name="layers" size={14} className="text-emerald-300" />
                <strong className="font-black text-white">{projects.length.toLocaleString("fa-IR")}</strong>
                <span className="text-emerald-100/75">پروژه</span>
              </span>
              <span className="kpi-glass-chip">
                <Icon name="smartphone" size={14} className="text-teal-300" />
                <strong className="font-black text-white">{apps.toLocaleString("fa-IR")}</strong>
                <span className="text-emerald-100/75">اپ اندروید</span>
              </span>
              <span className="kpi-glass-chip">
                <Icon name="globe" size={14} className="text-sky-300" />
                <strong className="font-black text-white">{websites.toLocaleString("fa-IR")}</strong>
                <span className="text-emerald-100/75">وب‌سایت</span>
              </span>
              <span className="kpi-glass-chip">
                <Icon name="git-branch" size={14} className="text-amber-300" />
                <strong className="font-black text-white">{onGitHub.toLocaleString("fa-IR")}</strong>
                <span className="text-emerald-100/75">روی GitHub</span>
              </span>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link href="/admin/revenue" className="text-emerald-200/80 transition hover:text-white">
                  درآمد و FinOps
                </Link>
                <span className="text-white/20">·</span>
                <Link href="/admin/workflows" className="text-emerald-200/80 transition hover:text-white">
                  صف اجراها
                </Link>
                <span className="text-white/20">·</span>
                <Link href="/developer" className="text-emerald-200/80 transition hover:text-white">
                  پنل توسعه‌دهنده
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Focused quota notice only when nearing limits (keeps dashboard uncluttered) */}
      {usage && nearLimit && (
        <section
          aria-label="هشدار سهمیه"
          className="flex flex-col gap-3 rounded-2xl border border-warning-line bg-warning-soft/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2 font-bold text-warning-fg">
              <Icon name="alert-circle" size={15} />
              <span>به سقف سهمیهٔ فعلی نزدیک شده‌اید</span>
            </div>
            <p className="text-fg-2">
              مصرف ۵ ساعته: {formatTokensCompact(usage.window.used)} از {formatTokensCompact(usage.window.limit)} ({windowPct.toLocaleString("fa-IR")}٪) ·
              ۷ روزه: {weekPct.toLocaleString("fa-IR")}٪
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/pricing" className="btn-primary btn-sm">
              ارتقا طرح
            </Link>
            <Link href="/settings" className="btn-secondary btn-sm">
              کلید شخصی
            </Link>
          </div>
        </section>
      )}

      {projects.length === 0 && newProject}

      <section aria-labelledby="projects-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="projects-title" className="section-title">
              فضای پروژه‌های من
            </h2>
            <p className="mt-1 text-sm text-muted">برای ادامهٔ ساخت، ویرایش هوشمند یا انتشار روی هر پروژه کلیک کنید</p>
          </div>
          <span className="badge badge-brand">{projects.length.toLocaleString("fa-IR")} پروژه</span>
        </div>
        <ProjectList projects={projects} />
      </section>

      {projects.length > 0 && newProject}
    </main>
  );
}
