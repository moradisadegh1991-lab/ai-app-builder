import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { HttpError } from "../http";
import { getPlatformConfig } from "../platform/config";
import { getRuntimePaymentSettings, type RuntimePaymentSettings } from "../platform/settings-store";
import { getEffectivePlan, resolvePlanTomanPrice, type EffectivePlan } from "./effective-plans";
import { tokenPackPrice } from "./crypto-payments";
import { validateWalletTopupAmount } from "./wallet";

export type Gateway = "zarinpal" | "stripe";
export type HostingCycle = "monthly" | "quarterly" | "semiannual" | "annual";

const GATEWAY_TIMEOUT_MS = 20_000;

export function availableGateways(): Gateway[] {
  const cfg = getPlatformConfig();
  const gateways: Gateway[] = [];
  const hasTomanPricing =
    env.usdToToman() > 0 ||
    (["plus", "pro", "max"] as const).some((id) => (cfg.plans[id]?.priceToman ?? 0) > 0);
  if (cfg.payments.bankGateway.enabled && env.zarinpalMerchantId() && hasTomanPricing) {
    gateways.push("zarinpal");
  }
  if (env.stripeSecretKey()) gateways.push("stripe");
  return gateways;
}

export async function availableGatewaysRuntime(): Promise<Gateway[]> {
  const settings = await getRuntimePaymentSettings();
  const cfg = getPlatformConfig();
  const gateways: Gateway[] = [];
  const hasTomanPricing =
    settings.crypto.usdToToman > 0 ||
    env.usdToToman() > 0 ||
    (["plus", "pro", "max"] as const).some((id) => (cfg.plans[id]?.priceToman ?? 0) > 0);
  if (settings.bankGateway.enabled && settings.zarinpalMerchantId && hasTomanPricing) {
    gateways.push("zarinpal");
  }
  if (env.stripeSecretKey()) gateways.push("stripe");
  return gateways;
}

// ------------------------------------------------------------- Zarinpal

function zarinpalBase(sandbox: boolean) {
  return sandbox ? "https://sandbox.zarinpal.com" : "https://payment.zarinpal.com";
}

async function zarinpalCall(path: string, body: Record<string, unknown>, runtime?: RuntimePaymentSettings) {
  const settings = runtime ?? (await getRuntimePaymentSettings());
  const merchantId = settings.zarinpalMerchantId || env.zarinpalMerchantId();
  const response = await fetch(`${zarinpalBase(settings.bankGateway.sandbox)}/pg/v4/payment/${path}`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ merchant_id: merchantId, ...body }),
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
  });
  const data = await response.json().catch(() => ({}));
  return data as {
    data?: {
      code?: number;
      authority?: string;
      ref_id?: number;
      message?: string;
    };
    errors?: unknown;
  };
}

interface ZarinpalOrder {
  kind: "plan" | "topup" | "wallet" | "hosting";
  plan: EffectivePlan["id"] | null;
  tokens: number | null;
  projectId?: string | null;
  hostingCycle?: HostingCycle | null;
  amountToman: number;
  description: string;
}

function formatZarinpalErrorFa(result: { data?: { code?: number; message?: string }; errors?: unknown }): string {
  const errObj =
    result.errors && typeof result.errors === "object" && !Array.isArray(result.errors)
      ? (result.errors as { code?: number })
      : null;
  const code = errObj?.code ?? result.data?.code;
  switch (code) {
    case -9:
      return "اطلاعات ارسالی به درگاه پرداخت ناقص یا نامعتبر است. لطفاً دوباره تلاش کنید.";
    case -10:
      return "شناسه پذیرنده یا آی‌پی سرور در درگاه بانکی تایید نشده است.";
    case -11:
      return "شناسه پذیرنده درگاه بانکی فعال نیست. لطفاً از بخش مدیریت کلیدها بررسی کنید.";
    case -12:
      return "تعداد تلاش‌های پرداخت بیش از حد مجاز بوده است. لطفاً چند دقیقه دیگر تلاش کنید.";
    case -14:
      return "نشانی بازگشت (Callback URL) با دامنه ثبت‌شده در درگاه بانکی مطابقت ندارد. لطفاً دامنه پذیرنده را در پنل درگاه همگام کنید.";
    case -15:
      return "درگاه پرداخت موقتاً غیرفعال است. لطفاً از درگاه جایگزین (زیبال یا رمزارز) استفاده کنید.";
    case -50:
    case -51:
      return "تراکنش بانکی تایید نشد یا مبلغ پرداختی با فاکتور مطابقت نداشت.";
    default:
      return "درگاه پرداخت بانکی موقتاً قادر به ایجاد تراکنش نیست. لطفاً کمی بعد دوباره تلاش کنید یا از درگاه جایگزین استفاده نمایید.";
  }
}

