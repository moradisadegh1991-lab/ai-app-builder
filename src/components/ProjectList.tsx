"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, SearchField, SegmentedControl } from "glisse";
import {
  formatLocalizedNumber,
  localeOf,
  pickLang,
  projectKindLabel,
  type AppLanguage,
} from "@/lib/i18n";
import { useLanguage } from "./LanguageProvider";
import { Icon } from "./ui/Icon";
import { SpotlightCard } from "./ui/StudioEffects";
import { TONE_BADGE, projectStatus } from "./ui/status";

export type ProjectItem = {
  id: string;
  name: string;
  idea: string;
  kind: "app" | "website";
  hosting: "none" | "vps" | "vercel";
  status: string;
  updatedAt: Date | string;
};

export type ProjectFilter = "all" | "app" | "website";

function hostingLabel(hosting: ProjectItem["hosting"], lang: AppLanguage): string {
  if (hosting === "vps") return "VPS";
  if (hosting === "vercel") return pickLang(lang, "فضای ابری", "استضافة سحابية", "Cloud");
  return pickLang(lang, "زیردامنه / دستگاه", "نطاق فرعي / جهاز", "Subdomain / Device");
}

export function filterProjects(projects: ProjectItem[], query: string, filter: ProjectFilter): ProjectItem[] {
  const q = query.trim().toLocaleLowerCase();
  return projects.filter(
    (project) =>
      (filter === "all" || project.kind === filter) &&
      (!q || project.name.toLocaleLowerCase().includes(q) || project.idea.toLocaleLowerCase().includes(q)),
  );
}

function formatDate(value: Date | string, lang: AppLanguage) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(localeOf(lang), {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: lang === "fa" ? "Asia/Tehran" : "UTC",
  });
}

