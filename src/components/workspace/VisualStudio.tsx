"use client";
import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { VisualCanvas } from "./VisualCanvas";
import { api } from "../api";
import { createVisualTemplate, VISUAL_TEMPLATE_LABELS, type VisualTemplateId } from "@/lib/visual/templates";
import type { VisualComponent, VisualProject } from "@/lib/visual/schema";
import { editHistory, redoHistory, undoHistory, type History } from "@/lib/visual/history";
import { addPage, renamePage, removePage, movePage, addComponent, moveComponent, removeComponent, type AddableComponent } from "@/lib/visual/operations";

function templateButtonLabel(tpl: VisualTemplateId, lang: AppLanguage): string {
  switch (tpl) {
    case "daily":
      return pickLang(lang, "قالب گزارش روزانه", "قالب التقرير اليومي", "Daily Report Template");
    case "maintenance":
      return pickLang(lang, "قالب تعمیرات", "قالب الصيانة", "Maintenance Template");
    case "appointment":
      return pickLang(lang, "قالب نوبت‌دهی", "قالب حجز المواعيد", "Booking Template");
    case "store":
      return pickLang(lang, "قالب فروشگاه آنلاین", "قالب المتجر الإلكتروني", "Online Store Template");
    case "crm":
      return pickLang(lang, "قالب باشگاه مشتریان", "قالب نادي العملاء و CRM", "CRM & Loyalty Template");
  }
}

function componentTypeLabel(type: VisualComponent["type"], lang: AppLanguage): string {
  switch (type) {
    case "heading":
      return pickLang(lang, "عنوان", "عنوان", "Heading");
    case "text":
      return pickLang(lang, "متن", "نص", "Text");
    case "button":
      return pickLang(lang, "دکمه", "زر", "Button");
    case "card":
      return pickLang(lang, "کارت", "بطاقة", "Card");
    case "container":
      return pickLang(lang, "ظرف", "حاوية", "Container");
    case "stack":
      return pickLang(lang, "ستون", "عمود", "Stack");
    case "grid":
      return pickLang(lang, "شبکه", "شبكة", "Grid");
    case "divider":
      return pickLang(lang, "جداکننده", "فاصل", "Divider");
    case "image":
      return pickLang(lang, "تصویر", "صورة", "Image");
  }
}

