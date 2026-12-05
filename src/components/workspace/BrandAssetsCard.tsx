"use client";

import { useMemo } from "react";
import { generateBrandAssets, svgToDataUri } from "@/lib/brand-assets";
import type { AppSpec } from "@/lib/spec";
import { Icon } from "../ui/Icon";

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
                دارایی‌های خودکار برند و آیکون واقعی {productKind === "app" ? "APK" : "وب / PWA"}
              </h4>
              <span className="badge badge-brand !py-0 !text-[10px]">
                الگوی تشخیص‌داده‌شده: {assets.motif.label}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              آیکون تطبیقی (Adaptive Icon)، صفحهٔ شروع (Splash Screen) و کاور برند بر اساس رنگ و حوزهٔ محصول شما تولید و به‌طور خودکار در خروجی Web، Capacitor و Expo تزریق می‌شوند.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-[auto_auto_minmax(0,1fr)]">
        {/* Adaptive App Icon */}
        <div className="flex flex-col items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="text-[11px] font-bold text-fg-2">آیکون اپ (Adaptive)</div>
          <img
            src={svgToDataUri(assets.iconSvg)}
            alt={`آیکون ${spec.appName}`}
            className="size-20 rounded-[22px] shadow-card"
          />
          <button
            type="button"
            onClick={() => downloadSvg(`${slug}-icon.svg`, assets.iconSvg)}
            className="btn-secondary btn-sm !min-h-7 w-full !px-2.5 !text-[11px]"
          >
            <Icon name="download" size={12} />
            دانلود SVG
          </button>
        </div>

        {/* Splash Screen */}
        <div className="flex flex-col items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="text-[11px] font-bold text-fg-2">صفحه شروع (Splash)</div>
          <div className="h-24 w-14 overflow-hidden rounded-xl border border-line-strong shadow-xs">
            <img
              src={svgToDataUri(assets.splashSvg)}
              alt={`صفحه شروع ${spec.appName}`}
              className="h-full w-full object-cover"
            />
          </div>
          <button
            type="button"
            onClick={() => downloadSvg(`${slug}-splash.svg`, assets.splashSvg)}
            className="btn-secondary btn-sm !min-h-7 w-full !px-2.5 !text-[11px]"
          >
            <Icon name="download" size={12} />
            دانلود SVG
          </button>
        </div>

        {/* Social / Hero Brand Cover */}
        <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-fg-2">کاور برند و شبکه‌های اجتماعی (OpenGraph 1200×630)</span>
            <button
              type="button"
              onClick={() => downloadSvg(`${slug}-cover.svg`, assets.coverSvg)}
              className="btn-secondary btn-sm !min-h-7 shrink-0 !px-2.5 !text-[11px]"
            >
              <Icon name="download" size={12} />
              دانلود کاور SVG
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
            <img
              src={svgToDataUri(assets.coverSvg)}
              alt={`کاور برند ${spec.appName}`}
              className="aspect-[1200/630] w-full object-cover"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
