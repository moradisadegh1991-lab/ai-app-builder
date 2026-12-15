import { randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { activePlan, effectiveTokenLimits } from "../billing/subscription";
import { db } from "../db";
import { HttpError } from "../http";
import { queryRows } from "./sql";
import { convertLegacyBonus } from "../billing/token-credits";
import { effectiveRunHardCapToman, hardRunCapToman } from "./hard-cap";

export { effectiveRunHardCapToman, hardRunCapToman };

async function execRows<T>(executor: { execute(query: SQL): Promise<unknown> }, query: SQL): Promise<T[]> {
  const result = await executor.execute(query);
  return (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as T[];
}

export function tokenReservation(
  system: string,
  prompt: string,
  maxOutputTokens: number,
  images: { data: string }[] = [],
) {
  // Reserve conservatively in UTF-8 bytes. Image decoding/tokenization is model-specific;
  // reserve 4096 per image and always settle with the provider's measured usage.
  return Buffer.byteLength(system + prompt, "utf8") + maxOutputTokens + images.length * 4096;
}
type MoneyReservation = { projectId?: string; amount: number };
export interface RunReservationPolicy {
  runHardCapToman?: number;
  maxGatewayCalls?: number;
}
const moneyKeys = ["platform_day", "platform_month", "user_day", "user_month", "project_day", "project_month", "run"] as const;

/** Limits are explicit administrator configuration; never infer financial limits from plan prices. */
export function moneyLimits(raw: string | undefined, free: boolean): Record<string, number> | null {
  try {
    const config = JSON.parse(raw ?? "") as { common?: Record<string, unknown>; free?: Record<string, unknown> };
    const common = config.common, trial = config.free;
    if (!common || !trial) return null;
    const limits: Record<string, number> = {};
    for (const k of moneyKeys) {
      const v = common[k], f = trial[k];
      if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > 999_999_999_999 ||
          typeof f !== "number" || !Number.isSafeInteger(f) || f < 0 || f > 999_999_999_999) return null;
      // Platform limits are shared; a free user cannot lower the platform-wide cap for others.
      limits[k] = free && !k.startsWith("platform_") ? Math.min(v, f) : v;
    }
    return limits;
  } catch { return null; }
}
export async function reserveUsage(
  userId: string,
  runId: string | undefined,
  tokens: number,
  platform: boolean,
  money?: MoneyReservation,
  policy?: RunReservationPolicy,
) {
  const id = randomUUID();
  const { plan, isDeveloper } = await activePlan(userId);
  const runHardCap = platform ? effectiveRunHardCapToman(policy?.runHardCapToman) : null;
  const maxGatewayCalls = policy?.maxGatewayCalls ?? null;
  if (maxGatewayCalls !== null) {
    if (!Number.isSafeInteger(maxGatewayCalls) || maxGatewayCalls < 1 || maxGatewayCalls > 20) {
      throw new HttpError(400, "سقف تعداد تماس با مدل باید عددی صحیح و مثبت باشد.");
    }
    if (!runId) {
      throw new HttpError(409, "محدودیت تعداد تماس مدل فقط برای اجرای دارای شناسهٔ اجرا (runId) قابل اعمال است.");
    }
  }
  if (runHardCap !== null) {
    if (!runId) {
      throw new HttpError(409, "سقف هزینهٔ تجمعی فقط برای اجرای دارای شناسهٔ اجرا (runId) قابل اعمال است.");
    }
    if (!money || !Number.isSafeInteger(money.amount) || money.amount < 1) {
      throw new HttpError(503, "هزینهٔ تخمینی این تماس برای کنترل سقف تجمعی قابل تأیید نیست.");
    }
  }
  // Developer accounts are exempt from internal token, monetary, and cumulative workflow caps,
  // UNLESS an explicit run hard cap (global or per-run) or per-run call budget is configured.
  if (isDeveloper) {
    const reservedToman = platform && money && Number.isSafeInteger(money.amount) && money.amount > 0 ? money.amount : null;
    if ((runHardCap !== null || maxGatewayCalls !== null) && runId) {
      if (runHardCap !== null && reservedToman === null) {
        throw new HttpError(503, "هزینهٔ تخمینی این تماس برای کنترل سقف تجمعی قابل تأیید نیست.");
      }
      const outcome = await db().transaction(async (tx) => {
        // Acquire the advisory lock in its own statement BEFORE querying usage_reservations so
        // PostgreSQL READ COMMITTED takes a fresh snapshot after any concurrent writer commits.
        await tx.execute(sql`select pg_advisory_xact_lock(19871205)`);
        const [summary] = await execRows<{ total_calls: string | number; has_unpriced: boolean; used: string | number }>(
          tx,
          sql`select
            count(*) filter (where u.run_id = ${runId}::uuid)::bigint as total_calls,
            exists (
              select 1 from usage_reservations u2
              where u2.run_id = ${runId}::uuid
                and u2.used_platform_key
                and u2.state <> 'released'
                and u2.reserved_toman is null
            ) as has_unpriced,
            coalesce(sum(u.reserved_toman) filter (
              where u.run_id = ${runId}::uuid
                and u.used_platform_key
                and u.state <> 'released'
                and u.reserved_toman is not null
            ), 0)::bigint as used
          from usage_reservations u`,
        );
        const totalCalls = Number(summary?.total_calls ?? 0);
        if (maxGatewayCalls !== null && (!Number.isSafeInteger(totalCalls) || totalCalls >= maxGatewayCalls)) {
          return { allowed: false, reason: "max_calls" as const };
        }
        const used = Number(summary?.used ?? 0);
        if (
          runHardCap !== null &&
          (summary?.has_unpriced || !Number.isSafeInteger(used) || used + reservedToman! > runHardCap)
        ) {
          return { allowed: false, reason: "hard_cap" as const };
        }
        const rows = await execRows<{ allowed: boolean }>(
          tx,
          sql`select reserve_ai_usage_exempt(
            ${id}::uuid,${userId}::uuid,${money?.projectId ?? null}::uuid,${runId}::uuid,
            ${tokens},${platform},${reservedToman}::bigint) as allowed`,
        );
        return { allowed: Boolean(rows[0]?.allowed), reason: null };
      });
      if (outcome.reason === "max_calls") {
        throw new HttpError(
          429,
          `سقف تعداد تماس با مدل برای این اجرا (${maxGatewayCalls!.toLocaleString("fa-IR")} تماس) تکمیل شده است.`,
        );
      }
      if (outcome.reason === "hard_cap") {
        throw new HttpError(
          429,
          `سقف هزینهٔ تجمعی این اجرا (${runHardCap!.toLocaleString("fa-IR")} تومان) با احتساب رزروهای تسویه‌نشده پر شده است.`,
        );
      }
      if (!outcome.allowed) {
        throw new HttpError(409, "امکان ثبت رزرو مصرف برای این اجرا وجود ندارد؛ وضعیت اجرا یا حساب را بررسی کنید.");
      }
      return id;
    }
    const rows = await queryRows<{ allowed: boolean }>(sql`select reserve_ai_usage_exempt(
      ${id}::uuid,${userId}::uuid,${money?.projectId ?? null}::uuid,${runId ?? null}::uuid,
      ${tokens},${platform},${reservedToman}::bigint) as allowed`);
    if (!rows[0]?.allowed) {
      throw new HttpError(409, "امکان ثبت رزرو مصرف برای این اجرا وجود ندارد؛ وضعیت اجرا یا حساب را بررسی کنید.");
    }
    return id;
  }
  // Legacy per-window bonus tokens become a consumable credit balance before admission.
  if (platform) await convertLegacyBonus(userId);
  if (platform && (!money || !Number.isSafeInteger(money.amount) || money.amount < 1))
    throw new HttpError(503, "هزینهٔ این مدل قابل تأیید نیست؛ تنظیمات قیمت را بررسی کنید.");
  const limits = platform ? moneyLimits(process.env.AI_TOMAN_LIMITS_JSON, plan.id === "free") : null;
  if (platform && !limits) throw new HttpError(503, "سقف هزینهٔ سرویس تنظیم نشده است؛ لطفاً بعداً تلاش کنید.");
  if (limits && runHardCap !== null) {
    limits.run = Math.min(limits.run, runHardCap);
  }
  const { windowTokens, weeklyTokens } = effectiveTokenLimits(userId, plan, isDeveloper);
  const guarded = (runHardCap !== null || maxGatewayCalls !== null) && runId;
  if (guarded) {
    const outcome = await db().transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(19871205)`);
      const [summary] = await execRows<{ total_calls: string | number; has_unpriced: boolean; used: string | number }>(
        tx,
        sql`select
          count(*) filter (where u.run_id = ${runId}::uuid)::bigint as total_calls,
          exists (
            select 1 from usage_reservations u2
            where u2.run_id = ${runId}::uuid
              and u2.used_platform_key
              and u2.state <> 'released'
              and u2.reserved_toman is null
          ) as has_unpriced,
          coalesce(sum(u.reserved_toman) filter (
            where u.run_id = ${runId}::uuid
              and u.used_platform_key
              and u.state <> 'released'
              and u.reserved_toman is not null
          ), 0)::bigint as used
        from usage_reservations u`,
      );
      const totalCalls = Number(summary?.total_calls ?? 0);
      if (maxGatewayCalls !== null && (!Number.isSafeInteger(totalCalls) || totalCalls >= maxGatewayCalls)) {
        return { allowed: false, reason: "max_calls" as const };
      }
      const used = Number(summary?.used ?? 0);
      if (
        runHardCap !== null &&
        (summary?.has_unpriced || !Number.isSafeInteger(used) || used + money!.amount > runHardCap)
      ) {
        return { allowed: false, reason: "hard_cap" as const };
      }
      const rows = platform
        ? await execRows<{ allowed: boolean }>(
            tx,
            sql`select reserve_ai_money(${id}::uuid,${userId}::uuid,${money!.projectId ?? null}::uuid,${runId}::uuid,
              ${tokens},${windowTokens}::bigint,${weeklyTokens}::bigint,${money!.amount}::bigint,${JSON.stringify(limits)}::jsonb) as allowed`,
          )
        : await execRows<{ allowed: boolean }>(
            tx,
            sql`select reserve_ai_usage(${id}::uuid,${userId}::uuid,${runId}::uuid,
              ${tokens},false,${windowTokens}::bigint,${weeklyTokens}::bigint) as allowed`,
          );
      return { allowed: Boolean(rows[0]?.allowed), reason: null };
    });
    if (outcome.reason === "max_calls") {
      throw new HttpError(
        429,
        `سقف تعداد تماس با مدل برای این اجرا (${maxGatewayCalls!.toLocaleString("fa-IR")} تماس) تکمیل شده است.`,
      );
    }
    if (!outcome.allowed) throw new HttpError(429, "بودجهٔ باقی‌مانده کافی نیست یا مصرف قبلی نیاز به بررسی دارد.");
    return id;
  }
  const rows = platform
    ? await queryRows<{ allowed: boolean }>(sql`select reserve_ai_money(${id}::uuid,${userId}::uuid,${money!.projectId ?? null}::uuid,${runId ?? null}::uuid,
        ${tokens},${windowTokens}::bigint,${weeklyTokens}::bigint,${money!.amount}::bigint,${JSON.stringify(limits)}::jsonb) as allowed`)
    : await queryRows<{ allowed: boolean }>(sql`select reserve_ai_usage(${id}::uuid,${userId}::uuid,${runId ?? null}::uuid,
        ${tokens},false,${windowTokens}::bigint,${weeklyTokens}::bigint) as allowed`);
  if (!rows[0]?.allowed) throw new HttpError(429, "سهمیهٔ طرح و موجودی توکن خریداری‌شده کافی نیست یا مصرف قبلی نیاز به بررسی دارد.");
  return id;
}
export async function settleUsage(
  id: string,
  details: {
    projectId?: string;
    provider: string;
    model: string;
    purpose: string;
    inputTokens: number;
    outputTokens: number;
    runId?: string;
    role?: string;
    stepKey?: string;
    requestId?: string;
    gateway?: string;
    estimatedCostToman?: number | null;
    tariffSnapshot?: { inputTomanPerMillion: number; outputTomanPerMillion: number; updatedAt: string; source: string } | null;
  },
) {
  // A single statement prevents a retry from recording usage twice.
  // A credit-funded reservation debited its full held size; the settle entry returns the
  // unused part (or charges the excess) so the ledger matches measured usage.
  // Wallet-funded reservations settle their Toman hold delta in `wallet_ledger`.
  const actualTokens = details.inputTokens + details.outputTokens;
  const settledToman =
    typeof details.estimatedCostToman === "number" && Number.isSafeInteger(details.estimatedCostToman) && details.estimatedCostToman >= 0
      ? details.estimatedCostToman
      : null;
  await queryRows(sql`with guard as (select pg_advisory_xact_lock(19871205)),
    prior as (select tokens as held_tokens, reserved_toman as held_toman from usage_reservations where id=${id}::uuid and state='held'),
    settled as (
    update usage_reservations set state='settled',tokens=${actualTokens},
      reserved_toman=case when reserved_toman is null then null else greatest(reserved_toman, coalesce(${settledToman}::bigint,0)) end
    from guard where id=${id}::uuid and state='held' returning user_id,used_platform_key,credit_funded,wallet_funded
  ), credit as (
    insert into token_credit_ledger(user_id,tokens,kind,reference,reservation_id)
    select s.user_id,p.held_tokens-${actualTokens},'settle','settle:'||${id}::text,${id}::uuid
    from settled s cross join prior p where s.credit_funded and not s.wallet_funded and p.held_tokens<>${actualTokens}
    on conflict (reference) do nothing returning id
  ), wallet_settle as (
    insert into wallet_ledger(user_id,amount_toman,kind,reference,reservation_id,note)
    select s.user_id,p.held_toman - coalesce(${settledToman}::bigint, p.held_toman),'settle','usage_settle:'||${id}::text,${id}::uuid,${details.model}
    from settled s cross join prior p
    where s.wallet_funded and p.held_toman is not null and (p.held_toman - coalesce(${settledToman}::bigint, p.held_toman)) <> 0
    on conflict (reference) do nothing returning id
  ) insert into usage_records(user_id,project_id,provider,model,purpose,input_tokens,output_tokens,used_platform_key,credit_funded,wallet_funded,
      reservation_id,run_id,agent_role,gateway,estimated_cost_toman,tariff_snapshot,step_key,provider_request_id)
    select user_id,${details.projectId ?? null}::uuid,${details.provider},${details.model},${details.purpose},
      ${details.inputTokens},${details.outputTokens},used_platform_key,credit_funded,wallet_funded,${id}::uuid,${details.runId ?? null}::uuid,
      ${details.role ?? null},${details.gateway ?? null},${details.estimatedCostToman ?? null},
      ${details.tariffSnapshot ? JSON.stringify(details.tariffSnapshot) : null}::jsonb,
      ${details.stepKey ?? null},${details.requestId ?? null} from settled returning id`);
}
export async function releaseUsage(id: string) {
  // A released credit- or wallet-funded reservation returns its whole debit to the matching ledger.
  await queryRows(sql`with released as (
      update usage_reservations set state='released' where id=${id}::uuid and state='held'
      returning id,user_id,tokens,reserved_toman,credit_funded,wallet_funded
    ), refund_credit as (
      insert into token_credit_ledger(user_id,tokens,kind,reference,reservation_id)
      select user_id,tokens,'refund','release:'||id::text,id from released where credit_funded and not wallet_funded
      on conflict (reference) do nothing returning id
    ), refund_wallet as (
      insert into wallet_ledger(user_id,amount_toman,kind,reference,reservation_id,note)
      select user_id,reserved_toman,'refund','usage_refund:'||id::text,id,'Cancelled call refund'
      from released where wallet_funded and reserved_toman is not null and reserved_toman > 0
      on conflict (reference) do nothing returning id
    ) select id from released`);
}