async function startZarinpal(user: schema.User, order: ZarinpalOrder, runtime?: RuntimePaymentSettings): Promise<string> {
  const settings = runtime ?? (await getRuntimePaymentSettings());
  const amount = order.amountToman;
  if (!Number.isSafeInteger(amount) || amount < 1_000) throw new HttpError(400, "پرداخت تومانی پیکربندی نشده است.");
  const [payment] = await db()
    .insert(schema.payments)
    .values({
      userId: user.id,
      kind: order.kind,
      plan: order.plan,
      tokens: order.tokens,
      projectId: order.projectId ?? null,
      hostingCycle: order.hostingCycle ?? null,
      provider: "zarinpal",
      amount,
      amountToman: amount,
      currency: "IRT",
    })
    .returning();
  const result = await zarinpalCall(
    "request.json",
    {
      amount,
      currency: "IRT",
      description: order.description,
      callback_url: `${env.appUrl()}/api/billing/zarinpal/callback`,
      metadata: { email: user.email, order_id: payment!.id },
    },
    settings,
  );
  const authority = result.data?.code === 100 ? result.data.authority : undefined;
  if (!authority) {
    await db().update(schema.payments).set({ status: "failed" }).where(eq(schema.payments.id, payment!.id));
    throw new HttpError(502, formatZarinpalErrorFa(result));
  }
  await db().update(schema.payments).set({ reference: authority }).where(eq(schema.payments.id, payment!.id));
  return `${zarinpalBase(settings.bankGateway.sandbox)}/pg/StartPay/${authority}`;
}

/** Verifies a Zarinpal callback. Returns the payment status after verification. */
export async function verifyZarinpal(authority: string, status: string) {
  const [payment] = await db()
    .select()
    .from(schema.payments)
    .where(and(eq(schema.payments.provider, "zarinpal"), eq(schema.payments.reference, authority)))
    .limit(1);
  if (!payment) return "failed" as const;
  if (payment.status !== "pending") return payment.status as "paid" | "failed";
  if (status !== "OK") {
    await db()
      .update(schema.payments)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(schema.payments.id, payment.id));
    return "failed" as const;
  }
  const result = await zarinpalCall("verify.json", {
    amount: payment.amount,
    authority,
  });
  const code = result.data?.code;
  if (code === 100 || code === 101) {
    await completePayment(payment.id, String(result.data?.ref_id ?? ""));
    return "paid" as const;
  }
  await db()
    .update(schema.payments)
    .set({ status: "failed", updatedAt: new Date() })
    .where(eq(schema.payments.id, payment.id));
  return "failed" as const;
}

// --------------------------------------------------------------- Stripe

