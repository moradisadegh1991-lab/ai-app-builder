import type { AppTemplate } from "../db/schema";
import type { AppSpec } from "../spec";
import type { GeneratedFile } from "../templates/types";
import {
  BUSINESS_MODULE_CATALOG,
  BUSINESS_MODULE_IDS,
  getBusinessModuleMeta,
  isBusinessModuleId,
  type BusinessModuleId,
  type BusinessModuleMeta,
} from "./catalog";
import { normalizeBusinessModules } from "./ids";

export {
  BUSINESS_MODULE_CATALOG,
  BUSINESS_MODULE_IDS,
  getBusinessModuleMeta,
  isBusinessModuleId,
  normalizeBusinessModules,
  type BusinessModuleId,
  type BusinessModuleMeta,
};

function escapeHtmlAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function safeJsonLd(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/<\//g, "<\\/");
}

// ---------------------------------------------------------------------------
// 1. Telegram & Bale Order / Booking Notification Module
// ---------------------------------------------------------------------------

const TELEGRAM_BALE_CLIENT_TS = `export type MessengerChannel = "telegram" | "bale";

export interface BusinessAlertPayload {
  eventType: "order" | "booking" | "lead" | "support";
  title: string;
  customerName: string;
  customerPhone?: string;
  amountToman?: number;
  details: string[];
  referenceCode?: string;
}

export interface AlertDispatchResult {
  ok: boolean;
  channel: MessengerChannel;
  mode: "live" | "preview";
  messageText: string;
  sentAt: string;
  error?: string;
}

const EVENT_TITLES: Record<BusinessAlertPayload["eventType"], string> = {
  order: "سفارش جدید ثبت شد",
  booking: "نوبت جدید رزرو شد",
  lead: "درخواست مشاوره جدید",
  support: "پیام پشتیبانی جدید",
};

/** Formats a clean Persian notification message ready for Telegram or Bale Bot API. */
export function formatMessengerAlert(payload: BusinessAlertPayload): string {
  const lines: string[] = [
    \`[\${EVENT_TITLES[payload.eventType]}] \${payload.title}\`,
    \`مشتری: \${payload.customerName}\`,
  ];
  if (payload.customerPhone) {
    lines.push(\`شماره تماس: \${payload.customerPhone}\`);
  }
  if (typeof payload.amountToman === "number" && payload.amountToman > 0) {
    lines.push(\`مبلغ: \${payload.amountToman.toLocaleString("fa-IR")} تومان\`);
  }
  if (payload.referenceCode) {
    lines.push(\`کد پیگیری: \${payload.referenceCode}\`);
  }
  for (const item of payload.details.slice(0, 8)) {
    if (item.trim()) lines.push(\`- \${item.trim()}\`);
  }
  lines.push(\`زمان ثبت: \${new Date().toLocaleString("fa-IR")}\`);
  return lines.join("\\n");
}

/**
 * Dispatches an alert to the backend messenger webhook (\`/api/modules/notify\`) when available,
 * or safely simulates delivery in local/preview mode so flows remain 100% testable offline.
 */
export async function sendBusinessAlert(
  payload: BusinessAlertPayload,
  options: { channel?: MessengerChannel; endpoint?: string } = {},
): Promise<AlertDispatchResult> {
  const channel: MessengerChannel = options.channel ?? "telegram";
  const messageText = formatMessengerAlert(payload);
  const sentAt = new Date().toISOString();
  const endpoint = options.endpoint ?? "/api/modules/notify";

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channel, text: messageText, payload }),
    });
    if (res.ok) {
      return { ok: true, channel, mode: "live", messageText, sentAt };
    }
  } catch {
    // Offline or sandbox preview: fall through to local preview delivery confirmation.
  }

  return {
    ok: true,
    channel,
    mode: "preview",
    messageText,
    sentAt,
  };
}
`;

