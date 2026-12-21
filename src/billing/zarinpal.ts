import { sql } from "drizzle-orm";
import { executeRows, withTransaction } from "@/lib/db";
import type { PaymentInvoiceStatus, WorkspaceBillingCode, WorkspacePlanCode } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { getRuntimeMultiGatewaySettings } from "@/lib/platform/settings-store";
import { applyCreditGrantInTx, type CreditWalletSnapshot } from "./wallet";
import { recordAffiliateCommissionInTx } from "@/growth/affiliate";

const ZARINPAL_TIMEOUT_MS = 20_000;
const FX_ALERT_TIMEOUT_MS = 10_000;
const FX_ALERT_SETTINGS_KEY = "fx_hedging_alert_state";

export const DEFAULT_FX_HEDGE_THRESHOLD_TOMAN = 20_000_000;

export interface WorkspaceBillingCatalogItem {
  code: WorkspaceBillingCode;
  kind: "plan" | "topup";
  planCode?: Exclude<WorkspacePlanCode, "free">;
  titleFa: string;
  amountToman: number;
  credits: number;
  bucket: "monthly" | "topup";
  validityDays: number;
  rollover: boolean;
  unlimitedMembers: boolean;
  badgeRemoval: boolean;
  whiteLabel: boolean;
  priorityBuildQueue: boolean;
  requiresSubscription: boolean;
}

/**
 * Authoritative server-side Iranian Toman pricing catalog.
 * Client-supplied prices or credit quantities MUST NEVER be trusted.
 */
export const WORKSPACE_BILLING_CATALOG: Readonly<Record<WorkspaceBillingCode, WorkspaceBillingCatalogItem>> =
  Object.freeze({
    starter: {
      code: "starter",
      kind: "plan",
      planCode: "starter",
      titleFa: "اشتراک استارتر (۱۰۰ اعتبار ماهانه)",
      amountToman: 1_490_000,
      credits: 100,
      bucket: "monthly",
      validityDays: 30,
      rollover: false,
      unlimitedMembers: true,
      badgeRemoval: false,
      whiteLabel: false,
      priorityBuildQueue: false,
      requiresSubscription: false,
    },
    pro: {
      code: "pro",
      kind: "plan",
      planCode: "pro",
      titleFa: "اشتراک حرفه‌ای (۳۲۰ اعتبار ماهانه + انتقال اعتبار)",
      amountToman: 3_990_000,
      credits: 320,
      bucket: "monthly",
      validityDays: 30,
      rollover: true,
      unlimitedMembers: true,
      badgeRemoval: true,
      whiteLabel: false,
      priorityBuildQueue: false,
      requiresSubscription: false,
    },
    agency: {
      code: "agency",
      kind: "plan",
      planCode: "agency",
      titleFa: "اشتراک آژانس (۹۰۰ اعتبار ماهانه + وایت‌لیبل و صف اولویت‌دار)",
      amountToman: 9_900_000,
      credits: 900,
      bucket: "monthly",
      validityDays: 30,
      rollover: true,
      unlimitedMembers: true,
      badgeRemoval: true,
      whiteLabel: true,
      priorityBuildQueue: true,
      requiresSubscription: false,
    },
    topup_100: {
      code: "topup_100",
      kind: "topup",
      titleFa: "بسته شارژ ۱۰۰ اعتباری (اعتبار ۶ ماهه)",
      amountToman: 1_800_000,
      credits: 100,
      bucket: "topup",
      validityDays: 180,
      rollover: true,
      unlimitedMembers: true,
      badgeRemoval: false,
      whiteLabel: false,
      priorityBuildQueue: false,
      requiresSubscription: false,
    },
  });

export function getCatalogItem(code: string): WorkspaceBillingCatalogItem {
  if (!Object.prototype.hasOwnProperty.call(WORKSPACE_BILLING_CATALOG, code)) {
    throw new HttpError(400, "کد طرح یا بسته اعتباری معتبر نیست.");
  }
  return WORKSPACE_BILLING_CATALOG[code as WorkspaceBillingCode];
}

export function zarinpalBaseUrl(sandbox = env.zarinpalSandbox()): string {
  return sandbox ? "https://sandbox.zarinpal.com" : "https://payment.zarinpal.com";
}

interface ZarinpalApiResponse {
  data?: {
    code?: number;
    authority?: string;
    ref_id?: number | string;
    message?: string;
  };
  errors?: unknown;
}

export interface ZarinpalRuntimeOptions {
  merchantId?: string;
  sandbox?: boolean;
  fetchImpl?: typeof fetch;
}

