"use client";

import { useRef, useState } from "react";
import type { Attachment } from "@/lib/attachments";
import { MAX_IMAGES, MAX_TEXT_FILES } from "@/lib/attachments";
import { ATTACHMENT_ACCEPT } from "@/lib/attachments-client";
import { formatLocalizedNumber, pickLang } from "@/lib/i18n";
import { useLanguage } from "./LanguageProvider";
import { Icon } from "./ui/Icon";

/** Reference images and text files next to the idea: pick, drag and drop (pasting is handled by the idea box). */
export function AttachmentPicker({
  value,
  onAdd,
  onRemove,
  working,
  errors,
  disabled,
}: {
  value: Attachment[];
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
  working: boolean;
  errors: string[];
  disabled?: boolean;
}) {
  const { lang } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const images = value.filter((item) => item.kind === "image").length;
  const texts = value.length - images;

  return (
    <div
      className={`rounded-xl border border-dashed p-3 text-xs transition ${
        dragging ? "border-primary bg-primary-soft" : "border-line-strong bg-surface-2"
      }`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) onAdd(Array.from(event.dataTransfer.files));
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Icon name="paperclip" size={15} />
            {pickLang(
              lang,
              "پیوست تصویر یا فایل (اختیاری)",
              "إرفاق صورة أو ملف (اختياري)",
              "Attach images or files (optional)",
            )}
          </div>
          <div className="mt-1 leading-6 text-muted">
            {pickLang(
              lang,
              `اسکرین‌شات، طرح دستی، لوگو یا فایل متنی (txt، md، csv، json…) را بکشید و رها کنید، انتخاب کنید یا تصویر را در کادر ایده Paste کنید. تا ${formatLocalizedNumber(MAX_IMAGES, lang)} تصویر و ${formatLocalizedNumber(MAX_TEXT_FILES, lang)} فایل متنی.`,
              `اسحب وأفلت لقطة شاشة أو رسماً أولياً أو شعاراً أو ملفاً نصياً (txt، md، csv، json…)، أو اختر ملفاً، أو الصق الصورة مباشرةً في حقل الفكرة. حتى ${formatLocalizedNumber(MAX_IMAGES, lang)} صور و${formatLocalizedNumber(MAX_TEXT_FILES, lang)} ملفات نصية.`,
              `Drag & drop screenshots, sketches, logos, or text files (txt, md, csv, json…), browse files, or paste images directly into the idea box. Up to ${formatLocalizedNumber(MAX_IMAGES, lang)} images and ${formatLocalizedNumber(MAX_TEXT_FILES, lang)} text files.`,
            )}
          </div>
        </div>
        <button type="button" className="btn-secondary btn-sm" disabled={disabled || working} onClick={() => input.current?.click()}>
          {working ? <span className="spinner" aria-hidden="true" /> : <Icon name="upload" size={15} />}
          {working
            ? pickLang(lang, "در حال آماده‌سازی…", "جارٍ التجهيز…", "Preparing…")
            : pickLang(lang, "انتخاب فایل", "اختيار ملف", "Choose files")}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={ATTACHMENT_ACCEPT}
          onChange={(event) => {
            onAdd(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>

      {value.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {value.map((item, index) => (
            <li
              key={`${item.name}-${index}`}
              className="flex max-w-full items-center gap-2 rounded-xl border border-line bg-surface p-1.5 pe-2"
            >
              {item.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`data:${item.mime};base64,${item.data}`} alt="" className="size-10 rounded-lg object-cover" />
              ) : (
                <span className="grid size-10 place-items-center rounded-lg bg-surface-3 text-muted" aria-hidden="true">
                  <Icon name="file" size={18} />
                </span>
              )}
              <span className="max-w-40 truncate" dir="auto" title={item.name}>
                {item.name}
              </span>
              <button
                type="button"
                aria-label={pickLang(lang, `حذف ${item.name}`, `حذف ${item.name}`, `Remove ${item.name}`)}
                className="rounded-full px-1.5 text-faint hover:bg-surface-3 hover:text-danger-fg"
                onClick={() => onRemove(index)}
              >
                <Icon name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {value.length > 0 && (
        <p className="mt-2 text-[11px] text-muted">
          {pickLang(
            lang,
            `${formatLocalizedNumber(images, lang)} تصویر · ${formatLocalizedNumber(texts, lang)} فایل متنی. تصویرها برای ارسال کوچک می‌شوند و فقط هنگام نوشتن نیازمندی‌ها به مدل داده می‌شوند.`,
            `${formatLocalizedNumber(images, lang)} صورة · ${formatLocalizedNumber(texts, lang)} ملف نصي. يتم تصغير الصور تلقائياً وإرسالها للنموذج فقط عند صياغة المتطلبات.`,
            `${formatLocalizedNumber(images, lang)} ${images === 1 ? "image" : "images"} · ${formatLocalizedNumber(texts, lang)} ${texts === 1 ? "text file" : "text files"}. Images are automatically resized and only sent to the model when drafting specifications.`,
          )}
        </p>
      )}

      {errors.length > 0 && (
        <ul className="mt-2 space-y-1 text-[11px] text-danger-fg" role="alert">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