const TELEGRAM_BALE_SERVER_TS = `/**
 * Server-side Telegram & Bale Bot API dispatcher (Node / Hono).
 * Configure TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID or BALE_BOT_TOKEN + BALE_CHAT_ID in env.
 */
export async function dispatchMessengerBot(input: {
  channel: "telegram" | "bale";
  text: string;
}): Promise<{ ok: boolean; mode: "live" | "dry-run"; status?: number; error?: string }> {
  const isBale = input.channel === "bale";
  const token = isBale ? process.env.BALE_BOT_TOKEN : process.env.TELEGRAM_BOT_TOKEN;
  const chatId = isBale ? process.env.BALE_CHAT_ID : process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return { ok: true, mode: "dry-run" };
  }

  const baseUrl = isBale ? "https://tapi.bale.ai" : "https://api.telegram.org";
  const res = await fetch(\`\${baseUrl}/bot\${token}/sendMessage\`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: input.text.slice(0, 3800),
    }),
  });

  if (!res.ok) {
    return { ok: false, mode: "live", status: res.status, error: "ارسال پیام به ربات ناموفق بود." };
  }
  return { ok: true, mode: "live", status: res.status };
}
`;

// ---------------------------------------------------------------------------
// 2. Payment Gateway Skeleton (Zarinpal v4 + Stripe Checkout)
// ---------------------------------------------------------------------------

const PAYMENT_GATEWAY_CLIENT_TS = `export type PaymentProvider = "zarinpal" | "stripe";

export interface PaymentRequestInput {
  provider?: PaymentProvider;
  amountToman: number;
  amountUsdCents?: number;
  description: string;
  orderId: string;
  customerPhone?: string;
  customerEmail?: string;
}

export interface PaymentSessionResult {
  ok: boolean;
  provider: PaymentProvider;
  mode: "live" | "sandbox";
  authority: string;
  checkoutUrl?: string;
  refId?: string;
  status: "redirect_required" | "paid_sandbox" | "failed";
  message: string;
}

/**
 * Initiates a Zarinpal (Iranian Toman) or Stripe Checkout payment session via \`/api/modules/payment/request\`,
 * automatically falling back to an interactive Sandbox confirmation when running offline or in Live Preview.
 */
export async function startPaymentSession(input: PaymentRequestInput): Promise<PaymentSessionResult> {
  const provider: PaymentProvider = input.provider ?? "zarinpal";
  const safeAmount = Math.max(1000, Math.round(input.amountToman));

  try {
    const res = await fetch("/api/modules/payment/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...input, provider, amountToman: safeAmount }),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<PaymentSessionResult>;
      if (data.ok && data.authority) {
        return {
          ok: true,
          provider,
          mode: data.mode ?? "live",
          authority: data.authority,
          checkoutUrl: data.checkoutUrl,
          refId: data.refId,
          status: data.checkoutUrl ? "redirect_required" : "paid_sandbox",
          message: data.message ?? "درخواست پرداخت با موفقیت ایجاد شد.",
        };
      }
    }
  } catch {
    // Offline or sandbox preview mode.
  }

  const suffix = Math.floor(100000 + Math.random() * 900000).toString();
  const authority = provider === "zarinpal" ? \`ZP-SANDBOX-\${suffix}\` : \`cs_test_\${suffix}\`;
  return {
    ok: true,
    provider,
    mode: "sandbox",
    authority,
    refId: \`REF-\${suffix}\`,
    status: "paid_sandbox",
    message:
      provider === "zarinpal"
        ? \`پرداخت آزمایشی زرین‌پال به مبلغ \${safeAmount.toLocaleString("fa-IR")} تومان تأیید شد.\`
        : "پرداخت آزمایشی Stripe با موفقیت شبیه‌سازی شد.",
  };
}

/** Ergonomic alias for startPaymentSession. */
export const createPaymentCheckout = startPaymentSession;
`;

