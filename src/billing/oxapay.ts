import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { recordAffiliateCommissionInTx } from "@/growth/affiliate";
import {
  computeLockedUsdtForInvoice,
  DEFAULT_MARKET_USD_TO_TOMAN,
  resolveAuthoritativeFxRate,
} from "@/lib/billing/exchange-rate";
import { executeRows, withTransaction } from "@/lib/db";
import type { PaymentInvoiceStatus, WorkspaceBillingCode } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { getRuntimeMultiGatewaySettings } from "@/lib/platform/settings-store";
import { applyCreditGrantInTx, type CreditWalletSnapshot } from "./wallet";
import { getCatalogItem } from "./zarinpal";

const OXAPAY_TIMEOUT_MS = 20_000;
export const OXAPAY_API_BASE_URL = "https://api.oxapay.com";
export const DEFAULT_OXAPAY_USD_TO_TOMAN = DEFAULT_MARKET_USD_TO_TOMAN;

export function oxapayAuthorityKey(trackId: string | number): string {
  return `oxapay:${String(trackId).trim()}`;
}

export function isOxaPayConfigured(): boolean {
  return Boolean(env.oxapayMerchantApiKey());
}

export async function isOxaPayConfiguredAsync(): Promise<boolean> {
  const runtime = await getRuntimeMultiGatewaySettings().catch(() => null);
  if (runtime) {
    return Boolean(runtime.oxapay.enabled && runtime.oxapay.hasMerchantApiKey);
  }
  return isOxaPayConfigured();
}

/**
 * Converts server-side catalog Toman price to USDT using the configured exchange rate.
 * Rounds up to 2 decimal places with a minimum of 1 USDT.
 */
export function tomanToUsdt(amountToman: number, usdToTomanRate?: number): number {
  if (!Number.isFinite(amountToman) || amountToman <= 0) {
    throw new HttpError(400, "مبلغ پرداختی نامعتبر است.");
  }
  const envRate = env.usdToToman();
  const rate =
    usdToTomanRate && Number.isFinite(usdToTomanRate) && usdToTomanRate >= 1_000
      ? usdToTomanRate
      : envRate >= 1_000
        ? envRate
        : DEFAULT_OXAPAY_USD_TO_TOMAN;
  return Math.max(1, Number((amountToman / rate).toFixed(2)));
}

/**
 * Computes the expected OxaPay HMAC-SHA512 hex digest for a raw JSON webhook body.
 */
export function computeOxaPayHmac(rawBody: string, merchantApiKey: string): string {
  return createHmac("sha512", merchantApiKey).update(rawBody, "utf8").digest("hex");
}

/**
 * Constant-time verification of the `hmac` header sent by OxaPay webhooks.
 */