async function callZarinpalV4(
  endpoint: "request.json" | "verify.json",
  payload: Record<string, unknown>,
  options?: ZarinpalRuntimeOptions,
): Promise<ZarinpalApiResponse> {
  const runtime = !options?.merchantId ? await getRuntimeMultiGatewaySettings().catch(() => null) : null;
  const merchantId =
    options?.merchantId ??
    (runtime?.zarinpal.enabled && runtime.zarinpal.merchantId ? runtime.zarinpal.merchantId : undefined) ??
    env.zarinpalMerchantId();
  if (!merchantId) {
    throw new HttpError(503, "شناسه پذیرنده درگاه زرین‌پال پیکربندی نشده است.");
  }
  const sandbox = options?.sandbox ?? runtime?.zarinpal.sandbox ?? env.zarinpalSandbox();
  const fetchFn = options?.fetchImpl ?? fetch;
  const response = await fetchFn(`${zarinpalBaseUrl(sandbox)}/pg/v4/payment/${endpoint}`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      merchant_id: merchantId,
      ...payload,
    }),
    signal: AbortSignal.timeout(ZARINPAL_TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as ZarinpalApiResponse;
  return data;
}

export interface CreateZarinpalPaymentInput {
  workspaceId: string;
  planOrPackCode: WorkspaceBillingCode;
  callbackUrl?: string;
  email?: string;
  mobile?: string;
  options?: ZarinpalRuntimeOptions;
}

export interface CreateZarinpalPaymentResult {
  invoiceId: string;
  workspaceId: string;
  planOrPackCode: WorkspaceBillingCode;
  amountToman: number;
  authority: string;
  paymentUrl: string;
}

/**
 * Creates a pending `payment_invoices` record using server-side catalog pricing
 * and initiates a Zarinpal v4 payment request (`/pg/v4/payment/request.json`).
 */
export async function createZarinpalPaymentRequest(
  input: CreateZarinpalPaymentInput,
): Promise<CreateZarinpalPaymentResult> {
  const item = getCatalogItem(input.planOrPackCode);
  const sandbox = input.options?.sandbox ?? env.zarinpalSandbox();
  const callbackUrl = input.callbackUrl ?? `${env.appUrl()}/api/billing/workspace/zarinpal/callback`;

  const invoiceId = await withTransaction(async (tx) => {
    const [ws] = await executeRows<{ id: string }>(
      tx,
      sql`SELECT id FROM workspaces WHERE id = ${input.workspaceId}::uuid`,
    );
    if (!ws) {
      throw new HttpError(404, "فضای کاری موردنظر یافت نشد.");
    }
    const [invoice] = await executeRows<{ id: string }>(
      tx,
      sql`
        INSERT INTO payment_invoices (workspace_id, plan_or_pack_code, amount_toman, status)
        VALUES (${input.workspaceId}::uuid, ${item.code}, ${item.amountToman}::bigint, 'pending')
        RETURNING id
      `,
    );
    return invoice!.id;
  });

  const metadata: Record<string, string> = { order_id: invoiceId };
  if (input.email) metadata.email = input.email;
  if (input.mobile) metadata.mobile = input.mobile;

  const response = await callZarinpalV4(
    "request.json",
    {
      amount: item.amountToman,
      currency: "IRT",
      description: item.titleFa,
      callback_url: callbackUrl,
      metadata,
    },
    input.options,
  );

  const authority = response.data?.code === 100 ? response.data.authority : undefined;
  if (!authority) {
    await withTransaction(async (tx) => {
      await tx.execute(sql`
        UPDATE payment_invoices
        SET status = 'failed'
        WHERE id = ${invoiceId}::uuid AND status = 'pending'
      `);
    });
    throw new HttpError(502, "درگاه پرداخت درخواست ایجاد تراکنش را نپذیرفت. لطفاً کمی بعد دوباره تلاش کنید.");
  }

  await withTransaction(async (tx) => {
    await tx.execute(sql`
      UPDATE payment_invoices
      SET authority = ${authority}
      WHERE id = ${invoiceId}::uuid
    `);
  });

  return {
    invoiceId,
    workspaceId: input.workspaceId,
    planOrPackCode: item.code,
    amountToman: item.amountToman,
    authority,
    paymentUrl: `${zarinpalBaseUrl(sandbox)}/pg/StartPay/${authority}`,
  };
}

interface RawInvoiceRow {
  id: string;
  workspace_id: string;
  plan_or_pack_code: WorkspaceBillingCode;
  amount_toman: string | number;
  authority: string | null;
  ref_id: string | null;
  status: PaymentInvoiceStatus;
  paid_at: string | Date | null;
}

export interface VerifyZarinpalCallbackInput {
  authority: string;
  status: string;
  options?: ZarinpalRuntimeOptions;
}