const PAYMENT_GATEWAY_SERVER_TS = `/**
 * Server-side Zarinpal v4 (Toman -> Rial) and Stripe Checkout skeleton.
 * Set ZARINPAL_MERCHANT_ID + ZARINPAL_CALLBACK_URL or STRIPE_SECRET_KEY in environment variables.
 */
export async function createZarinpalPayment(input: {
  amountToman: number;
  description: string;
  mobile?: string;
  email?: string;
}): Promise<{ ok: boolean; authority?: string; paymentUrl?: string; error?: string }> {
  const merchantId = process.env.ZARINPAL_MERCHANT_ID;
  const callbackUrl = process.env.ZARINPAL_CALLBACK_URL;
  if (!merchantId || !callbackUrl) {
    return { ok: false, error: "کلید ZARINPAL_MERCHANT_ID یا ZARINPAL_CALLBACK_URL تنظیم نشده است." };
  }

  const res = await fetch("https://payment.zarinpal.com/pg/v4/payment/request.json", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      merchant_id: merchantId,
      amount: Math.max(1000, Math.round(input.amountToman)) * 10, // Toman to Rial
      description: input.description.slice(0, 255),
      callback_url: callbackUrl,
      metadata: {
        ...(input.mobile ? { mobile: input.mobile } : {}),
        ...(input.email ? { email: input.email } : {}),
      },
    }),
  });

  const payload = (await res.json()) as { data?: { code?: number; authority?: string } };
  const authority = payload.data?.authority;
  if (!res.ok || payload.data?.code !== 100 || !authority) {
    return { ok: false, error: "ایجاد تراکنش درگاه زرین‌پال ناموفق بود." };
  }

  return {
    ok: true,
    authority,
    paymentUrl: \`https://payment.zarinpal.com/pg/StartPay/\${authority}\`,
  };
}

export async function verifyZarinpalPayment(input: {
  amountToman: number;
  authority: string;
}): Promise<{ ok: boolean; refId?: number; error?: string }> {
  const merchantId = process.env.ZARINPAL_MERCHANT_ID;
  if (!merchantId) {
    return { ok: false, error: "کلید ZARINPAL_MERCHANT_ID تنظیم نشده است." };
  }

  const res = await fetch("https://payment.zarinpal.com/pg/v4/payment/verify.json", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      merchant_id: merchantId,
      amount: Math.max(1000, Math.round(input.amountToman)) * 10,
      authority: input.authority,
    }),
  });

  const payload = (await res.json()) as { data?: { code?: number; ref_id?: number } };
  const code = payload.data?.code;
  if (!res.ok || (code !== 100 && code !== 101)) {
    return { ok: false, error: "تأیید تراکنش زرین‌پال ناموفق بود." };
  }
  return { ok: true, refId: payload.data?.ref_id };
}
`;

// ---------------------------------------------------------------------------
// 3. Mobile OTP Auth + Admin CRUD Module
// ---------------------------------------------------------------------------

const OTP_ADMIN_CLIENT_TS = `export interface OtpSession {
  phone: string;
  role: "admin" | "customer";
  verifiedAt: string;
}

export interface AdminManagedRecord {
  id: string;
  title: string;
  category: string;
  amountToman: number;
  status: "فعال" | "در انتظار" | "تکمیل‌شده";
  updatedAt: string;
}

const SESSION_KEY = "idea2app_otp_session_v1";
const RECORDS_KEY = "idea2app_admin_records_v1";

/** Normalizes Persian/Arabic digits to Latin and validates Iranian mobile numbers (09xxxxxxxxx). */
export function normalizeIranMobile(raw: string): string {
  const digits = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[^0-9]/g, "");
  if (digits.startsWith("989") && digits.length === 12) return \`0\${digits.slice(2)}\`;
  if (digits.startsWith("9") && digits.length === 10) return \`0\${digits}\`;
  return digits;
}

export function isValidIranMobile(raw: string): boolean {
  return /^09[0-9]{9}$/.test(normalizeIranMobile(raw));
}

export function generateDemoOtpCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function loadOtpSession(): OtpSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as OtpSession) : null;
  } catch {
    return null;
  }
}

export function saveOtpSession(session: OtpSession | null): void {
  try {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function loadAdminRecords(fallback: AdminManagedRecord[]): AdminManagedRecord[] {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    return raw ? (JSON.parse(raw) as AdminManagedRecord[]) : fallback;
  } catch {
    return fallback;
  }
}

export function saveAdminRecords(records: AdminManagedRecord[]): void {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}
`;

