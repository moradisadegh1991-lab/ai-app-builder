import { sql } from "drizzle-orm";
import { recordAffiliateCommissionInTx } from "@/growth/affiliate";
import { executeRows, withTransaction } from "@/lib/db";
import type { PaymentInvoiceStatus, WorkspaceBillingCode } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { getRuntimeMultiGatewaySettings } from "@/lib/platform/settings-store";
import { applyCreditGrantInTx, type CreditWalletSnapshot } from "./wallet";
import { checkAndSendFxHedgingAlert, getCatalogItem } from "./zarinpal";

const ZIBAL_TIMEOUT_MS = 20_000;
export const ZIBAL_API_BASE_URL = "https://gateway.zibal.ir";

export function zibalAuthorityKey(trackId: string | number): string {
  return `zibal:${String(trackId).trim()}`;
}

/**
 * Exact Toman -> Rial conversion required by Zibal (Shaparak) API.
 * 1 Toman = 10 Rials.
 */
export function tomanToRial(amountToman: number): number {
  if (!Number.isFinite(amountToman) || amountToman <= 0) {
    throw new HttpError(400, "مبلغ پرداختی نامعتبر است.");
  }
  return Math.round(amountToman) * 10;
}

export interface ZibalRuntimeOptions {
  merchantId?: string;
  sandbox?: boolean;
  fetchImpl?: typeof fetch;
}

async function resolveZibalMerchantAsync(options?: ZibalRuntimeOptions): Promise<string> {
  if (options?.merchantId) return options.merchantId;
  if (options?.sandbox) return "zibal";
  const runtime = await getRuntimeMultiGatewaySettings().catch(() => null);
  if (runtime?.zibal.enabled && (runtime.zibal.merchantId || runtime.zibal.sandbox)) {
    return runtime.zibal.merchantId || "zibal";
  }
  const sandbox = env.zibalSandbox();
  const configured = env.zibalMerchantId();
  const merchant = configured || (sandbox ? "zibal" : undefined);
  if (!merchant) {
    throw new HttpError(503, "شناسه پذیرنده درگاه زیبال پیکربندی نشده است.");
  }
  return merchant;
}

export function isZibalConfigured(): boolean {
  return Boolean(env.zibalMerchantId() || env.zibalSandbox());
}

export async function isZibalConfiguredAsync(): Promise<boolean> {
  const runtime = await getRuntimeMultiGatewaySettings().catch(() => null);
  if (runtime) {
    return Boolean(runtime.zibal.enabled && (runtime.zibal.hasMerchantId || runtime.zibal.sandbox));
  }
  return isZibalConfigured();
}

interface ZibalRequestApiResponse {
  trackId?: number | string;
  result?: number;
  message?: string;
}

interface ZibalVerifyApiResponse {
  result?: number;
  message?: string;
  amount?: number;
  refNumber?: number | string;
  cardNumber?: string;
  status?: number;
}

export interface RequestZibalPaymentInput {
  workspaceId: string;
  planOrPackCode: WorkspaceBillingCode;
  callbackUrl?: string;
  mobile?: string;
  options?: ZibalRuntimeOptions;
}

export interface RequestZibalPaymentResult {
  invoiceId: string;
  workspaceId: string;
  planOrPackCode: WorkspaceBillingCode;
  amountToman: number;
  amountRial: number;
  trackId: string;
  paymentUrl: string;
}

/**
 * Creates a pending `payment_invoices` row from the authoritative server-side catalog
 * and initiates a Zibal payment request (`POST https://gateway.zibal.ir/v1/request`).
 */
