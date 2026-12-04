import { beforeEach, describe, expect, it, vi } from "vitest";
import { appSpecSchema } from "@/lib/spec";
import { buildSpecBlueprint } from "@/lib/agents/orchestrator";
import type { schema } from "@/lib/db";

const mocks = vi.hoisted(() => ({ user: vi.fn(), generate: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireApiUser: mocks.user }));
vi.mock("@/lib/ai", () => ({
  AI_PROVIDERS: ["openai", "anthropic", "gemini"],
  generateStructured: mocks.generate,
}));

import { POST } from "../src/app/api/ai/expand-idea/route";
import { expandedIdeaSchema } from "../src/lib/expand-idea";

const makeRequest = (body: unknown) =>
  new Request("http://localhost/api/ai/expand-idea", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const validBrief = {
  suggestedName: "نوبت‌یار زیبایی",
  expandedIdea:
    "یک وب‌سایت مدرن رزرو نوبت برای سالن زیبایی با معرفی کامل خدمات و تعرفه‌ها به تومان، انتخاب آرایشگر و ساعت حضور روی تقویم شمسی، و پنل مدیریت نوبت‌های روز.",
  targetPersona: "مشتریان بانوان و مدیر سالن زیبایی",
  valueProposition: "رزرو سریع ۲۴ ساعته بدون تماس تلفنی تکراری",
  userFlows: [
    "مشاهده خدمات ← انتخاب خدمت و تعرفه ← انتخاب روز و ساعت شمسی ← دریافت کد پیگیری",
  ],
  recommendedScreens: [
    { name: "صفحه اصلی و خدمات", purpose: "نمایش پکیج‌ها و تعرفه‌های تومانی" },
    { name: "رزرو نوبت", purpose: "انتخاب تاریخ شمسی، ساعت و ثبت شماره تماس" },
  ],
  suggestedColor: "#e11d48",
  needsCloudHint: { recommended: true, reason: "برای ذخیره مشترک نوبت‌های مشتریان و مدیریت سالن" },
  followUpQuestions: [
    {
      question: "آیا مشتریان باید بتوانند آرایشگر دلخواه را انتخاب کنند؟",
      hint: "انتخاب متخصص هنگام رزرو",
      options: ["بله، انتخاب متخصص", "خیر، فقط انتخاب خدمت"],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "user-1" });
  mocks.generate.mockResolvedValue({ data: validBrief, model: "Gemini-2.5-Pro" });
});

describe("AI Product Co-Founder — /api/ai/expand-idea", () => {
  it("authenticates and expands a brief idea into a structured product brief with adaptive follow-up questions", async () => {
    const res = await POST(
      makeRequest({
        idea: "یک سایت نوبت‌دهی برای سالن زیبایی می‌خواهم",
        kind: "website",
        productType: "webapp",
        provider: "gemini",
        answers: [{ question: "سبک ظاهری؟", answer: "مدرن و شیک" }],
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        provider: "gemini",
        role: "architect",
        purpose: "spec",
      }),
    );
    const body = (await res.json()) as { brief: typeof validBrief; model: string };
    expect(body.model).toBe("Gemini-2.5-Pro");
    expect(body.brief.suggestedName).toBe("نوبت‌یار زیبایی");
    expect(body.brief.followUpQuestions).toHaveLength(1);
  });

  it("rejects overly short ideas before invoking the AI provider", async () => {
    const res = await POST(
      makeRequest({
        idea: "سایت",
        kind: "website",
        provider: "openai",
      }),
    );
    expect(res.status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("normalizes schema edge cases cleanly without failing with 502", () => {
    const parsed = expandedIdeaSchema.parse({
      suggestedName: "نام بسیار طولانی ".repeat(10),
      expandedIdea: "یک سامانه جامع سفارش آنلاین کافه و نانوایی با منوی دسته‌بندی‌شده و سبد خرید و قیمت تومانی.",
      suggestedColor: "not-a-hex",
      followUpQuestions: [
        { question: "کم", hint: "", options: [] }, // filtered out (< 5 chars)
        { question: "آیا ارسال پیک هم دارید؟", hint: "روش تحویل", options: ["پیک شهری", "تحویل حضوری"] },
      ],
    });
    expect(parsed.suggestedName.length).toBeLessThanOrEqual(60);
    expect(parsed.suggestedColor).toBe("#087a63");
    expect(parsed.userFlows).toEqual([]);
    expect(parsed.followUpQuestions).toHaveLength(1);
  });

  it("preserves backward compatibility in appSpecSchema and forwards enriched PRD fields into buildSpecBlueprint", () => {
    const legacy = appSpecSchema.parse({
      appName: "قدیمی",
      summary: "خلاصه",
      screens: [{ name: "خانه", purpose: "اصلی" }],
      features: ["ثبت"],
    });
    expect(legacy.valueProposition).toBe("");
    expect(legacy.userFlows).toEqual([]);
    expect(legacy.sampleContent).toEqual([]);

    const rich = appSpecSchema.parse({
      appName: "نوبت‌یار",
      summary: "سامانه رزرو نوبت",
      screens: [{ name: "خانه", purpose: "اصلی" }],
      features: ["رزرو آنلاین"],
      valueProposition: "حذف تماس‌های تکراری",
      userFlows: ["انتخاب خدمت ← انتخاب ساعت ← تأیید"],
      sampleContent: ["اصلاح مو — ۲۵۰٬۰۰۰ تومان"],
    });
    const bp = buildSpecBlueprint(
      { kind: "website", template: "web", attachments: null } as schema.Project,
      rich,
    );
    expect(bp.valueProposition).toBe("حذف تماس‌های تکراری");
    expect(bp.userFlows).toEqual(["انتخاب خدمت ← انتخاب ساعت ← تأیید"]);
    expect(bp.sampleContent).toEqual(["اصلاح مو — ۲۵۰٬۰۰۰ تومان"]);
  });
});