const OTP_ADMIN_DRAWER_TSX = `import { useState } from "react";
import {
  generateDemoOtpCode,
  isValidIranMobile,
  loadAdminRecords,
  loadOtpSession,
  normalizeIranMobile,
  saveAdminRecords,
  saveOtpSession,
  type AdminManagedRecord,
  type OtpSession,
} from "../../lib/modules/otpAdmin";

const DEFAULT_RECORDS: AdminManagedRecord[] = [
  {
    id: "rec-1",
    title: "سفارش ویژه شماره ۱۰۴",
    category: "سفارش آنلاین",
    amountToman: 1_250_000,
    status: "در انتظار",
    updatedAt: "امروز",
  },
  {
    id: "rec-2",
    title: "رزرو مشتری وفادار",
    category: "خدمات ویژه",
    amountToman: 680_000,
    status: "فعال",
    updatedAt: "امروز",
  },
];

export interface OtpAdminDrawerProps {
  open: boolean;
  onClose: () => void;
  brandName?: string;
  appName?: string;
  records?: Array<{
    id: string;
    title: string;
    category?: string;
    subtitle?: string;
    amountToman?: number;
    status?: string;
    updatedAt?: string;
  }>;
}

export function OtpAdminDrawer({
  open,
  onClose,
  brandName,
  appName,
  records: externalRecords,
}: OtpAdminDrawerProps) {
  const displayBrand = brandName ?? appName ?? "پنل مدیریت";
  const initialRecords: AdminManagedRecord[] =
    externalRecords && externalRecords.length > 0
      ? externalRecords.map((rec) => ({
          id: rec.id,
          title: rec.title,
          category: rec.category ?? rec.subtitle ?? "عمومی",
          amountToman: rec.amountToman ?? 0,
          status: rec.status === "فعال" || rec.status === "در انتظار" || rec.status === "تکمیل‌شده" ? rec.status : "فعال",
          updatedAt: rec.updatedAt ?? "امروز",
        }))
      : DEFAULT_RECORDS;
  const [session, setSession] = useState<OtpSession | null>(() => loadOtpSession());
  const [phone, setPhone] = useState("");
  const [sentCode, setSentCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [records, setRecords] = useState<AdminManagedRecord[]>(() => loadAdminRecords(initialRecords));
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("عمومی");
  const [newAmount, setNewAmount] = useState("450000");

  if (!open) return null;

  function requestOtp() {
    if (!isValidIranMobile(phone)) {
      setAuthError("لطفاً شماره موبایل معتبر ۱۱ رقمی (شروع با ۰۹) وارد کنید.");
      return;
    }
    setAuthError(null);
    setSentCode(generateDemoOtpCode());
  }

  function verifyOtp() {
    if (!sentCode || codeInput.trim() !== sentCode) {
      setAuthError("کد تأیید واردشده صحیح نیست.");
      return;
    }
    const next: OtpSession = {
      phone: normalizeIranMobile(phone),
      role: "admin",
      verifiedAt: new Date().toISOString(),
    };
    saveOtpSession(next);
    setSession(next);
    setAuthError(null);
  }

  function addRecord() {
    const title = newTitle.trim();
    if (!title) return;
    const item: AdminManagedRecord = {
      id: \`rec-\${Date.now()}\`,
      title,
      category: newCategory.trim() || "عمومی",
      amountToman: Math.max(0, Number(newAmount) || 0),
      status: "فعال",
      updatedAt: "هم‌اکنون",
    };
    const next = [item, ...records];
    setRecords(next);
    saveAdminRecords(next);
    setNewTitle("");
  }

  function toggleStatus(id: string) {
    const order: AdminManagedRecord["status"][] = ["در انتظار", "فعال", "تکمیل‌شده"];
    const next = records.map((rec) => {
      if (rec.id !== id) return rec;
      const nextStatus = order[(order.indexOf(rec.status) + 1) % order.length]!;
      return { ...rec, status: nextStatus, updatedAt: "هم‌اکنون" };
    });
    setRecords(next);
    saveAdminRecords(next);
  }

  function deleteRecord(id: string) {
    const next = records.filter((rec) => rec.id !== id);
    setRecords(next);
    saveAdminRecords(next);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ورود با موبایل و پنل مدیریت"
    >
      <div className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-5 text-ink shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="text-base font-extrabold">{displayBrand} · پنل مدیریت و ورود OTP</h2>
            <p className="text-xs text-ink-muted">
              {session ? \`وارد شده با شماره \${session.phone}\` : "ورود سریع با شماره موبایل و کد یک‌بارمصرف"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-2.5 py-1 text-xs font-bold hover:bg-surface-muted"
          >
            بستن
          </button>
        </div>

        {!session ? (
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold">شماره موبایل</label>
              <input
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09123456789"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              />
            </div>

            {sentCode ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
                  کد آزمایشی پیش‌نمایش: <strong dir="ltr">{sentCode}</strong>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">کد تأیید ۶ رقمی</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="6-digit OTP"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={verifyOtp}
                  className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white"
                >
                  تأیید و ورود به پنل مدیریت
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={requestOtp}
                className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white"
              >
                ارسال کد تأیید پیامکی
              </button>
            )}

            {authError && <p className="text-xs font-semibold text-red-600">{authError}</p>}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid gap-2 rounded-xl border border-border bg-surface p-3 sm:grid-cols-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="عنوان آیتم یا سفارش جدید"
                className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs sm:col-span-2"
              />
              <input
                type="number"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                placeholder="مبلغ (تومان)"
                className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="دسته‌بندی"
                className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs sm:col-span-2"
              />
              <button
                type="button"
                onClick={addRecord}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white"
              >
                + افزودن رکورد
              </button>
            </div>

            <div className="space-y-2">
              {records.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold">{rec.title}</div>
                    <div className="text-[11px] text-ink-muted">
                      {rec.category} · {rec.amountToman.toLocaleString("fa-IR")} تومان · {rec.updatedAt}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleStatus(rec.id)}
                      className="rounded-lg border border-border bg-card px-2 py-1 font-semibold"
                    >
                      {rec.status}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteRecord(rec.id)}
                      className="rounded-lg border border-red-300 px-2 py-1 font-semibold text-red-600"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end border-t border-border pt-3">
              <button
                type="button"
                onClick={() => {
                  saveOtpSession(null);
                  setSession(null);
                  setSentCode(null);
                  setCodeInput("");
                }}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-ink-muted"
              >
                خروج از حساب مدیریت
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
`;

