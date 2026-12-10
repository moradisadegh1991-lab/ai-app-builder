"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { expenseCategories, financialServices } from "@/lib/finance/contracts";
import { formatFinanceMoney as money, normalizeFinanceDigits } from "@/lib/finance/money";
import type { financeReport } from "@/lib/finance/report";

type Report = Awaited<ReturnType<typeof financeReport>> & { ordersEnabled: boolean };
type Action = "expense" | "tariff" | "quote" | "receipt" | "confirm";

const labels: Record<Action, string> = {
  expense: "هزینه", tariff: "نسخهٔ تعرفه", quote: "پیش‌فاکتور ساخت", receipt: "سند وصول دستی", confirm: "تطبیق آروان",
};
const allocationLabels: Record<string, string> = {
  direct: "مستقیم", monthly_active_projects: "مساوی بین پروژه‌های دارای مصرف ثبت‌شده در ماه", unallocated: "تخصیص‌نیافته",
};
const states: Record<string, string> = {
  held: "در انتظار تعیین تکلیف", released: "آزاد شده", settled: "تسویهٔ داخلی",
  succeeded: "موفق", failed: "ناموفق", queued: "در صف", running: "در حال اجرا",
};
const stageLabels: Record<string, string> = {
  code: "ساخت", spec: "نیازمندی‌ها", requirements: "نیازمندی‌ها", architecture: "معماری",
  frontend: "رابط کاربری", "frontend-foundation": "اسکلت رابط کاربری", "frontend-continue": "ادامهٔ رابط کاربری",
  backend: "سرور", "backend-schema": "ساختار دیتابیس", "backend-logic": "منطق سرور",
  fix: "رفع خطا", edit: "ویرایش", architect: "معمار", debugger: "رفع خطای کد",
};
const fieldStyle = "w-full rounded-xl border border-line bg-bg px-3 py-2 text-fg";
const panelStyle = "space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-6";
const formatter = new Intl.NumberFormat("fa-IR");

function DateField({ name, label, required = true }: { name: string; label: string; required?: boolean }) {
  return <Field label={label}><input dir="ltr" className={fieldStyle} type="date" name={name} required={required} /></Field>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>;
}
function Text({ name, label, numeric = false, required = true }: { name: string; label: string; numeric?: boolean; required?: boolean }) {
  return <Field label={label}><input className={fieldStyle} name={name} required={required} inputMode={numeric ? "numeric" : undefined} /></Field>;
}
function Choice({ name, label, items, placeholder }: { name: string; label: string; items: [string, string][]; placeholder?: string }) {
  return (
    <Field label={label}>
      <select className={fieldStyle} name={name} required={!placeholder}>
        {placeholder && <option value="">{placeholder}</option>}
        {items.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
      </select>
    </Field>
  );
}
function Memo({ name, label, required = true }: { name: string; label: string; required?: boolean }) {
  return <Field label={label}><textarea name={name} rows={2} className={fieldStyle} required={required} maxLength={1600} /></Field>;
}
function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-start text-sm">
        <thead className="bg-soft text-muted"><tr>{headers.map(header => <th className="whitespace-nowrap px-3 py-2 text-start font-semibold" key={header}>{header}</th>)}</tr></thead>
        <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}
function percent(bps: string | null) {
  if (bps === null) return "نامعلوم";
  const n = BigInt(bps);
  const a = n < 0n ? -n : n;
  return `${n < 0n ? "−" : ""}${formatter.format(a / 100n)}٫${String(a % 100n).padStart(2, "0").replace(/\d/g, digit => formatter.format(Number(digit)))}٪`;
}