/** Searchable, filterable list of the user's projects. */
export function ProjectList({ projects }: { projects: ProjectItem[] }) {
  const { lang } = useLanguage();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProjectFilter>("all");

  const filtered = useMemo(() => filterProjects(projects, query, filter), [projects, query, filter]);

  const filters: { id: ProjectFilter; label: string; count: number }[] = [
    { id: "all", label: pickLang(lang, "همه", "الكل", "All"), count: projects.length },
    {
      id: "app",
      label: pickLang(lang, "اپ‌ها", "التطبيقات", "Apps"),
      count: projects.filter((project) => project.kind === "app").length,
    },
    {
      id: "website",
      label: pickLang(lang, "وب‌سایت‌ها", "المواقع", "Websites"),
      count: projects.filter((project) => project.kind === "website").length,
    },
  ];

  if (projects.length === 0) {
    return (
      <div className="empty-state">
        <span className="empty-state-icon">
          <Icon name="grid" />
        </span>
        <p className="font-semibold text-fg">
          {pickLang(lang, "هنوز پروژه‌ای ندارید", "لا توجد مشاريع بعد", "No projects yet")}
        </p>
        <p className="max-w-sm text-sm leading-7">
          {pickLang(
            lang,
            "اولین پروژه را با فرم «پروژهٔ جدید» بسازید؛ هوش مصنوعی از ایده تا نسخهٔ قابل اجرا همراهتان است.",
            "أنشئ مشروعك الأول عبر نموذج «مشروع جديد»؛ يرافقك الذكاء الاصطناعي من الفكرة حتى النسخة الجاهزة.",
            "Create your first project with the New Project form — AI guides you from idea to launch.",
          )}
        </p>
        <a href="#new-project" className="btn-primary mt-2">
          <Icon name="plus" size={16} />
          {pickLang(lang, "ساخت اولین پروژه", "إنشاء أول مشروع", "Create first project")}
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <SearchField
            value={query}
            onValueChange={setQuery}
            size="lg"
            placeholder={pickLang(
              lang,
              "جست‌وجو در نام و ایدهٔ پروژه‌ها",
              "ابحث في اسم وفكرة المشاريع",
              "Search project names and ideas",
            )}
            aria-label={pickLang(lang, "جست‌وجوی پروژه‌ها", "البحث في المشاريع", "Search projects")}
            className="w-full"
          />
        </div>
        <div className="self-start">
          <SegmentedControl
            aria-label={pickLang(lang, "فیلتر نوع پروژه", "تصفية نوع المشروع", "Filter by project type")}
            size="md"
            value={filter}
            onValueChange={(next) => {
              if (next === "all" || next === "app" || next === "website") {
                setFilter(next);
              }
            }}
            items={filters.map((item) => ({
              value: item.id,
              label: (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <span>{item.label}</span>
                  <span className="text-[11px] opacity-70">{formatLocalizedNumber(item.count, lang)}</span>
                </span>
              ),
            }))}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state-icon">
            <Icon name="search" />
          </span>
          <p className="font-semibold text-fg">
            {pickLang(
              lang,
              "پروژه‌ای با این مشخصات پیدا نشد",
              "لم يتم العثور على مشروع مطابق",
              "No matching projects found",
            )}
          </p>
          <Button
            type="button"
            size="md"
            className="mt-1 text-xs font-semibold"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            {pickLang(lang, "پاک کردن جست‌وجو و فیلتر", "مسح البحث والتصفية", "Clear search & filter")}
          </Button>
        </div>
      ) : (
        <ul className="stagger-grid grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => {
            const status = projectStatus(project.status, lang);
            return (
              <li key={project.id}>
                <SpotlightCard className="h-full overflow-hidden">
                  <Link
                    href={`/projects/${project.id}`}
                    className="group flex h-full flex-col overflow-hidden"
                  >
                    <div className="project-art" aria-hidden="true">
                      <span className="project-art-label">
                        <Icon name={project.kind === "website" ? "globe" : "smartphone"} size={12} />
                        {project.kind === "website"
                          ? pickLang(lang, "وب‌سایت", "موقع ويب", "Website")
                          : pickLang(lang, "اپلیکیشن", "تطبيق", "Mobile App")}
                      </span>
                      {project.kind === "website" ? (
                        <div className="project-art-window transition duration-300 group-hover:-translate-y-1 group-hover:scale-[1.03]">
                          <div />
                          <span />
                          <span />
                          <i />
                        </div>
                      ) : (
                        <div className="project-art-phone transition duration-300 group-hover:-translate-y-1 group-hover:scale-[1.03]">
                          <div />
                          <span />
                          <span />
                          <span />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col gap-3 p-5">
                      <div className="flex items-start gap-3">
                        <span
                          className={`grid size-10 shrink-0 place-items-center rounded-xl transition duration-200 group-hover:scale-105 ${
                            project.kind === "website"
                              ? "bg-info-soft text-info-fg"
                              : "bg-primary-soft text-primary-soft-fg"
                          }`}
                        >
                          <Icon name={project.kind === "website" ? "globe" : "smartphone"} size={19} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-bold text-fg transition group-hover:text-primary">{project.name}</h3>
                          <p className="mt-0.5 text-xs text-muted">
                            {projectKindLabel(project.kind, lang)} · {hostingLabel(project.hosting, lang)}
                          </p>
                        </div>
                        <span className={`${TONE_BADGE[status.tone]} badge-dot`}>{status.label}</span>
                      </div>
                      <p className="line-clamp-2 flex-1 text-sm leading-7 text-fg-2">{project.idea}</p>
                      <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
                        <span className="flex items-center gap-1.5">
                          <Icon name="clock" size={13} />
                          {formatDate(project.updatedAt, lang)}
                        </span>
                        <span
                          className={`flex items-center gap-1 font-bold text-primary transition ${
                            lang === "en" ? "group-hover:translate-x-0.5" : "group-hover:-translate-x-0.5"
                          }`}
                        >
                          {pickLang(lang, "ورود به استودیو", "فتح الاستوديو", "Open Studio")}
                          <Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={14} />
                        </span>
                      </div>
                    </div>
                  </Link>
                </SpotlightCard>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