/** Early data-only draft editor: no AI, code generation, or real backend features. */
export function VisualStudio({ base, canCreate }: { base: string; canCreate: boolean }) {
  const { lang } = useLanguage();
  const [draft, setDraft] = useState<VisualProject | null>(null);
  const [past, setPast] = useState<VisualProject[]>([]), [future, setFuture] = useState<VisualProject[]>([]);
  const [pageId, setPageId] = useState(""), [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [dirty, setDirty] = useState(false), [device, setDevice] = useState<"mobile" | "tablet" | "desktop">("mobile");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setDraft(null); setPageId(""); setSelected(""); setPast([]); setFuture([]); setDirty(false); setError("");
    api<{ document: VisualProject | null }>(`${base}/visual`, { signal: controller.signal }).then(({ document }) => {
      if (controller.signal.aborted) return;
      setDraft(document); setPageId(document?.pages[0]?.id ?? "");
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError(
          pickLang(
            lang,
            "بارگذاری ویرایشگر ممکن نشد؛ صفحه را دوباره باز کنید.",
            "تعذّر تحميل المحرر؛ يرجى إعادة فتح الصفحة.",
            "Could not load the visual editor; please reload the page.",
          ),
        );
      }
    })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [base, lang]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const page = useMemo(() => draft?.pages.find((item) => item.id === pageId), [draft, pageId]);
  const node = page?.components.find((item) => item.id === selected);
  const create = (kind: VisualTemplateId) => {
    const value = createVisualTemplate(kind, () => crypto.randomUUID());
    setDraft(value); setPageId(value.pages[0]!.id); setSelected(""); setPast([]); setFuture([]); setDirty(true); setError("");
  };
  const changeDocument = (change: (doc: VisualProject) => VisualProject) => {
    if (!draft || saving) return false;
    try {
      const next = change(draft);
      if (next === draft) return false;
      const result = editHistory({ past, present: draft, future }, next);
      setPast(result.past); setDraft(result.present); setFuture(result.future); setDirty(true); setError(""); return true;
    } catch {
      setError(
        pickLang(
          lang,
          "این تغییر با محدودیت‌های ویرایشگر سازگار نیست.",
          "هذا التغيير غير متوافق مع قيود المحرر.",
          "This change is outside the editor's allowed constraints.",
        ),
      );
      return false;
    }
  };
  const updateNode = (change: (target: VisualComponent) => void) => {
    if (!draft || !node || saving) return;
    const next = structuredClone(draft), target = next.pages.find(p => p.id === pageId)?.components.find(c => c.id === selected);
    if (!target) return;
    change(target);
    const result = editHistory({ past, present: draft, future }, next);
    setPast(result.past); setDraft(result.present); setFuture(result.future); setDirty(true);
  };
  const update = (value: string) => updateNode(target => { target.props.text = value.slice(0, 2000); });
  const numberStyle = (key: "fontSize" | "padding" | "margin" | "radius", value: string) => {
    if (value === "") return;
    const n = Number(value), min = key === "fontSize" ? 10 : 0, max = key === "radius" ? 64 : 96;
    if (Number.isInteger(n) && n >= min && n <= max) updateNode(target => { target.style[key] = n; });
  };
  const applyHistory = (transition: (history: History<VisualProject>) => History<VisualProject>) => {
    if (!draft || saving) return;
    const result = transition({ past, present: draft, future });
    setPast(result.past); setDraft(result.present); setFuture(result.future); setDirty(true);
    if (!result.present.pages.some(p => p.id === pageId)) { setPageId(result.present.pages[0]!.id); setSelected(""); }
  };
  const undo = () => applyHistory(undoHistory);
  const redo = () => applyHistory(redoHistory);
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true); setError("");
    try {
      const result = await api<{ document: VisualProject }>(`${base}/visual`, { method: "PUT", body: JSON.stringify(draft) });
      setDraft(result.document); setPast([]); setFuture([]); setDirty(false);
    } catch {
      setError(
        pickLang(
          lang,
          "ذخیره انجام نشد؛ ممکن است نسخه در جای دیگری تغییر کرده باشد. پیش از بارگذاری مجدد متن خود را نگه دارید.",
          "تعذّر الحفظ؛ ربما تم تعديل المسوّدة في مكان آخر. احتفظ بنصوصك قبل إعادة التحميل.",
          "Could not save; the draft may have been modified elsewhere. Copy your text before reloading.",
        ),
      );
    }
    finally { setSaving(false); }
  };
  const download = async () => {
    if (!draft || dirty || saving) return;
    setSaving(true); setError("");
    try {
      const { file, revision } = await api<{ file: { path: string; content: string }; revision: number }>(`${base}/visual/export`);
      if (revision !== draft.revision || file.path !== "src/App.tsx") throw new Error("stale revision");
      const url = URL.createObjectURL(new Blob([file.content], { type: "text/plain;charset=utf-8" }));
      try { const anchor = document.createElement("a"); anchor.href = url; anchor.download = "App.tsx"; anchor.click(); }
      finally { URL.revokeObjectURL(url); }
    } catch {
      setError(
        pickLang(
          lang,
          "خروجی آماده نشد؛ پیش‌نویس را ذخیره و دوباره تلاش کنید.",
          "تعذّر تجهيز التصدير؛ احفظ المسوّدة وحاول مجدداً.",
          "Export failed; save the draft first and try again.",
        ),
      );
    }
    finally { setSaving(false); }
  };

  const addableComponents: [AddableComponent, string][] = [
    ["text", pickLang(lang, "متن", "نص", "Text")],
    ["heading", pickLang(lang, "عنوان", "عنوان", "Heading")],
    ["button", pickLang(lang, "دکمه نمونه", "زر تجريبي", "Sample Button")],
    ["card", pickLang(lang, "کارت", "بطاقة", "Card")],
    ["container", pickLang(lang, "ظرف", "حاوية", "Container")],
    ["stack", pickLang(lang, "ستون", "عمود", "Stack")],
    ["grid", pickLang(lang, "شبکه", "شبكة", "Grid")],
    ["divider", pickLang(lang, "جداکننده", "فاصل", "Divider")],
  ];

  const styleSliders = [
    ["fontSize", pickLang(lang, "اندازه متن", "حجم النص", "Font size"), 10, 96],
    ["padding", pickLang(lang, "فاصله داخلی", "الحشوة الداخلية", "Padding"), 0, 96],
    ["margin", pickLang(lang, "فاصله بیرونی", "الهامش الخارجي", "Margin"), 0, 96],
    ["radius", pickLang(lang, "گردی گوشه", "استدارة الزوايا", "Border radius"), 0, 64],
  ] as const;

  return <section className="panel p-5 mt-4" aria-label={pickLang(lang, "پیش‌نویس ویرایشگر بصری", "مسوّدة المحرر البصري", "Visual Draft Editor")}>
    <h2 className="font-bold">{pickLang(lang, "پیش‌نویس ویرایشگر بصری", "مسوّدة المحرر البصري", "Visual Draft Editor")}</h2>
    <p className="text-sm text-muted mt-2">
      {pickLang(
        lang,
        "ویرایش و پیش‌نمایش بدون AI است. داده‌ها نمونه‌اند؛ فرم‌ها و ساخت خروجی از این ویرایشگر هنوز فعال نیستند.",
        "التحرير والمعاينة هنا بدون ذكاء اصطناعي. البيانات تجريبية، والنماذج وبناء المخرجات من هذا المحرر غير مفعّلة بعد.",
        "Editing and previewing here run without AI. Data is sample-only; live forms and full app builds from this editor are not yet active.",
      )}
    </p>
    {loading ? (
      <p role="status">{pickLang(lang, "در حال بارگذاری…", "جارٍ التحميل…", "Loading…")}</p>
    ) : error && !draft ? (
      <p role="alert">{error}</p>
    ) : !draft && !canCreate ? (
      <p className="mt-3 text-sm text-muted">
        {pickLang(
          lang,
          "این پروژه دارای کد تولیدشده است؛ ویرایش فعلی آن در بخش کد ادامه دارد.",
          "يحتوي هذا المشروع على كود مُنشأ؛ يمكنك متابعة تعديله في قسم الكود.",
          "This project already has generated code; continue editing it in the Code section.",
        )}
      </p>
    ) : !draft ? <div className="flex flex-wrap gap-2 mt-4">
      {(Object.keys(VISUAL_TEMPLATE_LABELS) as VisualTemplateId[]).map((tpl) => (
        <button type="button" key={tpl} className="btn-secondary" onClick={() => create(tpl)}>
          {templateButtonLabel(tpl, lang)}
        </button>
      ))}
    </div> : <>
      <div className="flex flex-wrap gap-2 mt-4">{draft.pages.map(p => <button type="button" key={p.id} className="btn-secondary" aria-pressed={pageId === p.id} onClick={() => { setPageId(p.id); setSelected(""); }}>{p.title}</button>)}</div>
      {page && <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          {pickLang(lang, "نام صفحه", "اسم الصفحة", "Page title")}
          <input key={`${page.id}:${page.title}`} className="input mt-1" maxLength={100} defaultValue={page.title} disabled={saving} onBlur={e => { const title = e.target.value.trim(); if (title === page.title) return; if (!title || !changeDocument(doc => renamePage(doc, page.id, title))) e.target.value = page.title; }} />
        </label>
        <button type="button" className="btn-secondary" disabled={saving || draft.pages.length >= 30} onClick={() => { const id = crypto.randomUUID(); if (changeDocument(doc => addPage(doc, id))) { setPageId(id); setSelected(""); } }}>
          {pickLang(lang, "افزودن صفحه", "إضافة صفحة", "Add page")}
        </button>
        <button type="button" className="btn-secondary" disabled={saving || draft.pages[0]?.id === page.id} onClick={() => changeDocument(doc => movePage(doc, page.id, -1))}>
          {pickLang(lang, "صفحه قبلی", "تحريك للخلف", "Move earlier")}
        </button>
        <button type="button" className="btn-secondary" disabled={saving || draft.pages[draft.pages.length - 1]?.id === page.id} onClick={() => changeDocument(doc => movePage(doc, page.id, 1))}>
          {pickLang(lang, "صفحه بعدی", "تحريك للأمام", "Move later")}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={saving || draft.pages.length <= 1}
          onClick={() => {
            if (window.confirm(pickLang(lang, "این صفحه حذف شود؟", "هل تريد حذف هذه الصفحة؟", "Delete this page?"))) {
              const first = draft.pages.find(p => p.id !== page.id);
              if (first && changeDocument(doc => removePage(doc, page.id))) { setPageId(first.id); setSelected(""); }
            }
          }}
        >
          {pickLang(lang, "حذف صفحه", "حذف الصفحة", "Delete page")}
        </button>
      </div>}
      <label className="block text-sm mt-3">
        {pickLang(lang, "جهت نوشتار", "اتجاه الكتابة", "Text direction")}
        <select className="input mt-1" disabled={saving} value={draft.designTokens.direction} onChange={e => { const direction = e.target.value; if (direction === "rtl" || direction === "ltr") changeDocument(doc => ({ ...doc, designTokens: { ...doc.designTokens, direction } })); }}>
          <option value="rtl">{pickLang(lang, "راست به چپ", "من اليمين إلى اليسار (RTL)", "Right-to-Left (RTL)")}</option>
          <option value="ltr">{pickLang(lang, "چپ به راست", "من اليسار إلى اليمين (LTR)", "Left-to-Right (LTR)")}</option>
        </select>
      </label>
      <div className="flex flex-wrap gap-2 mt-3">
        {(["mobile", "tablet", "desktop"] as const).map(d => (
          <button type="button" className="btn-secondary" key={d} aria-pressed={device === d} onClick={() => setDevice(d)}>
            {d === "mobile"
              ? pickLang(lang, "موبایل", "جوال", "Mobile")
              : d === "tablet"
                ? pickLang(lang, "تبلت", "تابلت", "Tablet")
                : pickLang(lang, "دسکتاپ", "سطح المكتب", "Desktop")}
          </button>
        ))}
      </div>
      <div className="mt-3 overflow-auto"><div className="mx-auto border rounded-lg p-3" style={{ width: device === "mobile" ? 320 : device === "tablet" ? 768 : 1100 }} onClick={(event) => { const target = (event.target as HTMLElement).closest<HTMLElement>("[data-visual-id]"); if (target && page?.components.some(c => c.id === target.dataset.visualId)) setSelected(target.dataset.visualId ?? ""); }}><VisualCanvas project={draft} pageId={pageId} selectedId={selected} lang={lang} /></div></div>
      <div className="flex flex-wrap gap-2 mt-3">{page?.components.map(c => <button type="button" className="btn-secondary" key={c.id} aria-pressed={selected === c.id} onClick={() => setSelected(c.id)}>{componentTypeLabel(c.type, lang)}</button>)}</div>
      {page && <div className="mt-3 flex flex-wrap gap-2" aria-label={pickLang(lang, "افزودن المان", "إضافة عنصر", "Add component")}>
        {addableComponents.map(([type, label]) => <button type="button" className="btn-secondary" key={type} disabled={saving || page.components.length >= 50} onClick={() => { const id = crypto.randomUUID(); if (changeDocument(doc => addComponent(doc, page.id, id, type))) setSelected(id); }}>+ {label}</button>)}
      </div>}
      {node && page && <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={saving || page.components[0]?.id === node.id} onClick={() => changeDocument(doc => moveComponent(doc, page.id, node.id, -1))}>
          {pickLang(lang, "المان قبلی", "تحريك لأعلى", "Move up")}
        </button>
        <button type="button" className="btn-secondary" disabled={saving || page.components[page.components.length - 1]?.id === node.id} onClick={() => changeDocument(doc => moveComponent(doc, page.id, node.id, 1))}>
          {pickLang(lang, "المان بعدی", "تحريك لأسفل", "Move down")}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={saving}
          onClick={() => {
            if (window.confirm(pickLang(lang, "این المان حذف شود؟", "هل تريد حذف هذا العنصر؟", "Delete this component?")) && changeDocument(doc => removeComponent(doc, page.id, node.id))) setSelected("");
          }}
        >
          {pickLang(lang, "حذف المان", "حذف العنصر", "Delete component")}
        </button>
      </div>}
      {node && <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {["text", "heading", "button"].includes(node.type) && (
          <label className="block text-sm sm:col-span-2">
            {pickLang(lang, "متن المان انتخاب‌شده", "نص العنصر المحدّد", "Selected component text")}
            <input className="input mt-1" disabled={saving} value={node.props.text ?? ""} onChange={e => update(e.target.value)} maxLength={2000} />
          </label>
        )}
        <label className="block text-sm">
          {pickLang(lang, "رنگ متن", "لون النص", "Text color")}
          <input className="input mt-1" type="color" disabled={saving} value={node.style.color ?? draft.designTokens.primary} onChange={e => updateNode(target => { target.style.color = e.target.value; })} />
        </label>
        <label className="block text-sm">
          {pickLang(lang, "رنگ پس‌زمینه", "لون الخلفية", "Background color")}
          <input className="input mt-1" type="color" disabled={saving} value={node.style.background ?? draft.designTokens.background} onChange={e => updateNode(target => { target.style.background = e.target.value; })} />
        </label>
        {styleSliders.map(([key, label, min, max]) => (
          <label className="block text-sm" key={key}>
            {label} ({formatLocalizedNumber(node.style[key] ?? (key === "fontSize" ? 16 : 0), lang)})
            <input className="input mt-1" type="range" min={min} max={max} step={1} disabled={saving} value={node.style[key] ?? (key === "fontSize" ? 16 : 0)} onChange={e => numberStyle(key, e.target.value)} />
          </label>
        ))}
        <label className="block text-sm">
          {pickLang(lang, "عرض", "العرض", "Width")}
          <select className="input mt-1" disabled={saving} value={node.style.width ?? "auto"} onChange={e => { const value = e.target.value; if (value === "auto" || value === "full" || value === "half") updateNode(target => { target.style.width = value; }); }}>
            <option value="auto">{pickLang(lang, "خودکار", "تلقائي", "Auto")}</option>
            <option value="full">{pickLang(lang, "کامل", "كامل", "Full")}</option>
            <option value="half">{pickLang(lang, "نیمه", "نصف", "Half")}</option>
          </select>
        </label>
        <label className="block text-sm">
          {pickLang(lang, "تراز", "المحاذاة", "Alignment")}
          <select className="input mt-1" disabled={saving} value={node.style.align ?? "start"} onChange={e => { const value = e.target.value; if (value === "start" || value === "center" || value === "end") updateNode(target => { target.style.align = value; }); }}>
            <option value="start">{pickLang(lang, "ابتدا", "البداية", "Start")}</option>
            <option value="center">{pickLang(lang, "وسط", "الوسط", "Center")}</option>
            <option value="end">{pickLang(lang, "انتها", "النهاية", "End")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" disabled={saving} checked={node.style.visible !== false} onChange={e => updateNode(target => { target.style.visible = e.target.checked; })} />
          {pickLang(lang, "نمایش المان", "إظهار العنصر", "Show component")}
        </label>
      </div>}
      <div className="flex flex-wrap gap-2 mt-4">
        <button type="button" className="btn-secondary" disabled={!past.length || saving} onClick={undo}>
          {pickLang(lang, "بازگشت", "تراجع", "Undo")}
        </button>
        <button type="button" className="btn-secondary" disabled={!future.length || saving} onClick={redo}>
          {pickLang(lang, "انجام دوباره", "إعادة", "Redo")}
        </button>
        <button type="button" className="btn-primary" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? pickLang(lang, "در حال انجام…", "جارٍ الحفظ…", "Saving…") : pickLang(lang, "ذخیره پیش‌نویس", "حفظ المسوّدة", "Save draft")}
        </button>
        <button type="button" className="btn-secondary" disabled={dirty || saving || draft.revision < 1} onClick={() => void download()}>
          {pickLang(lang, "دریافت کد پیش‌نویس", "تنزيل كود المسوّدة", "Download draft code")}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger-fg">{error}</p>}
      {!error && !dirty && <p role="status" className="mt-2 text-sm text-muted">{pickLang(lang, "پیش‌نویس ذخیره شده است.", "تم حفظ المسوّدة.", "Draft is saved.")}</p>}
    </>}
  </section>;
}
