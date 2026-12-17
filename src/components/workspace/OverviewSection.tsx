"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang, templateLabel, type AppLanguage } from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, buildStatus, deploymentStatus, projectStatus, vpsStatus } from "../ui/status";
import type { NextAction, SectionId, WorkspaceSection } from "./model";
import { ExternalLink, Fact, Section, StepMarker } from "./parts";
import { ProjectAnalyticsCard } from "./ProjectAnalyticsCard";

function localizedDeployLabel(project: ProjectView, lang: AppLanguage): string {
  if (project.hosting === "vps") {
    return project.vpsProvider === "own"
      ? pickLang(lang, "سرور اختصاصی", "خادم خاص", "Own VPS")
      : pickLang(lang, "سرور مستقل", "خادم مستقل", "Self-hosted VPS");
  }
  if (project.kind === "website" || project.hosting === "vercel") {
    return pickLang(lang, "زیردامنهٔ پلتفرم / ZIP", "النطاق الفرعي / ZIP", "Platform Subdomain / ZIP");
  }
  return pickLang(lang, "اجرا روی گوشی", "التشغيل على الهاتف", "Run on device");
}

/** Summary of the project: lifecycle at a glance, key facts and the suggested next step. */
export function OverviewSection({
  project,
  sections,
  next,
  onNavigate,
}: {
  project: ProjectView;
  sections: WorkspaceSection[];
  next: NextAction;
  onNavigate: (id: SectionId) => void;
}) {
  const { lang } = useLanguage();
  const pipeline = sections.filter((section) => section.id !== "overview" && section.id !== "preview");
  const done = pipeline.filter((section) => section.state === "done").length;
  const build = buildStatus(project.build, project.kind === "website", lang);
  const deploy =
    project.hosting === "vercel"
      ? project.deployment && deploymentStatus(project.deployment.status, lang)
      : project.hosting === "vps"
        ? project.vps && vpsStatus(project.vps.status, lang)
        : null;
  const status = projectStatus(project.status, lang);

  return (
    <div className="flex flex-col gap-5">
      <section className="panel overflow-hidden shadow-xs">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="eyebrow">{pickLang(lang, "اقدام بعدی", "الخطوة التالية", "Next step")}</div>
            <h2 className="mt-1 text-lg font-bold text-fg">{next.title}</h2>
            <p className="mt-1 text-sm leading-7 text-muted">{next.description}</p>
          </div>
          <button type="button" className="btn-primary shrink-0" onClick={() => onNavigate(next.section)}>
            {pickLang(lang, "ادامه", "متابعة", "Continue")}
            <Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={16} />
          </button>
        </div>
        <div className="border-t border-line px-5 py-4">
          <div className="mb-3 flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "پیشرفت پروژه", "تقدّم المشروع", "Project progress")}</span>
            <span>
              {pickLang(
                lang,
                `${formatLocalizedNumber(done, lang)} از ${formatLocalizedNumber(pipeline.length, lang)} مرحله`,
                `${formatLocalizedNumber(done, lang)} من ${formatLocalizedNumber(pipeline.length, lang)} مراحل`,
                `${formatLocalizedNumber(done, lang)} of ${formatLocalizedNumber(pipeline.length, lang)} steps`,
              )}
            </span>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {pipeline.map((section, index) => (
              <li key={section.id}>
                <button
                  type="button"
                  onClick={() => onNavigate(section.id)}
                  disabled={section.state === "locked"}
                  className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-start transition hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <StepMarker state={section.state} number={index + 1} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-fg">{section.label}</span>
                    <span className="block truncate text-xs text-muted">{section.hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section icon="sparkles" title={pickLang(lang, "ایدهٔ پروژه", "فكرة المشروع", "Project idea")}>
          <p className="text-sm leading-8 whitespace-pre-wrap text-fg-2">{project.idea}</p>
          {project.attachments.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold text-muted">
                {pickLang(lang, "پیوست‌ها", "المرفقات", "Attachments")}
              </div>
              <ul className="flex flex-wrap gap-2">
                {project.attachments.map((item, index) => (
                  <li key={`${item.name}-${index}`} className="badge">
                    <Icon name={item.kind === "image" ? "image" : "file"} size={13} />
                    <span className="max-w-40 truncate" dir="auto">
                      {item.name}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section icon="layers" title={pickLang(lang, "مشخصات", "التفاصيل", "Details")}>
          <dl className="-my-2 divide-y divide-line">
            <Fact label={pickLang(lang, "وضعیت", "الحالة", "Status")}>
              <span className={`${TONE_BADGE[status.tone]} badge-dot`}>{status.label}</span>
            </Fact>
            <Fact label={pickLang(lang, "نوع", "النوع", "Type")}>
              {templateLabel(project.template, lang)}
            </Fact>
            <Fact label={pickLang(lang, "محل اجرا", "مكان التشغيل", "Hosting")}>
              {localizedDeployLabel(project, lang)}
            </Fact>
            <Fact label={pickLang(lang, "مخزن", "المستودع", "Repository")}>
              {project.repo ? (
                <ExternalLink href={project.repo.url} className="ltr">
                  {project.repo.owner}/{project.repo.name}
                </ExternalLink>
              ) : (
                <span className="text-muted">
                  {pickLang(lang, "ساخته نشده", "لم يُنشأ بعد", "Not created yet")}
                </span>
              )}
            </Fact>
            <Fact label={pickLang(lang, "آخرین Build", "آخر بناء", "Latest build")}>
              <span className={TONE_BADGE[build.tone]}>{build.label}</span>
            </Fact>
            {deploy && (
              <Fact label={pickLang(lang, "استقرار", "النشر", "Deployment")}>
                <span className={TONE_BADGE[deploy.tone]}>{deploy.label}</span>
              </Fact>
            )}
            {project.customDomains?.some((d) => d.status === "verified") && (
              <Fact label={pickLang(lang, "دامنهٔ اختصاصی", "النطاق المخصّص", "Custom domain")}>
                {project.customDomains
                  .filter((d) => d.status === "verified")
                  .map((d) => (
                    <ExternalLink key={d.id} href={d.url} className="ltr me-2">
                      {d.domain}
                    </ExternalLink>
                  ))}
              </Fact>
            )}
            {project.generation?.model && (
              <Fact label={pickLang(lang, "مدل آخرین تولید", "نموذج آخر توليد", "Last generation model")}>
                <span className="ltr font-mono text-xs">{project.generation.model}</span>
              </Fact>
            )}
          </dl>
        </Section>
      </div>

      {(project.managedPublish?.status === "live" ||
        (project.analytics?.totals.pageviews ?? 0) > 0 ||
        (project.analytics?.totals.orders ?? 0) > 0 ||
        (project.analytics?.totals.formSubmits ?? 0) > 0) && (
        <ProjectAnalyticsCard project={project} />
      )}
    </div>
  );
}
