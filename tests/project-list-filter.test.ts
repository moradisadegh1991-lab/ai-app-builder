import { describe, expect, it } from "vitest";
import { filterProjects, type ProjectItem } from "../src/components/ProjectList";

const SAMPLE_PROJECTS: ProjectItem[] = [
  {
    id: "1",
    name: "کافه گلستان",
    idea: "سایت معرفی منو و رزرو میز آنلاین",
    kind: "website",
    hosting: "vercel",
    status: "pushed",
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "2",
    name: "Expense Tracker",
    idea: "اپ مدیریت هزینه‌های روزانه و گزارش ماهانه",
    kind: "app",
    hosting: "none",
    status: "generated",
    updatedAt: "2026-12-02T10:00:00.000Z",
  },
  {
    id: "3",
    name: "کلینیک نوبت‌دهی",
    idea: "پنل مدیریت بیماران و ثبت نوبت",
    kind: "website",
    hosting: "vps",
    status: "draft",
    updatedAt: "2026-12-03T10:00:00.000Z",
  },
];

describe("ProjectList filtering and search", () => {
  it("returns all projects for empty query and 'all' filter", () => {
    expect(filterProjects(SAMPLE_PROJECTS, "", "all")).toHaveLength(3);
  });

  it("filters accurately by project kind", () => {
    const apps = filterProjects(SAMPLE_PROJECTS, "", "app");
    expect(apps.map((p) => p.id)).toEqual(["2"]);

    const websites = filterProjects(SAMPLE_PROJECTS, "", "website");
    expect(websites.map((p) => p.id)).toEqual(["1", "3"]);
  });

  it("matches case-insensitively across both project name and idea", () => {
    expect(filterProjects(SAMPLE_PROJECTS, "  expense  ", "all").map((p) => p.id)).toEqual(["2"]);
    expect(filterProjects(SAMPLE_PROJECTS, "رزرو میز", "all").map((p) => p.id)).toEqual(["1"]);
    expect(filterProjects(SAMPLE_PROJECTS, "بیماران", "website").map((p) => p.id)).toEqual(["3"]);
  });

  it("returns empty list when combined filter and query have no match", () => {
    expect(filterProjects(SAMPLE_PROJECTS, "کافه", "app")).toEqual([]);
  });
});