export async function requestZibalPayment(
  input: RequestZibalPaymentInput,
): Promise<RequestZibalPaymentResult> {
  const merchant = await resolveZibalMerchantAsync(input.options);
  const item = getCatalogItem(input.planOrPackCode);
  const amountRial = tomanToRial(item.amountToman);
  const callbackUrl = input.callbackUrl ?? `${env.appUrl()}/api/billing/zibal/callback`;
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
        INSERT INTO payment_invoices (workspace_id, plan_or_pack_code, amount_toman, status)
        VALUES (${input.workspaceId}::uuid, ${item.code}, ${item.amountToman}::bigint, 'pending')
        RETURNING id
      `,
    );
    return invoice!.id;
  });

  const payload: Record<string, unknown> = {
    merchant,
    amount: amountRial,
    callbackUrl,
    description: item.titleFa,
    orderId: invoiceId,
  };
  if (input.mobile) {
    payload.mobile = input.mobile;
  }

  const response = await fetchFn(`${ZIBAL_API_BASE_URL}/v1/request`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(ZIBAL_TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as ZibalRequestApiResponse;
  const trackId = data.result === 100 && data.trackId !== undefined ? String(data.trackId) : undefined;

  if (!trackId) {
    await withTransaction(async (tx) => {
      await tx.execute(sql`
        UPDATE payment_invoices
        SET status = 'failed'
        WHERE id = ${invoiceId}::uuid AND status = 'pending'
      `);
    });
    throw new HttpError(502, "درگاه پرداخت زیبال درخواست ایجاد تراکنش را نپذیرفت. لطفاً کمی بعد دوباره تلاش کنید.");
  }

  await withTransaction(async (tx) => {
    await tx.execute(sql`
      UPDATE payment_invoices
      SET authority = ${zibalAuthorityKey(trackId)}
      WHERE id = ${invoiceId}::uuid
    `);
  });

  return {
    invoiceId,
    workspaceId: input.workspaceId,
    planOrPackCode: item.code,
    amountToman: item.amountToman,
    amountRial,
    trackId,
    paymentUrl: `${ZIBAL_API_BASE_URL}/start/${encodeURIComponent(trackId)}`,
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

export interface VerifyZibalPaymentInput {
  trackId: string | number;
  success?: string | number | boolean;
  options?: ZibalRuntimeOptions;
}

export interface VerifyZibalPaymentResult {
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
 * Strictly idempotent Zibal payment verification (`POST https://gateway.zibal.ir/v1/verify`).
 * Locks `payment_invoices` by `authority = 'zibal:<trackId>'` with `SELECT ... FOR UPDATE`,
 * prevents double-crediting, credits workspace wallet atomically, records 20% affiliate commission,
 * and triggers FX Hedging Telegram alerts when crossing 20M Toman tranches.
 */
export async function verifyZibalPayment(
  input: VerifyZibalPaymentInput,
): Promise<VerifyZibalPaymentResult> {
  const rawTrackId = String(input.trackId ?? "").trim();
  if (!rawTrackId) {
    return { ok: false, status: "failed", alreadyProcessed: false, invoiceId: null, workspaceId: null, refId: null };
  }

  const merchant = await resolveZibalMerchantAsync(input.options);
  const fetchFn = input.options?.fetchImpl ?? fetch;
  const authority = zibalAuthorityKey(rawTrackId);

  const txResult = await withTransaction(async (tx) => {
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
    const invoiceAmountToman = Number(invoice.amount_toman);
    const expectedRial = tomanToRial(catalogItem.amountToman);
    const callbackSucceeded =
      input.success === undefined ||
      input.success === true ||
      String(input.success) === "1" ||
      String(input.success).toLowerCase() === "true";

    if (!callbackSucceeded || invoiceAmountToman !== catalogItem.amountToman) {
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

    const numericTrack = Number(rawTrackId);
    const response = await fetchFn(`${ZIBAL_API_BASE_URL}/v1/verify`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        merchant,
        trackId: Number.isSafeInteger(numericTrack) ? numericTrack : rawTrackId,
      }),
      signal: AbortSignal.timeout(ZIBAL_TIMEOUT_MS),
    });
    const verifyData = (await response.json().catch(() => ({}))) as ZibalVerifyApiResponse;

    const validCode = verifyData.result === 100 || verifyData.result === 201;
    const validAmount = verifyData.amount === undefined || Number(verifyData.amount) === expectedRial;
    if (!validCode || !validAmount) {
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

    const refId =
      verifyData.refNumber !== undefined && verifyData.refNumber !== null
        ? String(verifyData.refNumber)
        : rawTrackId;

    await tx.execute(sql`
      UPDATE payment_invoices
      SET status = 'paid',
          ref_id = ${refId},
          paid_at = now()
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