async function stripe(method: "GET" | "POST", path: string, form?: Record<string, string>) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.stripeSecretKey()}`,
      ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form) : undefined,
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
  });
  const data = await response.json();
  if (!response.ok) throw new HttpError(502, `Stripe: ${data.error?.message ?? response.status}`);
  return data;
}

async function startStripe(user: schema.User, plan: EffectivePlan): Promise<string> {
  const amount = Math.round(plan.priceUsd * 100);
  if (amount <= 0) throw new HttpError(400, "مبلغ دلاری این طرح پیکربندی نشده است.");
  const [payment] = await db()
    .insert(schema.payments)
    .values({
      userId: user.id,
      plan: plan.id,
      provider: "stripe",
      amount,
      currency: "usd",
    })
    .returning();
  const session = await stripe("POST", "checkout/sessions", {
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(amount),
    "line_items[0][price_data][product_data][name]": `Idea2App AI ${plan.id.toUpperCase()} — 30 days`,
    customer_email: user.email,
    client_reference_id: payment!.id,
    "metadata[payment_id]": payment!.id,
    success_url: `${env.appUrl()}/api/billing/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.appUrl()}/pricing?payment=cancelled`,
  });
  await db().update(schema.payments).set({ reference: session.id }).where(eq(schema.payments.id, payment!.id));
  return session.url as string;
}

/** Confirms a Stripe Checkout Session (on return and from the webhook). */
export async function confirmStripeSession(sessionId: string) {
  const session = await stripe("GET", `checkout/sessions/${encodeURIComponent(sessionId)}`);
  const paymentId = session.client_reference_id as string | null;
  if (!paymentId) return "failed" as const;
  if (session.payment_status !== "paid") return "pending" as const;
  await completePayment(paymentId, String(session.payment_intent ?? session.id));
  return "paid" as const;
}

/** Verifies the Stripe-Signature header (HMAC-SHA256 over "timestamp.payload"). */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const [k, ...rest] = part.split("=");
      return [k, rest.join("=")];
    }),
  );
  const timestamp = Number(parts.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest();
  return header
    .split(",")
    .filter((part) => part.startsWith("v1="))
    .some((part) => {
      const signature = Buffer.from(part.slice(3), "hex");
      return signature.length === expected.length && timingSafeEqual(signature, expected);
    });
}

// ---------------------------------------------------------------- common

/** Marks a payment paid exactly once and grants its plan. */
async function completePayment(paymentId: string, receipt: string) {
  await db().execute(sql`select complete_payment(${paymentId}::uuid,${receipt})`);
}

export type CheckoutRequest =
  | { kind: "plan"; plan: "plus" | "pro" | "max" }
  | { kind: "topup"; tokens: number }
  | { kind: "wallet"; amountToman: number }
  | { kind: "hosting"; projectId: string; hostingCycle: HostingCycle; amountToman: number; description: string };

/** Bank-gateway checkout (Iran). Crypto orders are submitted separately for manual review. */
export async function startCheckout(user: schema.User, request: CheckoutRequest, gateway: Gateway) {
  const runtime = await getRuntimePaymentSettings();
  const active = await availableGatewaysRuntime();
  if (!active.includes(gateway)) throw new HttpError(400, "این درگاه پرداخت فعال نیست.");
  if (request.kind === "hosting") {
    if (gateway !== "zarinpal") throw new HttpError(400, "پرداخت میزبانی زیردامنه فقط با درگاه بانکی یا رمزارز ممکن است.");
    return startZarinpal(
      user,
      {
        kind: "hosting",
        plan: null,
        tokens: null,
        projectId: request.projectId,
        hostingCycle: request.hostingCycle,
        amountToman: request.amountToman,
        description: request.description,
      },
      runtime,
    );
  }
  if (request.kind === "wallet") {
    if (gateway !== "zarinpal") throw new HttpError(400, "شارژ ریالی کیف پول فقط از طریق درگاه بانکی یا رمزارز ممکن است.");
    const amountToman = validateWalletTopupAmount(request.amountToman);
    return startZarinpal(
      user,
      {
        kind: "wallet",
        plan: null,
        tokens: null,
        amountToman,
        description: `شارژ کیف پول Idea2App AI (${amountToman.toLocaleString("fa-IR")} تومان)`,
      },
      runtime,
    );
  }
  if (request.kind === "topup") {
    if (gateway !== "zarinpal") throw new HttpError(400, "خرید بستهٔ توکن فقط با درگاه بانکی یا رمزارز ممکن است.");
    const { toman } = tokenPackPrice(getPlatformConfig(), request.tokens);
    return startZarinpal(
      user,
      {
        kind: "topup",
        plan: null,
        tokens: request.tokens,
        amountToman: toman,
        description: `بستهٔ ${request.tokens.toLocaleString("fa-IR")} توکن Idea2App AI`,
      },
      runtime,
    );
  }
  const plan = getEffectivePlan(request.plan);
  if (gateway === "stripe") return startStripe(user, plan);
  return startZarinpal(
    user,
    {
      kind: "plan",
      plan: plan.id,
      tokens: null,
      amountToman: resolvePlanTomanPrice(plan, runtime.crypto.usdToToman) ?? 0,
      description: `اشتراک ${plan.name} Idea2App AI (۳۰ روز)`,
    },
    runtime,
  );
}