export function verifyOxaPayHmacSignature(
  rawBody: string,
  hmacHeader: string | null | undefined,
  merchantApiKey: string,
): boolean {
  if (!hmacHeader || !merchantApiKey) return false;
  const receivedHex = hmacHeader.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(receivedHex)) return false;

  const expectedHex = computeOxaPayHmac(rawBody, merchantApiKey).toLowerCase();
  const receivedBuf = Buffer.from(receivedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (receivedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(receivedBuf, expectedBuf);
}

export interface OxaPayRuntimeOptions {
  merchantApiKey?: string;
  usdToTomanRate?: number;
  fetchImpl?: typeof fetch;
}

async function resolveOxaPayMerchantKeyAsync(options?: OxaPayRuntimeOptions): Promise<{
  merchantApiKey: string;
  usdToTomanRate?: number;
}> {
  if (options?.merchantApiKey) {
    return { merchantApiKey: options.merchantApiKey, usdToTomanRate: options.usdToTomanRate };
  }
  const runtime = await getRuntimeMultiGatewaySettings().catch(() => null);
  if (runtime?.oxapay.enabled && runtime.oxapay.merchantApiKey) {
    return {
      merchantApiKey: runtime.oxapay.merchantApiKey,
      usdToTomanRate: options?.usdToTomanRate ?? runtime.oxapay.usdToToman,
    };
  }
  const key = env.oxapayMerchantApiKey();
  if (!key) {
    throw new HttpError(503, "کلید API درگاه بین‌المللی OxaPay پیکربندی نشده است.");
  }
  return { merchantApiKey: key, usdToTomanRate: options?.usdToTomanRate };
}

interface OxaPayRequestApiResponse {
  result?: number;
  message?: string;
  trackId?: number | string;
  payLink?: string;
}

export interface RequestOxaPayPaymentInput {
  workspaceId: string;
  planOrPackCode: WorkspaceBillingCode;
  email?: string;
  callbackUrl?: string;
  returnUrl?: string;
  options?: OxaPayRuntimeOptions;
}

export interface RequestOxaPayPaymentResult {
  invoiceId: string;
  workspaceId: string;
  planOrPackCode: WorkspaceBillingCode;
  amountToman: number;
  amountUsdt: number;
  lockedFxRateToman: number;
  fxMarginPercent: number;
  trackId: string;
  paymentUrl: string;
}

/**
 * Creates a pending `payment_invoices` row from the authoritative server-side catalog,
 * locks the FX rate + margin + USDT amount on the invoice row,
 * and requests a USDT invoice from OxaPay (`POST https://api.oxapay.com/merchants/request`).
 */
export async function requestOxaPayPayment(
  input: RequestOxaPayPaymentInput,
): Promise<RequestOxaPayPaymentResult> {
  const resolved = await resolveOxaPayMerchantKeyAsync(input.options);
  const merchantApiKey = resolved.merchantApiKey;
  const item = getCatalogItem(input.planOrPackCode);
  const fx = await resolveAuthoritativeFxRate({
    overrideBaseRate: resolved.usdToTomanRate,
  });
  const amountUsdt = computeLockedUsdtForInvoice(item.amountToman, fx);
  const appUrl = env.appUrl();
  const callbackUrl = input.callbackUrl ?? `${appUrl}/api/billing/oxapay/webhook`;
  const returnUrl = input.returnUrl ?? `${appUrl}/pricing?payment=paid&gateway=oxapay`;
  const fetchFn = input.options?.fetchImpl ?? fetch;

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
        INSERT INTO payment_invoices (
          workspace_id, plan_or_pack_code, amount_toman,
          fx_rate_toman_per_usd, fx_margin_percent, amount_usdt, status
        )
        VALUES (
          ${input.workspaceId}::uuid,
          ${item.code},
          ${item.amountToman}::bigint,
          ${fx.baseRateToman}::integer,
          ${fx.marginPercent.toFixed(2)}::numeric,
          ${amountUsdt.toFixed(4)}::numeric,
          'pending'
        )
        RETURNING id
      `,
    );
    return invoice!.id;
  });

  const payload: Record<string, unknown> = {
    merchant: merchantApiKey,
    amount: amountUsdt,
    currency: "USDT",
    lifeTime: 60,
    feePaidByPayer: 1,
    underPaidCover: 1,
    callbackUrl,
    returnUrl,
    description: item.titleFa,
    orderId: invoiceId,
  };
  if (input.email) {
    payload.email = input.email;
  }

  const response = await fetchFn(`${OXAPAY_API_BASE_URL}/merchants/request`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(OXAPAY_TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as OxaPayRequestApiResponse;
  const trackId = data.result === 100 && data.trackId !== undefined ? String(data.trackId) : undefined;
  const payLink = typeof data.payLink === "string" && data.payLink.startsWith("https://") ? data.payLink : undefined;

  if (!trackId || !payLink) {
    await withTransaction(async (tx) => {
      await tx.execute(sql`
        UPDATE payment_invoices
        SET status = 'failed'
        WHERE id = ${invoiceId}::uuid AND status = 'pending'
      `);
    });
    throw new HttpError(502, "درگاه بین‌المللی OxaPay درخواست ایجاد فاکتور را نپذیرفت. لطفاً کمی بعد دوباره تلاش کنید.");
  }

  await withTransaction(async (tx) => {
    await tx.execute(sql`
      UPDATE payment_invoices
      SET authority = ${oxapayAuthorityKey(trackId)}
      WHERE id = ${invoiceId}::uuid
    `);
  });

  return {
    invoiceId,
    workspaceId: input.workspaceId,
    planOrPackCode: item.code,
    amountToman: item.amountToman,
    amountUsdt,
    lockedFxRateToman: fx.baseRateToman,
    fxMarginPercent: fx.marginPercent,
    trackId,
    paymentUrl: payLink,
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
}

interface OxaPayWebhookPayload {
  trackId?: number | string;
  status?: string;
  orderId?: string;
  txID?: string;
  amount?: number | string;
  currency?: string;
}

export interface HandleOxaPayWebhookResult {
  ok: boolean;
  status: PaymentInvoiceStatus | "ignored";
  alreadyProcessed: boolean;
  invoiceId: string | null;
  workspaceId: string | null;
  refId: string | null;
  wallet?: CreditWalletSnapshot;
}

/**
 * Strictly authenticated & idempotent OxaPay webhook processor.
 * 1. Verifies mandatory `HMAC-SHA512` signature in the `hmac` header against rawBody.
 * 2. Credits wallet ONLY when `status === "Paid"`.
 * 3. Locks `payment_invoices` by `authority = 'oxapay:<trackId>'` with `SELECT ... FOR UPDATE`
 *    to guarantee zero double-crediting.
 * 4. Records 20% 12-month affiliate commission atomically in the same transaction.
 */
export async function handleOxaPayWebhook(input: {
  rawBody: string;
  hmacHeader: string | null | undefined;
  options?: OxaPayRuntimeOptions;
}): Promise<HandleOxaPayWebhookResult> {
  const { merchantApiKey } = await resolveOxaPayMerchantKeyAsync(input.options);
  if (!verifyOxaPayHmacSignature(input.rawBody, input.hmacHeader, merchantApiKey)) {
    throw new HttpError(401, "امضای HMAC وبهوک OxaPay نامعتبر است.");
  }

  let payload: OxaPayWebhookPayload;
  try {
    payload = JSON.parse(input.rawBody) as OxaPayWebhookPayload;
  } catch {
    throw new HttpError(400, "بدنه JSON وبهوک OxaPay معتبر نیست.");
  }

  const rawTrackId = payload.trackId !== undefined && payload.trackId !== null ? String(payload.trackId).trim() : "";
  const webhookStatus = String(payload.status ?? "").trim();
  if (!rawTrackId) {
    throw new HttpError(400, "شناسه trackId در وبهوک OxaPay وجود ندارد.");
  }

  // Only credit wallet on exact "Paid" status; acknowledge intermediate states safely.
  if (webhookStatus !== "Paid") {
    if (webhookStatus === "Expired" || webhookStatus === "Failed") {
      const authority = oxapayAuthorityKey(rawTrackId);
      await withTransaction(async (tx) => {
        await tx.execute(sql`
          UPDATE payment_invoices
          SET status = 'failed'
          WHERE authority = ${authority} AND status = 'pending'
        `);
      });
      return {
        ok: true,
        status: "failed",
        alreadyProcessed: false,
        invoiceId: payload.orderId ?? null,
        workspaceId: null,
        refId: null,
      };
    }

    return {
      ok: true,
      status: "ignored",
      alreadyProcessed: false,
      invoiceId: payload.orderId ?? null,
      workspaceId: null,
      refId: null,
    };
  }

  const authority = oxapayAuthorityKey(rawTrackId);

  return withTransaction(async (tx) => {
    const [invoice] = await executeRows<RawInvoiceRow>(
      tx,
      sql`
        SELECT id, workspace_id, plan_or_pack_code, amount_toman, authority, ref_id, status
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
      };
    }

    const catalogItem = getCatalogItem(invoice.plan_or_pack_code);
    const refId = (payload.txID && String(payload.txID).trim()) || rawTrackId;

    // Crypto (USDT) payments are already USD-denominated, so mark `hedged_at = now()`.
    await tx.execute(sql`
      UPDATE payment_invoices
      SET status = 'paid',
          ref_id = ${refId},
          paid_at = now(),
          hedged_at = now()
      WHERE id = ${invoice.id}::uuid
    `);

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

    // Hook 20% 12-month affiliate commission atomically inside the same transaction.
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
    };
  });
}
