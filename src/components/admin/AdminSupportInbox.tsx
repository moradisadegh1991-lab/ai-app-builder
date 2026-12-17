"use client";

import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import { formatLocalizedDate, pickLang } from "@/lib/i18n";
import type { SupportTicket } from "@/lib/platform/shared";

export function AdminSupportInbox() {
  const { lang } = useLanguage();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [filter, setFilter] = useState<"all" | "open" | "answered" | "closed">("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/support", { cache: "no-store" });
      const data = (await res.json()) as { tickets?: SupportTicket[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "بارگذاری تیکت‌ها ناموفق بود.");
      setTickets(data.tickets ?? []);
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  async function sendReply(ticketId: string, status: "answered" | "closed") {
    const reply = (drafts[ticketId] ?? "").trim();
    if (!reply && status === "answered") return;
    setBusyId(ticketId);
    setNotice(null);
    try {
      const res = await fetch("/api/support", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticketId, reply: reply || "تیکت بسته شد.", status }),
      });
      const json = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !json.ticket) throw new Error(json.error ?? "ثبت پاسخ ناموفق بود.");
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? json.ticket! : t)));
      setDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      setNotice({
        ok: true,
        text: pickLang(lang, "پاسخ پشتیبان ثبت شد.", "تم إرسال رد الدعم.", "Support reply saved."),
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  const filtered = filter === "all" ? tickets : tickets.filter((t) => t.status === filter);
  const openCount = tickets.filter((t) => t.status === "open").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="segmented" role="tablist">
          {(
            [
              ["all", pickLang(lang, `همه (${tickets.length})`, `الكل (${tickets.length})`, `All (${tickets.length})`)],
              ["open", pickLang(lang, `باز (${openCount})`, `مفتوحة (${openCount})`, `Open (${openCount})`)],
              ["answered", pickLang(lang, "پاسخ‌داده‌شده", "تم الرد", "Answered")],
              ["closed", pickLang(lang, "بسته", "مغلقة", "Closed")],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                filter === id ? "bg-surface text-fg shadow-xs" : "text-muted hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button type="button" onClick={() => void loadTickets()} className="btn-secondary btn-sm">
          <Icon name="refresh" size={14} />
          {pickLang(lang, "بروزرسانی صندوق", "تحديث الصندوق", "Refresh Inbox")}
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
            notice.ok
              ? "border-success-line bg-success-soft text-success-fg"
              : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading ? (
        <div className="panel p-6 text-sm text-muted">
          {pickLang(lang, "در حال دریافت تیکت‌ها…", "جارٍ تحميل التذاكر…", "Loading tickets…")}
        </div>
      ) : filtered.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-muted">
          {pickLang(lang, "تیکتی در این وضعیت وجود ندارد.", "لا توجد تذاكر في هذه الحالة.", "No tickets match this filter.")}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((t) => (
            <article key={t.id} className="panel space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-fg" dir="ltr">{t.email}</span>
                  <span className="badge">{t.stage}</span>
                  <span className="text-muted">{formatLocalizedDate(t.createdAt, lang)}</span>
                </div>
                <span
                  className={`badge ${
                    t.status === "answered"
                      ? "badge-success"
                      : t.status === "closed"
                        ? ""
                        : "badge-info"
                  }`}
                >
                  {t.status === "answered"
                    ? pickLang(lang, "پاسخ‌داده‌شده", "تم الرد", "Answered")
                    : t.status === "closed"
                      ? pickLang(lang, "بسته", "مغلقة", "Closed")
                      : pickLang(lang, "در انتظار پاسخ", "بانتظار الرد", "Open")}
                </span>
              </div>

              <p className="rounded-xl bg-surface-2 p-3 text-sm leading-7 text-fg">{t.message}</p>

              {t.reply && (
                <div className="rounded-xl border border-success-line bg-success-soft/50 p-3 text-xs leading-6 text-success-fg">
                  <strong>{pickLang(lang, "پاسخ ثبت‌شده:", "الرد المسجل:", "Saved reply:")}</strong> {t.reply}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <textarea
                  rows={2}
                  className="input flex-1 text-xs"
                  placeholder={pickLang(lang, "پاسخ رسمی پشتیبان را بنویسید…", "اكتب رد الدعم الفني…", "Write official support reply…")}
                  value={drafts[t.id] ?? ""}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                />
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={busyId === t.id || !(drafts[t.id] ?? "").trim()}
                    onClick={() => void sendReply(t.id, "answered")}
                    className="btn-primary btn-sm"
                  >
                    <Icon name="check" size={13} />
                    {pickLang(lang, "ارسال پاسخ", "إرسال الرد", "Send Reply")}
                  </button>
                  {t.status !== "closed" && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => void sendReply(t.id, "closed")}
                      className="btn-secondary btn-sm"
                    >
                      {pickLang(lang, "بستن", "إغلاق", "Close")}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