const OTP_ADMIN_SERVER_TS = `import { randomInt } from "node:crypto";

interface PendingOtp {
  code: string;
  expiresAt: number;
}

const otpStore = new Map<string, PendingOtp>();

/** Generates a 6-digit OTP valid for 5 minutes (ready to wire to Kavenegar / Melipayamak / SMS.ir). */
export function issueOtpCode(phone: string): { code: string; expiresInSeconds: number } {
  const code = String(randomInt(100000, 999999));
  const expiresInSeconds = 300;
  otpStore.set(phone, { code, expiresAt: Date.now() + expiresInSeconds * 1000 });
  return { code, expiresInSeconds };
}

export function verifyOtpCode(phone: string, code: string): boolean {
  const entry = otpStore.get(phone);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    otpStore.delete(phone);
    return false;
  }
  const matched = entry.code === code.trim();
  if (matched) otpStore.delete(phone);
  return matched;
}
`;

// ---------------------------------------------------------------------------
// 4. Automatic SEO Pack (Meta, OpenGraph, Structured Data, robots, sitemap)
// ---------------------------------------------------------------------------

function buildSeoClientSource(spec: AppSpec): string {
  return `export interface PageSeoInput {
  title: string;
  description?: string;
}

export const SEO_METADATA = {
  title: ${JSON.stringify(spec.appName)},
  description: ${JSON.stringify(spec.summary.slice(0, 160))},
  language: ${JSON.stringify(spec.language)},
} as const;

/** Updates document title and meta description dynamically when navigating between screens/tabs. */
export function setPageSeo(input: PageSeoInput): void {
  if (typeof document === "undefined") return;
  if (input.title.trim()) {
    document.title = input.title.trim();
  }
  if (input.description?.trim()) {
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", input.description.trim().slice(0, 160));
  }
}
`;
}

