import { describe, expect, it } from "vitest";
import { buildSpecBlueprint } from "@/lib/agents/orchestrator";
import { healAndVerifyProject } from "@/lib/agents/verifier";
import {
  buildBusinessModulesBlueprint,
  BUSINESS_MODULE_CATALOG,
  BUSINESS_MODULE_IDS,
  businessModuleFiles,
} from "@/lib/business-modules";
import type { schema } from "@/lib/db";
import { buildLivePreviewHtml } from "@/lib/preview/bundle";
import { appSpecSchema } from "@/lib/spec";
import { templateLockedPaths } from "@/lib/templates";

describe("Plug-and-Play Business Modules (P2-3)", () => {
  it("keeps catalog and IDs in sync and normalizes appSpecSchema.businessModules safely", () => {
    expect(BUSINESS_MODULE_CATALOG).toHaveLength(4);
    expect(BUSINESS_MODULE_CATALOG.map((m) => m.id)).toEqual([...BUSINESS_MODULE_IDS]);

    const legacySpec = appSpecSchema.parse({
      appName: "اپ قدیمی",
      summary: "بررسی سازگاری با پروژه‌های قبلی بدون فیلد ماژول‌ها.",
      screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: [] }],
      features: ["قابلیت پایه"],
    });
    expect(legacySpec.businessModules).toEqual([]);

    const normalizedSpec = appSpecSchema.parse({
      appName: "فروشگاه پیشرفته",
      summary: "فروشگاه با ماژول‌های کسب‌وکار.",
      screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: [] }],
      features: ["فروش آنلاین"],
      businessModules: ["payment-gateway", "invalid-module", "payment-gateway", "seo-pack"],
    });
    expect(normalizedSpec.businessModules).toEqual(["payment-gateway", "seo-pack"]);
  });

  it("compiles and passes verifier.ts (TypeScript + Security) with ALL 4 modules wired into src/App.tsx", async () => {
    const spec = appSpecSchema.parse({
      appName: "کلینیک مدرن باران",
      summary: "سامانه رزرو نوبت، پرداخت آنلاین زرین‌پال، اعلان تلگرام/بله و پنل مدیریت OTP.",
      language: "fa",
      primaryColor: "#087a63",
      screens: [{ name: "رزرو نوبت", purpose: "انتخاب سرویس و پرداخت", elements: ["دکمه پرداخت", "پنل مدیریت"] }],
      features: ["نوبت‌دهی آنلاین", "پرداخت تومانی"],
      businessModules: [...BUSINESS_MODULE_IDS],
    });

    const appUsingAllModules = `import { useEffect, useState } from "react";
import { sendBusinessAlert } from "./lib/modules/telegramBale";
import { startPaymentSession } from "./lib/modules/paymentGateway";
import { setPageSeo } from "./lib/modules/seo";
import { OtpAdminDrawer } from "./components/modules/OtpAdminDrawer";

export default function App() {
  const [adminOpen, setAdminOpen] = useState(false);
  const [status, setStatus] = useState("آماده رزرو");

  useEffect(() => {
    setPageSeo({ title: "کلینیک مدرن باران | رزرو نوبت", description: "رزرو آنلاین نوبت با پرداخت زرین‌پال" });
  }, []);

  async function handleCheckout() {
    const payment = await startPaymentSession({
      provider: "zarinpal",
      amountToman: 450_000,
      description: "رزرو ویزیت تخصصی",
      orderId: "BK-1001",
    });
    const alert = await sendBusinessAlert({
      eventType: "booking",
      title: "رزرو ویزیت تخصصی",
      customerName: "سارا محمدی",
      customerPhone: "09123456789",
      amountToman: 450_000,
      details: ["ساعت ۱۴:۳۰"],
      referenceCode: payment.refId,
    });
    setStatus(\`\${payment.message} (\${alert.channel})\`);
  }

  return (
    <main className="min-h-screen bg-surface p-6 text-ink">
      <h1 className="text-xl font-bold">کلینیک مدرن باران</h1>
      <p className="mt-2 text-sm text-ink-muted">{status}</p>
      <div className="mt-4 flex gap-3">
        <button type="button" onClick={() => void handleCheckout()} className="rounded-xl bg-primary px-4 py-2 text-white">
          پرداخت و ثبت نوبت
        </button>
        <button type="button" onClick={() => setAdminOpen(true)} className="rounded-xl border border-border px-4 py-2">
          ورود / پنل مدیریت
        </button>
      </div>
      <OtpAdminDrawer open={adminOpen} onClose={() => setAdminOpen(false)} brandName="کلینیک مدرن باران" />
    </main>
  );
}
`;

    for (const template of ["web", "capacitor"] as const) {
      const lockedPaths = new Set(templateLockedPaths(template, "baran-clinic", spec, []));
      const verified = healAndVerifyProject({
        template,
        slug: "baran-clinic",
        spec,
        aiFiles: [{ path: "src/App.tsx", content: appUsingAllModules }],
        libraries: [],
        lockedPaths,
      });

      expect(verified.verification.status, `template=${template}: ${verified.verification.log}`).toBe("passed");
      expect(verified.issues.filter((i) => i.severity === "blocking")).toEqual([]);
      expect(verified.rendered).toBeDefined();

      const files = verified.rendered!.files;
      const paths = new Set(files.map((f) => f.path));
      expect(paths.has("src/lib/modules/telegramBale.ts")).toBe(true);
      expect(paths.has("src/lib/modules/paymentGateway.ts")).toBe(true);
      expect(paths.has("src/lib/modules/otpAdmin.ts")).toBe(true);
      expect(paths.has("src/components/modules/OtpAdminDrawer.tsx")).toBe(true);
      expect(paths.has("src/lib/modules/seo.ts")).toBe(true);
      expect(paths.has("public/robots.txt")).toBe(true);
      expect(paths.has("public/sitemap.xml")).toBe(true);

      const indexHtml = files.find((f) => f.path === "index.html")!.content;
      expect(indexHtml).toContain('property="og:title"');
      expect(indexHtml).toContain('name="twitter:card"');
      expect(indexHtml).toContain("application/ld+json");
      expect(indexHtml).toContain("https://schema.org");

      const readme = files.find((f) => f.path === "README.md")!.content;
      expect(readme).toContain("ZARINPAL_MERCHANT_ID");
      expect(readme).toContain("TELEGRAM_BOT_TOKEN");

      // Also verify it bundles cleanly in the zero-CDN sandboxed live preview
      const preview = await buildLivePreviewHtml({
        template,
        slug: "baran-clinic",
        spec,
        files,
      });
      expect(preview.ok, `live preview failed for ${template}: ${preview.error}`).toBe(true);
      expect(preview.html!.match(/<\/script>/gi)).toHaveLength(1);
    }
  });

  it("generates backend helper modules when needsBackend=true and forwards blueprint instructions", () => {
    const fullstackSpec = appSpecSchema.parse({
      appName: "فروشگاه ابری",
      summary: "فروشگاه کامل با سرور و دیتابیس ابری.",
      needsBackend: true,
      screens: [{ name: "فروشگاه", purpose: "نمایش کالاها", elements: ["سبد خرید"] }],
      features: ["خرید آنلاین"],
      businessModules: ["telegram-bale-alerts", "payment-gateway", "otp-admin"],
    });

    const files = businessModuleFiles("web", "cloud-shop", fullstackSpec);
    const paths = files.map((f) => f.path);
    expect(paths).toContain("server/modules/telegramBale.ts");
    expect(paths).toContain("server/modules/payment.ts");
    expect(paths).toContain("server/modules/otpAdmin.ts");

    const blueprint = buildSpecBlueprint(
      {
        kind: "website",
        template: "web",
        attachments: null,
      } as unknown as schema.Project,
      fullstackSpec,
    );
    expect(blueprint.businessModules).toHaveLength(3);
    expect(blueprint.businessModules?.[1]?.preinstalledServerModules).toContain(
      "./modules/payment (createZarinpalPayment, verifyZarinpalPayment)",
    );

    expect(buildBusinessModulesBlueprint([], "web", false)).toBeUndefined();
  });
});
