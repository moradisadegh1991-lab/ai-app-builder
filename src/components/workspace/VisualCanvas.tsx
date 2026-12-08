import { createElement, type CSSProperties, type ReactNode } from "react";
import { pickLang, type AppLanguage } from "@/lib/i18n";
import type { VisualComponent, VisualProject } from "@/lib/visual/schema";

/** Only trusted components render data; arbitrary user code and HTML are never evaluated. */
function renderNode(node: VisualComponent, lang: AppLanguage, selectedId?: string): ReactNode {
  if (node.style.visible === false) return null;
  const st: CSSProperties = {
    color: node.style.color, backgroundColor: node.style.background,
    fontSize: node.style.fontSize, padding: node.style.padding, margin: node.style.margin,
    borderRadius: node.style.radius,
    width: node.style.width === "full" ? "100%" : node.style.width === "half" ? "50%" : undefined,
    textAlign: node.style.align,
    outline: node.id === selectedId ? "2px solid #0f766e" : undefined,
    outlineOffset: node.id === selectedId ? "2px" : undefined,
    ...(node.type === "stack" ? { display: "flex", flexDirection: "column" } : {}),
    ...(node.type === "grid" ? { display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))" } : {}),
  };
  const attr = { key: node.id, style: st, "data-visual-id": node.id };
  const children = node.children.map(child => renderNode(child, lang, selectedId));
  const imageLabel = pickLang(lang, "تصویر", "صورة", "Image");
  switch (node.type) {
    case "text": return createElement("p", attr, node.props.text);
    case "heading": return createElement("h2", attr, node.props.text);
    case "button": return createElement("button", { ...attr, type: "button", disabled: true }, node.props.text);
    // Asset delivery is intentionally pending authorization; never dereference an untrusted URL.
    case "image": return createElement("div", { ...attr, role: "img", "aria-label": node.props.alt || imageLabel }, imageLabel);
    case "divider": return createElement("hr", attr);
    case "card": return createElement("article", attr, ...children);
    default: return createElement("div", attr, ...children);
  }
}
export function VisualCanvas({
  project,
  pageId,
  selectedId,
  lang = "fa",
}: {
  project: VisualProject;
  pageId: string;
  selectedId?: string;
  lang?: AppLanguage;
}) {
  const page = project.pages.find((p) => p.id === pageId);
  if (!page) {
    return (
      <p role="status">
        {pickLang(lang, "صفحه پیدا نشد.", "الصفحة غير موجودة.", "Page not found.")}
      </p>
    );
  }
  return (
    <div
      dir={project.designTokens.direction}
      style={{ color: project.designTokens.primary, backgroundColor: project.designTokens.background }}
      aria-label={pickLang(lang, `پیش‌نمایش ${page.title}`, `معاينة ${page.title}`, `Preview of ${page.title}`)}
    >
      {page.components.map(node => renderNode(node, lang, selectedId))}
    </div>
  );
}
