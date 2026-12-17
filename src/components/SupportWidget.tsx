"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatLocalizedDate, pickLang } from "@/lib/i18n";
import type { SupportTicket } from "@/lib/platform/shared";
import { useLanguage } from "./LanguageProvider";
import { Icon } from "./ui/Icon";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: { label: string; href: string }[];
  canEscalate?: boolean;
}

const UUID_PATH_RE = /^\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;

export function SupportWidget() {
  const { lang } = useLanguage();
  const pathname = usePathname() || "/";
  const projectMatch = UUID_PATH_RE.exec(pathname);
  const projectId = projectMatch?.[1];

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"assistant" | "tickets">("assistant");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoaded, setTicketsLoaded] = useState(false);
  const [ticketsSignedIn, setTicketsSignedIn] = useState(true);
  const [email, setEmail] = useState("");
  const [stage, setStage] = useState("general");
  const [ticketMessage, setTicketMessage] = useState("");
  const [ticketBusy, setTicketBusy] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const quickPrompts = [
    pickLang(lang, "دریافت ZIP و استقرار روی زیردامنه", "تصدير ZIP والاستضافة على نطاق فرعي", "ZIP export & subdomain hosting"),
    pickLang(lang, "ساخت APK و اتصال به بک‌اند", "بناء APK وربط الخادم", "Android APK & API wiring"),
    pickLang(lang, "تغییر ارز به تتر / شارژ کیف پول", "تغيير العملة إلى USDT / شحن المحفظة", "USDT currency & wallet top-up"),
    pickLang(lang, "اتصال دامنه اختصاصی", "ربط نطاق مخصّص", "Custom domain DNS setup"),
  ];

  const loadMyTickets = useCallback(async () => {
    try {
      const res = await fetch("/api/support", { cache: "no-store" });
      if (res.status === 401) {
        setTicketsSignedIn(false);
        setTicketsLoaded(true);
        return;
      }
      if (!res.ok) return;
      const json = (await res.json()) as { tickets?: SupportTicket[] };
      setTickets(json.tickets ?? []);
      setTicketsSignedIn(true);
      setTicketsLoaded(true);
    } catch {
      setTicketsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (open && tab === "tickets" && !ticketsLoaded) {
      void loadMyTickets();
    }
  }, [open, tab, ticketsLoaded, loadMyTickets]);

  async function askAssistant(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || chatBusy) return;
    setError(null);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput("");
    setChatBusy(true);

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "chat",
          message: trimmed,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          pagePath: pathname,
          projectId,
          language: lang,
        }),
      });
      const json = (await res.json()) as {
        reply?: string;
        suggestedActions?: { label: string; href: string }[];
        canEscalate?: boolean;
        error?: string;
      };
      if (!res.ok || !json.reply) {
        throw new Error(
          json.error ??
            pickLang(lang, "دریافت پاسخ دستیار هوشمند ناموفق بود.", "تعذر الحصول على رد المساعد.", "Failed to get assistant reply."),
        );
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: json.reply!,
          actions: json.suggestedActions ?? [],
          canEscalate: json.canEscalate,
        },
      ]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setChatBusy(false);
    }
  }

  function escalateToTicket(summarySeed?: string) {
    const recentTranscript = messages
      .slice(-4)
      .map((m) => `${m.role === "user" ? "کاربر" : "دستیار"}: ${m.content}`)
      .join("\n");
    const draft = (summarySeed || recentTranscript || chatInput).trim().slice(0, 1800);
    if (draft.length >= 5) {
      setTicketMessage(draft);
    }
    setStage(projectId ? `project:${projectId.slice(0, 8)}` : pathname.slice(0, 40) || "general");
    setTab("tickets");
  }

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (ticketBusy) return;
    setTicketBusy(true);
    setError(null);
    setSentNotice(null);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "ticket",
          email: email.trim() || undefined,
          stage,
          language: lang,
          message: ticketMessage,
        }),
      });
      const json = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !json.ticket) {
        throw new Error(json.error ?? pickLang(lang, "ثبت تیکت ناموفق بود.", "فشل إرسال التذكرة.", "Failed to submit ticket."));
      }
      setTicketMessage("");
      setTickets((prev) => [json.ticket!, ...prev]);
      setSentNotice(
        pickLang(
          lang,
          "تیکت شما ثبت شد و در صف بررسی تیم پشتیبانی قرار گرفت.",
          "تم تسجيل تذكرتك بنجاح وسيتم الرد عليها قريباً.",
          "Your support ticket has been submitted.",
        ),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTicketBusy(false);
    }
  }

  return (
    <div className="fixed bottom-5 end-5 z-50">
      {open && (
        <div className="glass-card animate-fade-up mb-3 flex w-[calc(100vw-2.25rem)] max-w-[26rem] flex-col overflow-hidden border border-primary-line/70 shadow-pop">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-gradient-to-l from-primary to-primary-hover px-4 py-3 text-primary-fg">
            <div className="flex items-center gap-2">
              <span className="ai-pulse-ring size-2 rounded-full bg-emerald-200" />
              <div>
                <div className="text-xs font-extrabold">
                  {pickLang(lang, "پشتیبانی هوشمند Idea2App", "الدعم الذكي المباشر", "Idea2App Smart Support")}
                </div>
                <div className="text-[10px] opacity-85">
                  {projectId
                    ? pickLang(lang, "متصل به زمینه پروژه فعلی", "متصل بسياق المشروع الحالي", "Project context active")
                    : pickLang(lang, "پاسخگوی فوری و ثبت تیکت رسمی", "مساعد فوري وتذاكر الدعم", "Instant assistant & official tickets")}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-primary-fg/80 transition hover:bg-black/15 hover:text-primary-fg"
              aria-label={pickLang(lang, "بستن پنجره پشتیبانی", "إغلاق الدعم", "Close support")}
            >
              <Icon name="x" size={16} />
            </button>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 border-b border-line bg-surface-2/80 p-1 text-xs font-bold" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "assistant"}
              onClick={() => setTab("assistant")}
              className={`rounded-lg py-1.5 transition ${
                tab === "assistant" ? "bg-surface text-fg shadow-xs" : "text-muted hover:text-fg"
              }`}
            >
              {pickLang(lang, "دستیار هوشمند", "المساعد الذكي", "Smart Assistant")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "tickets"}
              onClick={() => setTab("tickets")}
              className={`rounded-lg py-1.5 transition ${
                tab === "tickets" ? "bg-surface text-fg shadow-xs" : "text-muted hover:text-fg"
              }`}
            >
              {pickLang(lang, "تیکت‌های پشتیبانی", "تذاكر الدعم", "Support Tickets")}
            </button>
          </div>

          {error && (
            <div className="mx-3 mt-2.5 rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-[11px] font-semibold text-danger-fg">
              {error}
            </div>
          )}

          {tab === "assistant" ? (
            <div className="flex max-h-[26rem] flex-col">
              <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
                {messages.length === 0 ? (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-line bg-surface-2/80 p-3 leading-6 text-fg-2">
                      {pickLang(
                        lang,
                        "سؤال خود دربارهٔ ساخت پروژه، دریافت ZIP، استقرار روی زیردامنه، APK یا کیف پول را بپرسید تا راهنمایی دقیق دریافت کنید.",
                        "اسأل عن بناء المشروع، تصدير ZIP، الاستضافة، APK أو المحفظة للحصول على إرشاد فوري.",
                        "Ask about building projects, ZIP export, subdomain hosting, Android APK, or wallet settings.",
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {quickPrompts.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void askAssistant(q)}
                          className="rounded-xl border border-primary-line/70 bg-primary-soft/50 px-2.5 py-1.5 text-[11px] font-semibold text-primary-soft-fg transition hover:bg-primary-soft"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3 leading-6 ${
                        m.role === "user"
                          ? "ms-6 bg-primary text-primary-fg"
                          : "me-4 border border-line bg-surface-2/90 text-fg"
                      }`}
                    >
                      <p className="whitespace-pre-line">{m.content}</p>
                      {m.actions && m.actions.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {m.actions.map((act) => (
                            <Link
                              key={`${act.href}-${act.label}`}
                              href={act.href}
                              onClick={() => setOpen(false)}
                              className="inline-flex items-center gap-1 rounded-lg border border-primary-line bg-surface px-2.5 py-1 text-[11px] font-bold text-primary transition hover:bg-primary-soft"
                            >
                              {act.label}
                            </Link>
                          ))}
                        </div>
                      )}
                      {m.role === "assistant" && m.canEscalate && (
                        <button
                          type="button"
                          onClick={() => escalateToTicket()}
                          className="mt-2 block text-[11px] font-bold text-primary underline-offset-2 hover:underline"
                        >
                          {pickLang(lang, "ارجاع این گفتگو به پشتیبانی انسانی (ثبت تیکت)", "تصعيد كـ تذكرة دعم", "Escalate to support ticket")}
                        </button>
                      )}
                    </div>
                  ))
                )}
                {chatBusy && (
                  <div className="rounded-xl bg-surface-2 px-3 py-2 text-[11px] text-muted">
                    {pickLang(lang, "در حال تحلیل زمینه و آماده‌سازی پاسخ…", "جارٍ تجهيز الإجابة…", "Thinking…")}
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void askAssistant(chatInput);
                }}
                className="flex items-center gap-2 border-t border-line bg-surface/80 p-3"
              >
                <input
                  type="text"
                  className="input flex-1 !min-h-9 !py-1.5 text-xs"
                  placeholder={pickLang(lang, "پرسش خود را بنویسید…", "اكتب سؤالك هنا…", "Ask a question…")}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={1200}
                />
                <button
                  type="submit"
                  disabled={chatBusy || chatInput.trim().length < 2}
                  className="btn-primary btn-sm shrink-0 !min-h-9"
                >
                  {pickLang(lang, "ارسال", "إرسال", "Send")}
                </button>
              </form>
            </div>
          ) : (
            <div className="scroll-thin max-h-[26rem] space-y-3 overflow-y-auto p-3.5 text-xs">
              <form onSubmit={submitTicket} className="space-y-2.5 rounded-xl border border-line bg-surface-2/60 p-3">
                <div className="font-bold text-fg">
                  {pickLang(lang, "ثبت تیکت جدید برای تیم پشتیبانی", "إرسال تذكرة دعم جديدة", "Submit New Support Ticket")}
                </div>
                {!ticketsSignedIn && (
                  <input
                    type="email"
                    required
                    dir="ltr"
                    className="input !py-1.5 text-xs"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                )}
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={2000}
                  className="input text-xs"
                  placeholder={pickLang(
                    lang,
                    "موضوع یا مشکل فنی خود را با جزئیات بنویسید…",
                    "اشرح مشكلتك أو طلبك بالتفصيل…",
                    "Describe your request or issue…",
                  )}
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                />
                {sentNotice && (
                  <p className="rounded-lg bg-success-soft px-2.5 py-1.5 text-[11px] font-semibold text-success-fg">
                    {sentNotice}
                  </p>
                )}
                <button type="submit" disabled={ticketBusy} className="btn-primary btn-sm w-full justify-center">
                  <Icon name="check" size={14} />
                  {ticketBusy
                    ? pickLang(lang, "در حال ثبت…", "جارٍ الإرسال…", "Submitting…")
                    : pickLang(lang, "ثبت تیکت پشتیبانی", "إرسال التذكرة", "Submit Ticket")}
                </button>
              </form>

              {ticketsSignedIn && tickets.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-muted">
                    {pickLang(lang, "تیکت‌های اخیر شما", "تذاكرك الأخيرة", "Your Recent Tickets")}
                  </div>
                  {tickets.slice(0, 6).map((t) => (
                    <div key={t.id} className="rounded-xl border border-line bg-surface p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-muted">{formatLocalizedDate(t.createdAt, lang)}</span>
                        <span className={`badge ${t.status === "answered" ? "badge-success" : "badge-info"}`}>
                          {t.status === "answered"
                            ? pickLang(lang, "پاسخ‌داده‌شده", "تم الرد", "Answered")
                            : pickLang(lang, "در حال بررسی", "قيد المراجعة", "Open")}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] text-fg">{t.message}</p>
                      {t.reply && (
                        <div className="mt-2 rounded-lg bg-success-soft/60 p-2 text-[11px] text-success-fg">
                          <strong>{pickLang(lang, "پاسخ:", "الرد:", "Reply:")}</strong> {t.reply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="glass-pill inline-flex items-center gap-2 border-primary-line/70 bg-primary px-4 py-2.5 text-xs font-extrabold text-primary-fg shadow-pop transition hover:scale-[1.03]"
        aria-expanded={open}
      >
        <Icon name="chat" size={16} />
        <span>{pickLang(lang, "پشتیبانی هوشمند", "الدعم الذكي", "Smart Support")}</span>
      </button>
    </div>
  );
}