export interface VerifyZarinpalCallbackResult {
  ok: boolean;
  status: PaymentInvoiceStatus;
  alreadyProcessed: boolean;
  invoiceId: string | null;
  workspaceId: string | null;
  refId: string | null;
  wallet?: CreditWalletSnapshot;
  fxAlertTriggered?: boolean;
}

/**
 * Strictly idempotent Zarinpal v4 verification callback.
 * Locks `payment_invoices` with `SELECT ... FOR UPDATE`, verifies status === 'pending',
 * confirms exact catalog amount, marks `paid`, and credits the workspace wallet atomically.
 */
export async function verifyZarinpalCallback(
  input: VerifyZarinpalCallbackInput,
): Promise<VerifyZarinpalCallbackResult> {
  const authority = input.authority.trim();
  if (!authority) {
    return { ok: false, status: "failed", alreadyProcessed: false, invoiceId: null, workspaceId: null, refId: null };
  }

  const txResult = await withTransaction(async (tx) => {
    const [invoice] = await executeRows<RawInvoiceRow>(
      tx,
      sql`
        SELECT id, workspace_id, plan_or_pack_code, amount_toman, authority, ref_id, status, paid_at
        FROM payment_invoices
        WHERE authority = ${authority}
        FOR UPDATE
      `,
    );

    if (!invoice) {
      return {
        ok: false,
        status: "failed" as const,
        alreadyProcessed: false,
        invoiceId: null,
        workspaceId: null,
        refId: null,
        justPaid: false,
      };
    }

    if (invoice.status !== "pending") {
      return {
        ok: invoice.status === "paid",
        status: invoice.status,
        alreadyProcessed: true,
        invoiceId: invoice.id,
        workspaceId: invoice.workspace_id,
        refId: invoice.ref_id,
        justPaid: false,
      };
    }

    const catalogItem = getCatalogItem(invoice.plan_or_pack_code);
    const invoiceAmount = Number(invoice.amount_toman);

    if (input.status !== "OK" || invoiceAmount !== catalogItem.amountToman) {
      await tx.execute(sql`
        UPDATE payment_invoices
        SET status = 'failed'
        WHERE id = ${invoice.id}::uuid
      `);
      return {
        ok: false,
        status: "failed" as const,
        alreadyProcessed: false,
        invoiceId: invoice.id,
        workspaceId: invoice.workspace_id,
        refId: null,
        justPaid: false,
      };
    }

    const verifyResponse = await callZarinpalV4(
      "verify.json",
      {
        amount: catalogItem.amountToman,
        authority,
      },
      input.options,
    );

    const code = verifyResponse.data?.code;
    if (code !== 100 && code !== 101) {
      await tx.execute(sql`
        UPDATE payment_invoices
        SET status = 'failed'
        WHERE id = ${invoice.id}::uuid
      `);
      return {
        ok: false,
        status: "failed" as const,
        alreadyProcessed: false,
        invoiceId: invoice.id,
        workspaceId: invoice.workspace_id,
        refId: null,
        justPaid: false,
      };
    }

    const refId = verifyResponse.data?.ref_id !== undefined ? String(verifyResponse.data.ref_id) : "";

    await tx.execute(sql`
      UPDATE payment_invoices
      SET status = 'paid',
          ref_id = ${refId},
          paid_at = now()
      WHERE id = ${invoice.id}::uuid
    `);

    // Lock workspace row to atomically update plan + credit wallet.
    await tx.execute(sql`
      SELECT id FROM workspaces WHERE id = ${invoice.workspace_id}::uuid FOR UPDATE
    `);

    let wallet: CreditWalletSnapshot;
    if (catalogItem.kind === "plan" && catalogItem.planCode) {
      await tx.execute(sql`
        UPDATE workspaces
        SET plan_code = ${catalogItem.planCode},
            plan_expires_at = GREATEST(COALESCE(plan_expires_at, now()), now()) + make_interval(days => ${catalogItem.validityDays}),
            updated_at = now()
        WHERE id = ${invoice.workspace_id}::uuid
      `);
      const grant = await applyCreditGrantInTx(tx, {
        workspaceId: invoice.workspace_id,
        amount: catalogItem.credits,
        bucket: "monthly",
        reason: "plan_renewal",
        referenceId: `invoice:${invoice.id}`,
        rollover: catalogItem.rollover,
      });
      wallet = grant.wallet;
    } else {
      const expiresAt = new Date(Date.now() + catalogItem.validityDays * 24 * 60 * 60 * 1000);
      const grant = await applyCreditGrantInTx(tx, {
        workspaceId: invoice.workspace_id,
        amount: catalogItem.credits,
        bucket: "topup",
        reason: "topup_purchase",
        referenceId: `invoice:${invoice.id}`,
        topupExpiresAt: expiresAt,
      });
      wallet = grant.wallet;
    }

    // Phase 4: Micro-Influencer Affiliate System (20% for 12 months, anti-self-referral, idempotent per invoice).
    await recordAffiliateCommissionInTx(tx, {
      workspaceId: invoice.workspace_id,
      invoiceId: invoice.id,
      amountToman: catalogItem.amountToman,
    });

    return {
      ok: true,
      status: "paid" as const,
      alreadyProcessed: false,
      invoiceId: invoice.id,
      workspaceId: invoice.workspace_id,
      refId,
      wallet,
      justPaid: true,
    };
  });

  let fxAlertTriggered = false;
  if (txResult.justPaid) {
    fxAlertTriggered = await checkAndSendFxHedgingAlert({
      fetchImpl: input.options?.fetchImpl,
    }).catch(() => false);
  }

  return {
    ok: txResult.ok,
    status: txResult.status,
    alreadyProcessed: txResult.alreadyProcessed,
    invoiceId: txResult.invoiceId,
    workspaceId: txResult.workspaceId,
    refId: txResult.refId,
    wallet: txResult.wallet,
    fxAlertTriggered,
  };
}