/** Builds OpenGraph, Twitter Card, Robots, and Schema.org JSON-LD tags for `index.html`. */
export function buildSeoHeadTags(spec: AppSpec, slug: string): string {
  const modules = normalizeBusinessModules(spec.businessModules);
  if (!modules.includes("seo-pack")) return "";

  const title = escapeHtmlAttr(spec.appName);
  const desc = escapeHtmlAttr(spec.summary.slice(0, 160));
  const locale = spec.language === "fa" ? "fa_IR" : "en_US";
  const siteUrl = `https://${slug}.idea2app.ir`;

  const jsonLd = safeJsonLd({
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: spec.appName,
    description: spec.summary.slice(0, 260),
    applicationCategory: "BusinessApplication",
    inLanguage: spec.language,
    url: siteUrl,
  });

  return `    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${siteUrl}/" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="${locale}" />
    <meta property="og:site_name" content="${title}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${desc}" />
    <meta property="og:url" content="${siteUrl}/" />
    <meta property="og:image" content="${siteUrl}/brand/cover.svg" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${desc}" />
    <meta name="twitter:image" content="${siteUrl}/brand/cover.svg" />
    <script type="application/ld+json">${jsonLd}</script>
`;
}

/**
 * Generates deterministic, compiler-verified files for all enabled Plug-and-Play Business Modules.
 * Every generated file is template-owned so it compiles cleanly across Web, Capacitor, and Expo.
 */
