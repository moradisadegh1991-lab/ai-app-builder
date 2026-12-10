"use client";

import { useState } from "react";
import type { ClientQuote } from "@/lib/finance/contracts";
import { formatFinanceMoney as money } from "@/lib/finance/money";

const workflowStatus: Record<string, string> = {
  queued: "در صف ساخت",
  running: "در حال ساخت",
  succeeded: "ساخت تکمیل شد",
  failed: "ساخت نیاز به بررسی دارد",
};
const dates = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });

export function ProjectFinanceQuotes({ projectId, initialQuotes }: { projectId: string; initialQuotes: ClientQuote[] }) {
  const [quotes, setQuotes] = useState(initialQuotes);
  const [busy, setBusy] = useState<string>();
  const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");

  async function update(action?: "accept" | "start", quoteId?: string) {
    const endpoint = `/api/projects/${projectId}/finance`;
    setBusy(quoteId ?? "refresh");
    setError("");
    try {
      if (action) {
        const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, quoteId }) });
        if (!response.ok) {
          const payload = await response.json() as { error?: string };
          setError(payload.error ?? "ثبت درخواست ممکن نبود.");
          return;
        }
      }
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json() as { quotes: ClientQuote[] };
      setQuotes(data.quotes);
    } catch {
      setError("وضعیت پیش‌فاکتور بارگذاری نشد.");
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-danger">{error}</p>}
      {quotes.length === 0 && <p className="rounded-2xl border border-line bg-surface p-4">برای این پروژه هنوز پیشنهادی صادر نشده است.</p>}
      {quotes.length > 0 && <button className="btn-secondary btn-sm" type="button" disabled={Boolean(busy)} onClick={() => void update()}>تازه‌سازی وضعیت</button>}
      {quotes.map(q => {
        const expired = Date.parse(q.expiresAt) <= Date.now();
        const available = !expired && q.scopeCurrent && !q.runId;
        return (
          <section key={q.id} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-lg font-bold">{q.title}</h2>
            <p className="text-sm text-muted">سند {q.reference} · نسخهٔ تعرفه {q.tariffRevision} · اعتبار تا {dates.format(new Date(q.expiresAt))}</p>
            <dl className="grid gap-3 rounded-xl border border-line bg-bg p-3 sm:grid-cols-3">
              <div><dt className="text-sm text-muted">بازهٔ یک‌باره</dt><dd>{money(q.minimumRial)} تا {money(q.maximumRial)}</dd></div>
              <div><dt className="text-sm text-muted">قیمت توافقی و سقف مطالبه</dt><dd className="font-bold">{money(q.agreedRial)}</dd></div>
              <div><dt className="text-sm text-muted">مبلغ ماهانه</dt><dd>{money(q.monthlyRial)}</dd></div>
            </dl>
            <div className="space-y-2 text-sm whitespace-pre-wrap">
              <p><strong>اقلام مشمول</strong><br />{q.included}</p>
              <p><strong>دلیل بازهٔ قیمت</strong><br />{q.reason}</p>
              {q.optional && <p><strong>امکانات اختیاری خارج از مبلغ توافقی</strong><br />{q.optional}</p>}
            </div>
            {q.acceptedAt && <p>پذیرش در {dates.format(new Date(q.acceptedAt))} ثبت شد.</p>}
            {q.runStatus && <p role="status">{workflowStatus[q.runStatus] ?? q.runStatus}</p>}
            {q.billedRial !== null && <p>مبلغ قابل‌مطالبه {money(q.billedRial)} · وصول ثبت‌شده {money(q.receivedRial)}</p>}
            {!q.runId && expired && <p>مهلت شروع سفارش پایان یافته است.</p>}
            {!q.runId && !q.scopeCurrent && <p>نقشهٔ پروژه تغییر کرده است. برای شروع، پیشنهاد تازه لازم است.</p>}
            {available && !q.acceptedAt && <div className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={Boolean(acknowledged[q.id])}
                  onChange={event => setAcknowledged(old => ({ ...old, [q.id]: event.target.checked }))} />
                دامنهٔ خدمت و سقف {money(q.agreedRial)} را می‌پذیرم. مبلغ پس از ساخت موفق قابل‌مطالبه می‌شود.
              </label>
              <button className="btn-primary" type="button" disabled={Boolean(busy) || !acknowledged[q.id]} onClick={() => void update("accept", q.id)}>پذیرش پیش‌فاکتور</button>
            </div>}
            {available && q.acceptedAt && <button className="btn-primary" type="button" disabled={Boolean(busy)} onClick={() => void update("start", q.id)}>شروع ساخت با این پیش‌فاکتور</button>}
          </section>
        );
      })}
    </div>
  );
}