export interface FxHedgingAlertOptions {
  thresholdToman?: number;
  webhookUrl?: string;
  chatId?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Checks cumulative unhedged paid Toman sales in `payment_invoices`.
 * Whenever sales cross a new 20,000,000 Toman tranche, notifies the admin Telegram webhook.
 */
export async function checkAndSendFxHedgingAlert(options?: FxHedgingAlertOptions): Promise<boolean> {
  const threshold = options?.thresholdToman ?? env.fxHedgeThresholdToman() ?? DEFAULT_FX_HEDGE_THRESHOLD_TOMAN;
  const webhookUrl = options?.webhookUrl ?? env.telegramFxAlertWebhookUrl();
  const chatId = options?.chatId ?? env.telegramFxAlertChatId();
  const fetchFn = options?.fetchImpl ?? fetch;

  const state = await withTransaction(async (tx) => {
    const [sumRow] = await executeRows<{ total_toman: string | number }>(
      tx,
      sql`
        SELECT COALESCE(SUM(amount_toman), 0)::bigint AS total_toman
        FROM payment_invoices
        WHERE status = 'paid' AND hedged_at IS NULL
      `,
    );
    const unhedgedToman = Number(sumRow?.total_toman ?? 0);
    const currentTranche = Math.floor(unhedgedToman / threshold);

    const [settingRow] = await executeRows<{ value: { lastAlertedTranche?: number } }>(
      tx,
      sql`
        SELECT value
        FROM platform_settings
        WHERE key = ${FX_ALERT_SETTINGS_KEY}
        FOR UPDATE
      `,
    );
    const lastAlertedTranche = Number(settingRow?.value?.lastAlertedTranche ?? 0);

    if (currentTranche <= lastAlertedTranche || unhedgedToman < threshold) {
      return { shouldAlert: false, unhedgedToman, currentTranche };
    }

    const nextValue = JSON.stringify({
      lastAlertedTranche: currentTranche,
      lastAlertedUnhedgedToman: unhedgedToman,
      lastAlertedAt: new Date().toISOString(),
    });

    await tx.execute(sql`
      INSERT INTO platform_settings (key, value, updated_at)
      VALUES (${FX_ALERT_SETTINGS_KEY}, ${nextValue}::jsonb, now())
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value,
          updated_at = now()
    `);

    return { shouldAlert: true, unhedgedToman, currentTranche };
  });

  if (!state.shouldAlert) {
    return false;
  }

  const formattedToman = state.unhedgedToman.toLocaleString("en-US");
  const formattedThreshold = threshold.toLocaleString("en-US");
  const message =
    `⚠️ هشدار پوشش ریسک ارزی (FX Hedging)\n` +
    `مجموع فروش تومانی پوشش‌داده‌نشده به ${formattedToman} تومان رسید (عبور از پله ${state.currentTranche} × ${formattedThreshold} تومان).\n` +
    `لطفاً نسبت به تبدیل به ارز/تتر و ثبت تسویه پوشش ارزی اقدام فرمایید.`;

  if (!webhookUrl) {
    console.warn("[billing:fx-hedge]", message);
    return false;
  }

  const body: Record<string, unknown> = {
    text: message,
    unhedgedToman: state.unhedgedToman,
    thresholdToman: threshold,
    tranche: state.currentTranche,
  };
  if (chatId) {
    body.chat_id = chatId;
  }

  const res = await fetchFn(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(FX_ALERT_TIMEOUT_MS),
  });

  return res.ok;
}