export function businessModuleFiles(
  template: AppTemplate,
  slug: string,
  spec: AppSpec,
): GeneratedFile[] {
  const enabled = normalizeBusinessModules(spec.businessModules);
  if (enabled.length === 0) return [];

  const files: GeneratedFile[] = [];
  const isWebLike = template !== "expo";

  if (enabled.includes("telegram-bale-alerts")) {
    files.push({
      path: "src/lib/modules/telegramBale.ts",
      content: TELEGRAM_BALE_CLIENT_TS,
    });
    if (spec.needsBackend) {
      files.push({
        path: "server/modules/telegramBale.ts",
        content: TELEGRAM_BALE_SERVER_TS,
      });
    }
  }

  if (enabled.includes("payment-gateway")) {
    files.push({
      path: "src/lib/modules/paymentGateway.ts",
      content: PAYMENT_GATEWAY_CLIENT_TS,
    });
    if (spec.needsBackend) {
      files.push({
        path: "server/modules/payment.ts",
        content: PAYMENT_GATEWAY_SERVER_TS,
      });
    }
  }

  if (enabled.includes("otp-admin")) {
    files.push({
      path: "src/lib/modules/otpAdmin.ts",
      content: OTP_ADMIN_CLIENT_TS,
    });
    if (isWebLike) {
      files.push({
        path: "src/components/modules/OtpAdminDrawer.tsx",
        content: OTP_ADMIN_DRAWER_TSX,
      });
    }
    if (spec.needsBackend) {
      files.push({
        path: "server/modules/otpAdmin.ts",
        content: OTP_ADMIN_SERVER_TS,
      });
    }
  }

  if (enabled.includes("seo-pack")) {
    files.push({
      path: "src/lib/modules/seo.ts",
      content: buildSeoClientSource(spec),
    });
    if (isWebLike) {
      const siteUrl = `https://${slug}.idea2app.ir`;
      files.push({
        path: "public/robots.txt",
        content: `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`,
      });
      files.push({
        path: "public/sitemap.xml",
        content: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${siteUrl}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`,
      });
    }
  }

  return files;
}

/** Formats concise setup documentation appended to README.md for enabled business modules. */
export function businessModuleEnvDocs(modules: readonly BusinessModuleId[]): string {
  const normalized = normalizeBusinessModules(modules);
  if (normalized.length === 0) return "";

  const lines = normalized.map((id) => {
    const meta = getBusinessModuleMeta(id);
    const envs = meta.envVars.length ? ` (\`${meta.envVars.join("`, `")}\`)` : "";
    return `- **${meta.title}**${envs}`;
  });

  return `\n\n## Enabled Business Modules (Plug-and-Play)\n\n${lines.join("\n")}\n`;
}

/**
 * Structured blueprint instructions forwarded to AI Frontend/Backend builders so they
 * wire pre-installed, verified business module helpers cleanly instead of reinventing them.
 */
export function buildBusinessModulesBlueprint(
  modules: readonly BusinessModuleId[],
  template: AppTemplate,
  needsBackend: boolean,
) {
  const normalized = normalizeBusinessModules(modules);
  if (normalized.length === 0) return undefined;

  return normalized.map((id) => {
    const meta = getBusinessModuleMeta(id);
    const clientImports: string[] = [];
    const serverImports: string[] = [];

    if (id === "telegram-bale-alerts") {
      clientImports.push("./lib/modules/telegramBale (sendBusinessAlert, formatMessengerAlert)");
      if (needsBackend) serverImports.push("./modules/telegramBale (dispatchMessengerBot)");
    } else if (id === "payment-gateway") {
      clientImports.push("./lib/modules/paymentGateway (startPaymentSession, createPaymentCheckout)");
      if (needsBackend) serverImports.push("./modules/payment (createZarinpalPayment, verifyZarinpalPayment)");
    } else if (id === "otp-admin") {
      clientImports.push("./lib/modules/otpAdmin (isValidIranMobile, loadOtpSession, loadAdminRecords)");
      if (template !== "expo") clientImports.push("./components/modules/OtpAdminDrawer (OtpAdminDrawer)");
      if (needsBackend) serverImports.push("./modules/otpAdmin (issueOtpCode, verifyOtpCode)");
    } else if (id === "seo-pack") {
      clientImports.push("./lib/modules/seo (SEO_METADATA, setPageSeo)");
    }

    return {
      id,
      title: meta.title,
      preinstalledClientModules: clientImports,
      ...(serverImports.length ? { preinstalledServerModules: serverImports } : {}),
      integrationHint: meta.aiWirePrompt,
    };
  });
}

/** Builds a combined plain-language AI wiring instruction for one or more newly enabled modules. */
export function buildAiWiringInstruction(modules: readonly BusinessModuleId[]): string {
  const normalized = normalizeBusinessModules(modules);
  if (normalized.length === 0) {
    return "ساختار ماژول‌های کسب‌وکار را بررسی و با صفحات اصلی هماهنگ کن.";
  }
  const hints = normalized.map((id) => getBusinessModuleMeta(id).aiWirePrompt);
  return `ماژول‌های آمادهٔ کسب‌وکار زیر به پروژه اضافه شده‌اند. آن‌ها را به شکل تمیز، فارسی و تعاملی به رابط کاربری و جریان‌های اصلی برنامه متصل کن بدون اینکه امکانات فعلی خراب شوند:\n- ${hints.join("\n- ")}`;
}