export function FinanceCenter() {
  const [report, setReport] = useState<Report>();
  const [days, setDays] = useState("30");
  const [project, setProject] = useState("");
  const [page, setPage] = useState(0);
  const [action, setAction] = useState<Action>("expense");
  const [match, setMatch] = useState("request");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const params = new URLSearchParams({ days, project, page: String(page) });
    try {
      const response = await fetch(`/api/admin/finance?${params}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json() as Report;
      if (!signal?.aborted) setReport(data);
    } catch {
      if (!signal?.aborted) setError("گزارش مرکز مالی بارگذاری نشد.");
    }
  }, [days, project, page]);

  useEffect(() => {
    const request = new AbortController();
    void refresh(request.signal);
    return () => request.abort();
  }, [refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values: Record<string, string | number> = Object.fromEntries(
      Array.from(new FormData(form), ([name, value]) => [name, String(value).trim()]).filter(([, value]) => value),
    );
    for (const key of ["marginBps", "validDays", "supportMinutes"]) if (key in values) values[key] = Number(normalizeFinanceDigits(String(values[key])));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/finance", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, action }),
      });
      if (!response.ok) {
        const data = await response.json() as { error?: string };
        setError(data.error ?? "ثبت سند ممکن نبود.");
        return;
      }
      form.reset();
      await refresh();
      setNotice("سند ثبت شد.");
    } catch {
      setError("ارتباط برای ثبت سند برقرار نشد.");
    } finally {
      setBusy(false);
    }
  }

  const projectOptions: [string, string][] = report?.projects.map(item => [item.id, item.name]) ?? [];
  const cadenceOptions: [string, string][] = [["once", "یک‌باره"], ["monthly", "ماهانه"]];
  const cards: [string, string][] = report ? [
    ["فروش قرارداد در دوره", money(report.sales)], ["وصول دستی در دوره", money(report.received)],
    ["ماندهٔ کل قراردادها", money(report.balance)], ["هزینهٔ یک‌باره", money(report.once)],
    ["هزینهٔ دوره‌ای اعمال‌شده", money(report.monthly)], ["هزینهٔ مشترک تخصیص‌نیافته", money(report.unallocated)],
    ["مصرف برآوردشدهٔ ثبت‌شده", money(BigInt(report.estimated) || !(report.unknownEstimate || report.heldCount) ? report.estimated : null)],
    ["تأیید آروان در سطح روز/مدل", project ? "—" : money(report.aggregateConfirmed)],
    ["مصرف تأییدشدهٔ متصل به درخواست", money(BigInt(report.confirmed) || !report.unknownConfirmed && !report.heldCount ? report.confirmed : null)],
    ["سود برآوردی و حاشیه", `${money(report.estimatedProfit)} · ${percent(report.estimatedMarginBps)}`],
    ["سود تأییدشده و حاشیه", `${money(report.confirmedProfit)} · ${percent(report.confirmedMarginBps)}`],
  ] : [];

  return (
    <div className="space-y-5">
      <section className={panelStyle}>
        <h1 className="text-2xl font-black">مرکز مالی IdeaApp</h1>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="دورهٔ گزارش">
            <select className={fieldStyle} value={days} onChange={event => { setDays(event.target.value); setPage(0); }}>
              <option value="7">۷ روز</option><option value="30">۳۰ روز</option>
            </select>
          </Field>
          <Field label="جزئیات پروژه">
            <select className={fieldStyle} value={project} onChange={event => { setProject(event.target.value); setPage(0); }}>
              <option value="">کل پلتفرم</option>
              {projectOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </Field>
        </div>
        {report && <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {cards.map(([label, amount]) => <div key={label} className="rounded-xl border border-line bg-bg p-3">
              <dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-words font-bold">{amount}</dd>
            </div>)}
          </dl>
          <p className="text-sm text-muted">
            مصرف فاقد برآورد {formatter.format(report.unknownEstimate)}، مصرف فاقد تطبیق قطعی {formatter.format(report.unknownConfirmed)}، رزرو پلتفرم در انتظار {formatter.format(report.heldCount)}. بخش‌های معلوم از هزینه جدا نمایش داده می‌شوند.
            مانده بر مبنای کل سابقه است. روزها مطابق ساعت تهران‌اند.
          </p>
          <p className="text-sm text-muted">هزینهٔ مشترک ماهانه به‌طور مساوی میان پروژه‌های دارای مصرف ثبت‌شده در همان ماه تا پایان دوره تقسیم می‌شود. در ماه جاری سهم‌ها با مصرف جدید تغییر می‌کنند.</p>
        </>}
        {!report && !error && <p role="status">در حال بارگذاری…</p>}
      </section>

      <section className={panelStyle}>
        <h2 className="text-lg font-bold">ثبت سند</h2>
        <Field label="نوع سند"><select className={fieldStyle} value={action} onChange={event => setAction(event.target.value as Action)}>
          {Object.entries(labels).filter(([key]) => key !== "quote" || report?.ordersEnabled).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></Field>
        <form key={action} onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Text name="reference" label="مرجع یکتای سند" />
          {action === "expense" && <>
            <Text name="title" label="شرح هزینه" />
            <Choice name="category" label="دسته" items={Object.entries(expenseCategories)} />
            <Choice name="cadence" label="دوره" items={cadenceOptions} />
            <Text name="amountToman" label="مبلغ به تومان" numeric />
            <DateField name="startOn" label="تاریخ شروع میلادی" />
            <DateField name="endOn" label="تاریخ پایان هزینهٔ دوره‌ای (اختیاری)" required={false} />
            <Choice name="allocation" label="قاعدهٔ تخصیص" items={Object.entries(allocationLabels).reverse()} />
            <Choice name="projectId" label="پروژهٔ هزینهٔ مستقیم" items={projectOptions} placeholder="بدون پروژه" />
            <Text name="supportMinutes" label="دقیقهٔ پشتیبانی (اختیاری)" numeric required={false} />
          </>}
          {action === "tariff" && <>
            <Choice name="service" label="خدمت" items={Object.entries(financialServices)} />
            <Choice name="cadence" label="دوره" items={cadenceOptions} />
            <Text name="title" label="عنوان قابل نمایش به مشتری" />
            <Memo name="details" label="شرح اقلام قابل نمایش به مشتری" />
            <Text name="minCostToman" label="حداقل هزینهٔ داخلی به تومان" numeric />
            <Text name="maxCostToman" label="حداکثر هزینهٔ داخلی به تومان" numeric />
            <Text name="marginBps" label="حاشیه هدف بر حسب صدم درصد (مثلاً ۲۰۰۰)" numeric />
          </>}
          {action === "quote" && <>
            <Choice name="projectId" label="پروژه" items={projectOptions} />
            <Choice name="tariffId" label="نسخهٔ تعرفهٔ ساخت" items={report?.tariffs.filter(t => t.service === "build" && t.cadence === "once").map(t => [t.id, `${t.title} · ${t.revision} · ${money(t.min)} تا ${money(t.max)}`]) ?? []} />
            <Text name="agreementToman" label="مبلغ توافقی و سقف به تومان" numeric />
            <Text name="validDays" label="اعتبار به روز (۱ تا ۹۰)" numeric />
            <Memo name="scope" label="دامنه و اقلام مشمول" />
            <Memo name="reason" label="دلیل بازهٔ قیمت" />
            <Memo name="optional" label="امکانات اختیاری خارج از قرارداد" required={false} />
          </>}
          {action === "receipt" && <>
            <Choice name="quoteId" label="قرارداد تکمیل‌شده" items={report?.quotes.filter(q => q.billable).map(q => [q.id, `${q.project} · ${q.reference}`]) ?? []} />
            <Text name="amountToman" label="مبلغ وصول به تومان" numeric />
            <DateField name="receivedOn" label="تاریخ وصول میلادی" />
          </>}
          {action === "confirm" && <>
            <Field label="سطح تطبیق"><select className={fieldStyle} value={match} onChange={event => setMatch(event.target.value)}>
              <option value="request">درخواست مشخص</option><option value="day_model">مجموع روز و مدل</option>
            </select></Field>
            <Text name="lineKey" label="شمارهٔ ردیف صورتحساب" />
            {match === "request" ? <Text name="usageId" label="شناسهٔ ردیف مصرف IdeaApp" /> : <>
              <DateField name="usageDay" label="روز صورتحساب (میلادی، تهران)" />
              <Text name="model" label="شناسهٔ مدل" />
            </>}
            <Text name="amount" label="مبلغ تأییدشده (عدد صحیح)" numeric />
            <Choice name="unit" label="واحد سند" items={[["IRR", "ریال"], ["TOMAN", "تومان"]]} />
          </>}
          <button type="submit" className="btn-primary sm:col-span-2 sm:justify-self-start" disabled={busy || !report}>ثبت {labels[action]}</button>
        </form>
        {error && <p className="text-danger" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </section>

      {report && <>
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">ریز مصرف و رزرو</h2>
          <p className="text-sm text-muted">ستون تلاش شمارهٔ مشاهده‌شده در بازه است. مصرف با کلید شخصی در هزینهٔ شرکت محاسبه نمی‌شود.</p>
          <Table headers={["پروژه / اجرا", "مرحله / تلاش", "مدل / شناسه", "توکن ورودی / خروجی", "برآورد IdeaApp", "تأیید آروان", "رزرو داخلی", "تعرفه"]}>
            {report.usage.map(row => <tr key={row.id}>
              <td>{row.project ?? "بدون پروژه"}<br /><bdi className="text-xs">{row.runId ?? "—"}</bdi><br />{new Date(row.at).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</td>
              <td><bdi>{row.step ? stageLabels[row.step] ?? row.step : "نامعلوم"}</bdi> · {row.attempt ?? "—"}<br />{row.status && states[row.status]}</td>
              <td><bdi>{row.model ?? "نامعلوم"}</bdi><br />{row.platform ? "کلید پلتفرم" : "کلید شخصی"}<br /><bdi className="text-xs">{row.requestId ?? "—"}</bdi>{row.httpStatus && <span dir="ltr"> · HTTP {row.httpStatus}</span>}<br /><bdi className="text-xs">{row.id}</bdi></td>
              <td>{row.inputTokens ?? "نامعلوم"} / {row.outputTokens ?? "نامعلوم"}</td>
              <td>{money(row.estimateRial)}</td><td>{money(row.confirmedRial)}</td>
              <td>{money(row.reservationRial)}<br />{row.reservationState ? states[row.reservationState] : "—"}</td>
              <td><bdi>{row.tariffSource ?? "—"}</bdi><br /><bdi>{row.tariffVersion ?? "—"}</bdi></td>
            </tr>)}
            {!report.usage.length && <tr><td colSpan={8}>رکوردی در این بازه ثبت نشده است.</td></tr>}
          </Table>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={page === 0} onClick={() => setPage(v => v - 1)}>قبلی</button>
            <button type="button" className="btn-secondary btn-sm" disabled={!report.hasNext} onClick={() => setPage(v => v + 1)}>بعدی</button>
          </div>
        </section>
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">هزینه‌های ثبت‌شده</h2>
          <Table headers={["شرح و مرجع", "دوره", "مبلغ", "بازهٔ هزینه", "تخصیص", "پشتیبانی"]}>
            {report.expenses.map(e => <tr key={e.id}>
              <td>{e.title} · {expenseCategories[e.category as keyof typeof expenseCategories]}<br />{e.reference}</td>
              <td>{e.cadence === "once" ? "یک‌باره" : "ماهانه"}</td><td>{money(e.amount)}</td>
              <td><bdi>{e.startOn}</bdi> تا <bdi>{e.endOn ?? "—"}</bdi></td>
              <td>{e.project ?? allocationLabels[e.allocation]}</td><td>{e.supportMinutes ? `${e.supportMinutes} دقیقه` : "—"}</td>
            </tr>)}
          </Table>
        </section>
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">پیش‌فاکتورها و قراردادها</h2>
          <Table headers={["مرجع", "پروژه", "وضعیت", "سقف توافقی", "وصول دستی"]}>
            {report.quotes.map(q => <tr key={q.id}><td>{q.reference}</td><td>{q.project}</td>
              <td>{q.status ? states[q.status] : q.acceptedAt ? "پذیرفته‌شده" : "پیشنهاد"}</td>
              <td>{money(q.amount)}</td><td>{money(q.received)}</td></tr>)}
          </Table>
        </section>
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">اسناد وصول دستی در دوره</h2>
          <Table headers={["مرجع", "قرارداد", "پروژه", "تاریخ", "مبلغ وصول"]}>
            {report.receipts.map(r => <tr key={r.id}><td>{r.reference}</td><td>{r.quote}</td><td>{r.project}</td>
              <td><bdi>{r.day}</bdi></td><td>{money(r.amount)}</td></tr>)}
          </Table>
        </section>
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">نسخه‌های تعرفه</h2>
          <Table headers={["نسخه و مرجع", "عنوان و خدمت", "دوره", "حداقل تا حداکثر هزینه", "حداقل تا حداکثر فروش", "حاشیهٔ هدف"]}>
            {report.tariffs.map(t => <tr key={t.id}><td>{t.revision} · {t.reference}</td>
              <td>{t.title} · {financialServices[t.service as keyof typeof financialServices]}</td>
              <td>{t.cadence === "once" ? "یک‌باره" : "ماهانه"}</td><td>{money(t.minCost)} تا {money(t.maxCost)}</td>
              <td>{money(t.min)} تا {money(t.max)}</td>
              <td>{percent(String(t.marginBps))}</td></tr>)}
          </Table>
        </section>
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">تطبیق دستی صورتحساب آروان</h2>
          <p className="text-sm text-muted">تطبیق روز و مدل به شرکت مربوط است و سهم قطعی یک پروژه محسوب نمی‌شود.</p>
          <Table headers={["مرجع و ردیف", "روز", "مدل", "سطح تطبیق", "رقم تأییدشده"]}>
            {report.confirmations.map(c => <tr key={`${c.reference}:${c.line}`}><td>{c.reference} · {c.line}</td><td>{c.day}</td>
              <td><bdi>{c.model}</bdi></td><td>{c.mode === "request" ? "درخواست" : "جمع روز و مدل"}</td>
              <td>{money(c.amount)} ({c.unit === "IRR" ? "سند ریالی" : "سند تومانی"})</td></tr>)}
          </Table>
        </section>
      </>}
    </div>
  );
}
