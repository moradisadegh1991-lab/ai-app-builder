"use client";

import { useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { resolveDesignTokens, type DesignStylePreset } from "@/lib/design-presets";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { buildSitemapGraph, type SitemapNode } from "@/lib/sitemap";
import type { AppSpec } from "@/lib/spec";
import { Icon } from "../ui/Icon";

function tierLabel(tier: SitemapNode["tier"], lang: AppLanguage): string {
  if (tier === "entry") return pickLang(lang, "صفحهٔ شروع", "صفحة البداية", "Entry Screen");
  if (tier === "primary") return pickLang(lang, "منوی اصلی", "القائمة الرئيسية", "Primary Nav");
  return pickLang(lang, "صفحهٔ تکمیلی", "صفحة فرعية", "Secondary");
}

function localizedPresetLabel(preset: DesignStylePreset, lang: AppLanguage): string {
  if (lang === "en") return preset.enLabel;
  if (lang === "fa") return preset.label;
  switch (preset.id) {
    case "minimal-clean":
      return "بسيط ونظيف";
    case "modern-vibrant":
      return "عصري وحيوي";
    case "corporate-formal":
      return "رسمي للشركات";
    case "luxury-dark-gold":
      return "فاخر داكن وذهبي";
    case "warm-friendly":
      return "دافئ وودود";
  }
}

function localizedNavPattern(
  productKind: "app" | "website",
  primaryCount: number,
  lang: AppLanguage,
): string {
  if (productKind === "app") {
    return primaryCount <= 5
      ? pickLang(lang, "نوار تب پایین (Bottom Tabs)", "شريط تبويبات سفلي (Bottom Tabs)", "Bottom Tab Bar")
      : pickLang(lang, "نوار تب پایین + منوی کشویی", "تبويبات سفلية + قائمة جانبية", "Bottom Tabs + Drawer");
  }
  return primaryCount <= 5
    ? pickLang(lang, "منوی هدر ثابت (Sticky Header)", "شريط علوي ثابت (Sticky Header)", "Sticky Top Header")
    : pickLang(lang, "هدر چندبخشی + منوی موبایل", "شريط متعدد الأقسام + قائمة جوال", "Multi-section Header + Mobile Menu");
}

/**
 * Interactive visual Sitemap preview for Stage 1 (Requirements), rendered live with
 * the user's currently selected Design Style Preset & brand primary color.
 */
export function SitemapPreview({
  spec,
  productKind = "website",
  disabled = false,
  onMakeEntry,
}: {
  spec: AppSpec;
  productKind?: "app" | "website";
  disabled?: boolean;
  onMakeEntry?: (screenIndex: number) => void;
}) {
  const { lang } = useLanguage();
  const graph = useMemo(() => buildSitemapGraph(spec, productKind), [spec, productKind]);
  const { preset, palette } = useMemo(
    () => resolveDesignTokens(spec.designStyle, spec.primaryColor),
    [spec.designStyle, spec.primaryColor],
  );

  const [selectedId, setSelectedId] = useState<string>(graph.entryNodeId);
  const activeNode = graph.nodes.find((n) => n.id === selectedId) ?? graph.nodes[0];

  const entryNode = graph.nodes.find((n) => n.tier === "entry") ?? graph.nodes[0];
  const primaryNodes = graph.nodes.filter((n) => n.tier === "primary");
  const secondaryNodes = graph.nodes.filter((n) => n.tier === "secondary");
  const flowEdges = graph.edges.filter((e) => e.kind === "flow");

  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const activeOutgoing = activeNode ? graph.edges.filter((e) => e.from === activeNode.id) : [];
  const activeIncoming = activeNode ? graph.edges.filter((e) => e.to === activeNode.id) : [];
  const connectedIds = new Set<string>([
    ...activeOutgoing.map((e) => e.to),
    ...activeIncoming.map((e) => e.from),
  ]);

  if (!entryNode || !activeNode) return null;

  const isDark = palette.mode === "dark";
  const cardRadius = `${preset.tokens.cardRadiusPx}px`;
  const primaryContrastText = isDark ? "#0b0f17" : "#ffffff";
  const navPatternLabel = localizedNavPattern(productKind, 1 + primaryNodes.length, lang);

  function renderNodeCard(node: SitemapNode, compact = false) {
    const isSelected = node.id === activeNode!.id;
    const isConnected = connectedIds.has(node.id);
    const isEntry = node.tier === "entry";

    return (
      <button
        key={node.id}
        type="button"
        onClick={() => setSelectedId(node.id)}
        aria-pressed={isSelected}
        className="group relative flex w-full flex-col gap-1.5 text-start transition"
        style={{
          backgroundColor: palette.card,
          color: palette.text,
          borderRadius: cardRadius,
          border: `1.5px solid ${isSelected ? palette.primary : isConnected ? palette.accent : palette.border}`,
          padding: compact ? "10px 12px" : "12px 14px",
          boxShadow: isSelected
            ? `0 0 0 3px ${palette.primary}33`
            : isDark
              ? "0 6px 18px rgba(0,0,0,0.35)"
              : "0 2px 8px rgba(15,23,42,0.05)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
            style={{
              backgroundColor: isEntry ? palette.primary : palette.mutedSurface,
              color: isEntry ? primaryContrastText : palette.mutedText,
            }}
          >
            {isEntry && <Icon name="sparkles" size={10} />}
            {tierLabel(node.tier, lang)}
          </span>
          <span
            dir="ltr"
            className="truncate rounded px-1.5 py-0.5 font-mono text-[10px]"
            style={{
              backgroundColor: palette.mutedSurface,
              color: palette.mutedText,
            }}
          >
            {node.route}
          </span>
        </div>

        <div className="text-xs font-bold leading-5 sm:text-sm">{node.name}</div>
        <p
          className="line-clamp-2 text-[11px] leading-5"
          style={{ color: palette.mutedText }}
        >
          {node.purpose}
        </p>

        <div
          className="mt-0.5 flex flex-wrap items-center justify-between gap-1 pt-1 text-[10px]"
          style={{ borderTop: `1px solid ${palette.border}`, color: palette.mutedText }}
        >
          <span>
            {node.elements.length > 0
              ? pickLang(
                  lang,
                  `${formatLocalizedNumber(node.elements.length, lang)} المان کلیدی`,
                  `${formatLocalizedNumber(node.elements.length, lang)} عنصر رئيسي`,
                  `${formatLocalizedNumber(node.elements.length, lang)} key elements`,
                )
              : pickLang(lang, "ساختار پایه", "هيكل أساسي", "Base layout")}
          </span>
          {isConnected && !isSelected && (
            <span className="font-semibold" style={{ color: palette.accent }}>
              {pickLang(lang, "متصل", "مرتبط", "Connected")}
            </span>
          )}
        </div>
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-bold text-fg">
            <Icon name="layers" size={16} className="text-primary" />
            {pickLang(
              lang,
              "نقشهٔ ناوبری و ارتباط صفحات (Sitemap)",
              "خريطة التنقل وترابط الصفحات (Sitemap)",
              "Navigation Map & Screen Flows (Sitemap)",
            )}
          </h4>
          <p className="mt-0.5 text-xs text-muted">
            {pickLang(
              lang,
              "روی هر صفحه کلیک کنید تا مسیر دسترسی، المان‌ها و ارتباط آن با سایر صفحات را ببینید.",
              "انقر على أي صفحة لعرض مسارها وعناصرها وعلاقتها ببقية الصفحات.",
              "Click any screen to inspect its route, UI elements, and connections to other screens.",
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="badge">{navPatternLabel}</span>
          <span className="badge">
            {pickLang(
              lang,
              `${formatLocalizedNumber(graph.nodes.length, lang)} صفحه`,
              `${formatLocalizedNumber(graph.nodes.length, lang)} صفحات`,
              `${formatLocalizedNumber(graph.nodes.length, lang)} screens`,
            )}
          </span>
          {graph.edges.length > 0 && (
            <span className="badge">
              {pickLang(
                lang,
                `${formatLocalizedNumber(graph.edges.length, lang)} ارتباط`,
                `${formatLocalizedNumber(graph.edges.length, lang)} روابط`,
                `${formatLocalizedNumber(graph.edges.length, lang)} links`,
              )}
            </span>
          )}
        </div>
      </div>

      {/* Live-themed visual canvas reflecting the selected Design Style Preset */}
      <div
        className="overflow-hidden border p-4 transition-colors sm:p-5"
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          borderRadius: cardRadius,
        }}
      >
        {/* Mini preview header bar */}
        <div
          className="mb-4 flex flex-wrap items-center justify-between gap-2 pb-3 text-[11px]"
          style={{ borderBottom: `1px solid ${palette.border}`, color: palette.mutedText }}
        >
          <div className="flex items-center gap-2">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ backgroundColor: palette.primary }}
            />
            <span className="font-bold" style={{ color: palette.text }}>
              {spec.appName}
            </span>
            <span>·</span>
            <span>
              {pickLang(
                lang,
                `سبک ${localizedPresetLabel(preset, lang)}`,
                `نمط ${localizedPresetLabel(preset, lang)}`,
                `${localizedPresetLabel(preset, lang)} style`,
              )}
            </span>
          </div>
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
            style={{ backgroundColor: palette.mutedSurface, color: palette.mutedText }}
          >
            {productKind === "app"
              ? pickLang(lang, "اپلیکیشن موبایل", "تطبيق جوال", "Mobile App")
              : pickLang(lang, "وب‌سایت واکنش‌گرا", "موقع ويب متجاوب", "Responsive Website")}
          </span>
        </div>

        {/* Tier 1: Entry / Root Node */}
        <div className="mx-auto max-w-sm">{renderNodeCard(entryNode)}</div>

        {/* Connector Stem to Primary Navigation Level */}
        {primaryNodes.length > 0 && (
          <>
            <div className="flex flex-col items-center" aria-hidden="true">
              <div className="h-5 w-0.5" style={{ backgroundColor: palette.primary }} />
              {primaryNodes.length > 1 && (
                <div
                  className="h-0.5 w-3/4 max-w-2xl"
                  style={{ backgroundColor: palette.border }}
                />
              )}
            </div>

            {/* Tier 2: Primary Navigation Nodes */}
            <div
              className={`grid gap-3 ${
                primaryNodes.length === 1
                  ? "mx-auto max-w-sm grid-cols-1"
                  : primaryNodes.length === 2
                    ? "mx-auto max-w-2xl sm:grid-cols-2"
                    : "sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {primaryNodes.map((node) => (
                <div key={node.id} className="flex flex-col items-center">
                  <div
                    className="h-3 w-0.5"
                    style={{ backgroundColor: palette.border }}
                    aria-hidden="true"
                  />
                  {renderNodeCard(node, true)}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Tier 3: Secondary / Detail Screens */}
        {secondaryNodes.length > 0 && (
          <div className="mt-4 pt-3" style={{ borderTop: `1px dashed ${palette.border}` }}>
            <div
              className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold"
              style={{ color: palette.mutedText }}
            >
              <Icon name="git-branch" size={13} />
              {pickLang(
                lang,
                "صفحات تکمیلی و مسیرهای داخلی",
                "الصفحات الفرعية والمسارات الداخلية",
                "Secondary Screens & Internal Routes",
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {secondaryNodes.map((node) => renderNodeCard(node, true))}
            </div>
          </div>
        )}

        {/* Detected Cross-Screen User Flows */}
        {flowEdges.length > 0 && (
          <div className="mt-4 pt-3" style={{ borderTop: `1px solid ${palette.border}` }}>
            <div
              className="mb-2 text-[11px] font-semibold"
              style={{ color: palette.mutedText }}
            >
              {pickLang(
                lang,
                "مسیرهای حرکت کاربر بین صفحات:",
                "مسارات تنقّل المستخدم بين الصفحات:",
                "User flows between screens:",
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {flowEdges.slice(0, 6).map((edge) => {
                const fromNode = nodeMap.get(edge.from);
                const toNode = nodeMap.get(edge.to);
                if (!fromNode || !toNode) return null;
                return (
                  <span
                    key={`${edge.from}-${edge.to}`}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                    style={{
                      backgroundColor: palette.mutedSurface,
                      color: palette.text,
                      border: `1px solid ${palette.border}`,
                    }}
                  >
                    <span className="font-medium">{fromNode.name}</span>
                    <Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={11} className="opacity-70" />
                    <span className="font-semibold" style={{ color: palette.primary }}>
                      {toNode.name}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Selected Screen Inspector */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-fg">{activeNode.name}</span>
            <span dir="ltr" className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-muted ring-1 ring-line">
              {activeNode.route}
            </span>
            <span className="badge">{tierLabel(activeNode.tier, lang)}</span>
          </div>
          {onMakeEntry && activeNode.index !== 0 && (
            <button
              type="button"
              className="btn-secondary btn-sm !text-[11px]"
              disabled={disabled}
              onClick={() => {
                onMakeEntry(activeNode.index);
                setSelectedId("screen-0");
              }}
            >
              <Icon name="sparkles" size={12} />
              {pickLang(lang, "تنظیم به عنوان صفحهٔ شروع", "تعيين كصفحة بداية", "Set as entry screen")}
            </button>
          )}
        </div>

        <p className="leading-6 text-fg-2">{activeNode.purpose}</p>

        {activeNode.elements.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {activeNode.elements.slice(0, 10).map((element, index) => (
              <span
                key={`${element}-${index}`}
                className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-fg-2 ring-1 ring-line"
              >
                {element}
              </span>
            ))}
          </div>
        )}

        {(activeOutgoing.length > 0 || activeIncoming.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-[11px] text-muted">
            {activeOutgoing.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span>{pickLang(lang, "دسترسی به:", "ينتقل إلى:", "Links to:")}</span>
                {activeOutgoing.map((edge) => {
                  const target = nodeMap.get(edge.to);
                  if (!target) return null;
                  return (
                    <button
                      key={`out-${edge.to}`}
                      type="button"
                      onClick={() => setSelectedId(target.id)}
                      className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-fg-2 transition hover:border-primary-line hover:text-fg"
                    >
                      {target.name}
                    </button>
                  );
                })}
              </div>
            )}
            {activeIncoming.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span>{pickLang(lang, "ورودی از:", "قادم من:", "Linked from:")}</span>
                {activeIncoming.map((edge) => {
                  const source = nodeMap.get(edge.from);
                  if (!source) return null;
                  return (
                    <button
                      key={`in-${edge.from}`}
                      type="button"
                      onClick={() => setSelectedId(source.id)}
                      className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-fg-2 transition hover:border-primary-line hover:text-fg"
                    >
                      {source.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
