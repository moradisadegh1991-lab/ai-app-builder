import Link from "next/link";
import { UNLIMITED_TOKENS } from "@/lib/billing/plans";
import type { UsageSummary } from "@/lib/billing/subscription";
import { NewProjectForm } from "./NewProjectForm";
import { ProjectList, type ProjectItem } from "./ProjectList";
import { Icon, type IconName } from "./ui/Icon";

function StatCard({ label, value, icon, hint }: { label: string; value: number; icon: IconName; hint: string }) {
  return (
    <div className="dashboard-stat">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className="dashboard-stat-icon !size-9 shrink-0">
          <Icon name={icon} size={19} />
        </span>
      </div>
      <div className="mt-2 text-2xl font-black tracking-tight text-fg">{value.toLocaleString("fa-IR")}</div>
      <p className="mt-1 hidden text-[11px] text-muted sm:block">{hint}</p>
    </div>
  );
}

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
      <div className="card !p-5 sm:!p-7">
        <NewProjectForm />
      </div>
    </section>
  );

  return (
    <main id="main-content" className="page-container flex flex-col gap-8 py-8">
      {/* Admin FinOps Quick Bar */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-line bg-primary-soft/50 px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-primary-soft-fg">
            <Icon name="shield" size={16} />
            <span>دسترسی مدیریت پلتفرم فعال است — پایش لحظه‌ای درآمد، حاشیه سود و تعرفه مدل‌ها</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin" className="btn-primary btn-sm">
              <Icon name="shield" size={14} />
              مرکز مدیریت پلتفرم
            </Link>
            <Link href="/admin/revenue" className="btn-secondary btn-sm">
              <Icon name="activity" size={14} />
              درآمد و FinOps
            </Link>
            <Link href="/admin/users" className="btn-secondary btn-sm">
              <Icon name="user" size={14} />
              کاربران
            </Link>
            <Link href="/admin/workflows" className="btn-secondary btn-sm">
              <Icon name="layers" size={14} />
              صف اجراها
            </Link>
          </div>
        </div>
      )}

      {/* Modern Animated Studio Welcome Hero */}
      <div className="ai-visual-frame relative p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-studio.jpg"
          alt=""
          aria-hidden="true"
          data-glisse-backdrop
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0b1612]/95 via-[#0b1612]/80 to-[#0b1612]/55" />
        <div className="ai-aurora-orb pointer-events-none absolute -top-12 end-12 size-48 rounded-full bg-emerald-400/20 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
              <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
              استودیوی هوشمند ساخت محصول · تیم ۶ ایجنت آماده
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
              سلام {displayName}، امروز چه محصولی می‌سازی؟
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-7 text-emerald-100/80">
              از الگوهای تجاری آماده استفاده کن یا ایدهٔ تازه‌ات را برای ساخت وب‌سایت، وب‌اپلیکیشن یا اپ اندروید به تیم هوش مصنوعی بسپار.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            <a href="#new-project" className="btn-primary">
              <Icon name="plus" size={16} />
              ساخت پروژهٔ جدید
            </a>
            <Link href="/developer" className="ai-glass-pill inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition hover:border-emerald-300/60">
              <Icon name="terminal" size={15} className="text-emerald-300" />
              پنل توسعه‌دهنده
            </Link>
          </div>
        </div>
      </div>

      {/* Subscription & Quota Conversion Strip */}
      {usage && (
        <section
          aria-label="وضعیت طرح و سهمیه"
          className={`rounded-2xl border p-5 shadow-xs ${
            nearLimit
              ? "border-warning-line bg-warning-soft/50"
              : usage.plan.id === "free"
                ? "border-primary-line bg-surface"
                : "border-line bg-surface"
          }`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-brand">طرح {usage.plan.name}</span>
                <span className="text-xs font-semibold text-muted">
                  {usage.plan.modelTier === "economy"
                    ? "مدل‌های اقتصادی فعال"
                    : "مدل‌های پرچم‌دار استاندارد فعال"}
                </span>
                {usage.plan.maxProjects !== null && (
                  <span className="text-xs text-muted">
                    · ظرفیت پروژه: {projects.length.toLocaleString("fa-IR")} از{" "}
                    {usage.plan.maxProjects.toLocaleString("fa-IR")}
                  </span>
                )}
              </div>
              <p className="text-xs leading-6 text-fg-2">
                {nearLimit
                  ? "به سقف سهمیهٔ فعلی نزدیک شده‌اید؛ برای جلوگیری از توقف ساخت، طرح خود را ارتقا دهید یا کلید API شخصی ثبت کنید."
                  : usage.plan.id === "free"
                    ? "با ارتقا به طرح پلاس، به مدل‌های GPT-5، Claude Opus و Gemini Pro، اصلاح خودکار خطای Build و ۱۰ پروژه فعال دسترسی می‌گیرید."
                    : "تمامی امکانات حرفه‌ای و مدل‌های استاندارد برای پروژه‌های شما فعال است."}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:min-w-[420px] lg:justify-end">
              {!unlimited && (
                <div className="grid flex-1 grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
                    <div className="flex justify-between text-[11px] text-muted">
                      <span>۵ ساعت اخیر</span>
                      <span>{windowPct.toLocaleString("fa-IR")}٪</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <div
                        className={`h-full rounded-full ${
                          windowPct >= 85 ? "bg-danger" : windowPct >= 70 ? "bg-warning" : "bg-primary"
                        }`}
                        style={{ width: `${windowPct}%` }}
                      />
                    </div>
                    <div className="mt-1 text-[10px] text-muted">
                      {formatTokensCompact(usage.window.used)} / {formatTokensCompact(usage.window.limit)}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
                    <div className="flex justify-between text-[11px] text-muted">
                      <span>۷ روز اخیر</span>
                      <span>{weekPct.toLocaleString("fa-IR")}٪</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <div
                        className={`h-full rounded-full ${
                          weekPct >= 85 ? "bg-danger" : weekPct >= 70 ? "bg-warning" : "bg-primary"
                        }`}
                        style={{ width: `${weekPct}%` }}
                      />
                    </div>
                    <div className="mt-1 text-[10px] text-muted">
                      {formatTokensCompact(usage.week.used)} / {formatTokensCompact(usage.week.limit)}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href="/pricing"
                  className={usage.plan.id === "free" || nearLimit ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
                >
                  {usage.plan.id === "free" ? "ارتقا به پلاس" : "مدیریت اشتراک"}
                </Link>
                {usage.plan.id === "free" && (
                  <Link href="/settings" className="btn-ghost btn-sm text-xs">
                    کلید شخصی
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="همهٔ پروژه‌ها" value={projects.length} icon="layers" hint="کل محصولات شما" />
        <StatCard label="اپ‌های Android" value={apps} icon="smartphone" hint="خروجی APK با GitHub Actions" />
        <StatCard label="وب‌سایت‌ها" value={websites} icon="globe" hint="واکنش‌گرا برای موبایل و دسکتاپ" />
        <StatCard label="متصل به GitHub" value={onGitHub} icon="git-branch" hint="آماده توسعه و انتشار" />
      </div>

      {projects.length === 0 && newProject}

      <section aria-labelledby="projects-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="projects-title" className="section-title">
              فضای پروژه‌های من
            </h2>
            <p className="mt-1 text-sm text-muted">جست‌وجو، فیلتر و ادامهٔ ساخت پروژه‌های قبلی</p>
          </div>
          <span className="badge">{projects.length.toLocaleString("fa-IR")} پروژه</span>
        </div>
        <ProjectList projects={projects} />
      </section>

      {projects.length > 0 && newProject}
    </main>
  );
}
