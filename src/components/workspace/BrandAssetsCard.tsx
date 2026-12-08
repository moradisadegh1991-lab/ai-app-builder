"use client";

import { useMemo } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { generateBrandAssets, svgToDataUri, type BrandMotifId } from "@/lib/brand-assets";
import { pickLang, type AppLanguage } from "@/lib/i18n";
import type { AppSpec } from "@/lib/spec";
import { Icon } from "../ui/Icon";

function motifLabel(id: BrandMotifId, fallback: string, lang: AppLanguage): string {
  switch (id) {
    case "commerce":
      return pickLang(lang, "فروشگاه و تجارت", "المتاجر والتجارة", "Commerce & Store");
    case "clinic":
      return pickLang(lang, "کلینیک، سلامت و نوبت‌دهی", "العيادات والصحة والمواعيد", "Clinic, Health & Booking");
    case "food":
      return pickLang(lang, "کافه، رستوران و منو", "المقاهي والمطاعم والقوائم", "Café, Restaurant & Menu");
    case "crm":
      return pickLang(lang, "فروش، CRM و مدیریت مالی", "المبيعات و CRM والإدارة المالية", "Sales, CRM & Finance");
    case "field":
      return pickLang(lang, "بازرسی، چک‌لیست و عملیات میدانی", "التفتيش والعمليات الميدانية", "Inspection & Field Ops");
    case "education":
      return pickLang(lang, "آموزش و محتوای تخصصی", "التعليم والمحتوى التخصصي", "Education & Content");
    case "corporate":
      return pickLang(lang, "شرکتی، خدمات و مشاوره", "الشركات والخدمات والاستشارات", "Corporate & Consulting");
    case "general":
      return pickLang(lang, "محصول دیجیتال مدرن", "منتج رقمي عصري", "Modern Digital Product");
    default:
      return fallback;
  }
}

function downloadSvg(filename: string, svg: string) {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Live Brand & App Assets Preview Card (P2-4):
 * Renders XSS-safe data-URI previews of the automatically generated Adaptive App Icon,
 * Mobile Splash Screen, and OpenGraph/Brand Cover SVG, with 1-click SVG downloads.
 */
export function BrandAssetsCard({
  spec,
  productKind = "website",
  slug = "brand",
}: {
  spec: Pick<
    AppSpec,
    "appName" | "summary" | "language" | "primaryColor" | "designStyle" | "features" | "starterKitId"
  >;
  productKind?: "app" | "website";
  slug?: string;
}) {
  const { lang } = useLanguage();
  const assets = useMemo(() => generateBrandAssets(spec), [spec]);

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="image" size={16} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-extrabold text-fg sm:text-sm">
                {productKind === "app"
                  ? pickLang(
                      lang,
                      "دارایی‌های خودکار برند و آیکون واقعی APK",
                      "أصول العلامة التجارية التلقائية وأيقونة APK",
                      "Auto-Generated Brand Assets & Android APK Icon",
                    )
                  : pickLang(
                      lang,
                      "دارایی‌های خودکار برند و آیکون واقعی وب / PWA",
                      "أصول العلامة التجارية التلقائية وأيقونة الويب / PWA",
                      "Auto-Generated Brand Assets & Web / PWA Icons",
                    )}
              </h4>
              <span className="badge badge-brand !py-0 !text-[10px]">
                {pickLang(
                  lang,
                  `الگوی تشخیص‌داده‌شده: ${motifLabel(assets.motif.id, assets.motif.label, lang)}`,
                  `النمط المكتشف: ${motifLabel(assets.motif.id, assets.motif.label, lang)}`,
                  `Detected motif: ${motifLabel(assets.motif.id, assets.motif.label, lang)}`,
                )}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              {pickLang(
                lang,
                "آیکون تطبیقی (Adaptive Icon)، صفحهٔ شروع (Splash Screen) و کاور برند بر اساس رنگ و حوزهٔ محصول شما تولید و به‌طور خودکار در خروجی Web، Capacitor و Expo تزریق می‌شوند.",
                "تُنشأ الأيقونة التكيّفية (Adaptive Icon) وشاشة البداية (Splash Screen) وغلاف العلامة تلقائياً وفق ألوان ومجال منتجك وتُدمج في مخرجات Web و Capacitor و Expo.",
                "Adaptive App Icon, Splash Screen, and OpenGraph Brand Cover are generated from your colors & domain and automatically injected into Web, Capacitor, and Expo outputs.",
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-[auto_auto_minmax(0,1fr)]">
        {/* Adaptive App Icon */}
        <div className="flex flex-col items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="text-[11px] font-bold text-fg-2">
            {pickLang(lang, "آیکون اپ (Adaptive)", "أيقونة التطبيق (Adaptive)", "App Icon (Adaptive)")}
          </div>
          <img
            src={svgToDataUri(assets.iconSvg)}
            alt={pickLang(lang, `آیکون ${spec.appName}`, `أيقونة ${spec.appName}`, `${spec.appName} icon`)}
            className="size-20 rounded-[22px] shadow-card"
          />
          <button
            type="button"
            onClick={() => downloadSvg(`${slug}-icon.svg`, assets.iconSvg)}
            className="btn-secondary btn-sm !min-h-7 w-full !px-2.5 !text-[11px]"
          >
            <Icon name="download" size={12} />
            {pickLang(lang, "دانلود SVG", "تنزيل SVG", "Download SVG")}
          </button>
        </div>

        {/* Splash Screen */}
        <div className="flex flex-col items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="text-[11px] font-bold text-fg-2">
            {pickLang(lang, "صفحه شروع (Splash)", "شاشة البداية (Splash)", "Splash Screen")}
          </div>
          <div className="h-24 w-14 overflow-hidden rounded-xl border border-line-strong shadow-xs">
            <img
              src={svgToDataUri(assets.splashSvg)}
              alt={pickLang(lang, `صفحه شروع ${spec.appName}`, `شاشة بداية ${spec.appName}`, `${spec.appName} splash screen`)}
              className="h-full w-full object-cover"
            />
          </div>
          <button
            type="button"
            onClick={() => downloadSvg(`${slug}-splash.svg`, assets.splashSvg)}
            className="btn-secondary btn-sm !min-h-7 w-full !px-2.5 !text-[11px]"
          >
            <Icon name="download" size={12} />
            {pickLang(lang, "دانلود SVG", "تنزيل SVG", "Download SVG")}
          </button>
        </div>

        {/* Social / Hero Brand Cover */}
        <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-fg-2">
              {pickLang(
                lang,
                "کاور برند و شبکه‌های اجتماعی (OpenGraph 1200×630)",
                "غلاف العلامة والتواصل الاجتماعي (OpenGraph 1200×630)",
                "Brand & Social Cover (OpenGraph 1200×630)",
              )}
            </span>
            <button
              type="button"
              onClick={() => downloadSvg(`${slug}-cover.svg`, assets.coverSvg)}
              className="btn-secondary btn-sm !min-h-7 shrink-0 !px-2.5 !text-[11px]"
            >
              <Icon name="download" size={12} />
              {pickLang(lang, "دانلود کاور SVG", "تنزيل الغلاف SVG", "Download Cover SVG")}
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
            <img
              src={svgToDataUri(assets.coverSvg)}
              alt={pickLang(lang, `کاور برند ${spec.appName}`, `غلاف العلامة ${spec.appName}`, `${spec.appName} brand cover`)}
              className="aspect-[1200/630] w-full object-cover"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
