import { sql } from "drizzle-orm";
import { HttpError } from "../http";
import { queryRows } from "../workflows/sql";
import type { ClientQuote, FinanceCommand } from "./contracts";
import { priceForMargin, toRial } from "./money";

export function financeOrdersEnabled() {
  return process.env.IDEAAPP_FINANCE_ORDERS === "1";
}

export function requireFinanceOrders() {
  if (!financeOrdersEnabled()) throw new HttpError(404, "این خدمت در دسترس نیست.");
}

function reject(message: string): never {
  throw new HttpError(409, message);
}

export async function financeCommandForAdmin(actor: string, input: FinanceCommand) {
  const cmd = input;
  let rows: { id: string }[];
  switch (cmd.action) {
    case "tariff": {
      const min = toRial(cmd.minCostToman, "TOMAN");
      const max = toRial(cmd.maxCostToman, "TOMAN");
      if (max < min) throw new HttpError(400, "حداکثر هزینه باید از حداقل کمتر نباشد.");
      rows = await queryRows(sql`insert into finance_tariffs
        (reference,service,cadence,title,details,min_cost_rial,max_cost_rial,min_rial,max_rial,margin_bps,created_by)
        values (${cmd.reference},${cmd.service},${cmd.cadence},${cmd.title},${cmd.details},${String(min)}::bigint,${String(max)}::bigint,
          ${String(priceForMargin(min, cmd.marginBps))}::bigint,${String(priceForMargin(max, cmd.marginBps))}::bigint,${cmd.marginBps},${actor}::uuid)
        on conflict (reference) do nothing returning id`);
      break;
    }
    case "expense": {
      if ((cmd.allocation === "direct") !== Boolean(cmd.projectId) ||
          (cmd.endOn && (cmd.cadence !== "monthly" || cmd.endOn < cmd.startOn)) ||
          (cmd.supportMinutes !== undefined && cmd.category !== "support"))
        throw new HttpError(400, "پروژه، دوره یا زمان پشتیبانی با نوع هزینه سازگار نیست.");
      rows = await queryRows(sql`insert into finance_expenses
        (reference,project_id,category,title,amount_rial,cadence,start_on,end_on,support_minutes,allocation,created_by)
        values (${cmd.reference},${cmd.projectId ?? null}::uuid,${cmd.category},${cmd.title},${String(toRial(cmd.amountToman, "TOMAN"))}::bigint,
          ${cmd.cadence},${cmd.startOn}::date,${cmd.endOn ?? null}::date,${cmd.supportMinutes ?? null},${cmd.allocation},${actor}::uuid)
        on conflict (reference) do nothing returning id`);
      break;
    }
    case "quote": {
      requireFinanceOrders();
      const agreed = String(toRial(cmd.agreementToman, "TOMAN"));
      rows = await queryRows(sql`insert into finance_quotes
        (reference,project_id,project_name,owner_id,tariff_id,tariff_revision,service,scope,project_spec,project_template,
          min_rial,max_rial,agreed_rial,expires_at,created_by)
        select ${cmd.reference},p.id,p.name,p.user_id,t.id,t.revision,t.service,
          jsonb_build_object('title',t.title,'included',concat(t.details,chr(10),${cmd.scope}::text),'optional',${cmd.optional}::text,'reason',${cmd.reason}::text),
          p.spec,p.template,t.min_rial,t.max_rial,${agreed}::bigint,now()+make_interval(days=>${cmd.validDays}),${actor}::uuid
        from projects p cross join finance_tariffs t
        where p.id=${cmd.projectId}::uuid and p.spec_approved_at is not null and p.spec is not null
          and t.id=${cmd.tariffId}::uuid and t.service='build' and t.cadence='once'
          and ${agreed}::bigint between t.min_rial and t.max_rial
        on conflict (reference) do nothing returning id`);
      if (!rows.length) reject("مرجع تکراری است یا نقشهٔ تأییدشده، تعرفهٔ ساخت و مبلغ توافقی معتبر نیستند.");
      break;
    }
    case "receipt": {
      rows = await queryRows(sql`select id from finance_record_receipt(
        ${cmd.reference},${cmd.quoteId}::uuid,${String(toRial(cmd.amountToman, "TOMAN"))}::bigint,
        ${cmd.receivedOn}::date,${actor}::uuid) as receipt(id) where id is not null`);
      if (!rows.length) reject("سند تکراری است یا تاریخ، قرارداد قابل‌وصول یا ماندهٔ دریافت معتبر نیست.");
      break;
    }
    case "confirm": {
      if (cmd.usageId ? cmd.usageDay || cmd.model : !cmd.usageDay || !cmd.model)
        throw new HttpError(400, "شناسهٔ مصرف یا روز و مدل را وارد کنید.");
      const target = cmd.usageId
        ? sql`select u.id as usage_id, (u.created_at at time zone 'Asia/Tehran')::date as usage_day, regexp_replace(lower(u.model),'^(google|moonshotai|anthropic|openai)/','') as model, 'request'::text as mode
              from usage_records u
              where u.id=${cmd.usageId}::uuid and u.provider='arvan' and u.used_platform_key
              and (u.provider_request_id is null or not exists (
                select 1 from usage_records previous
                where previous.provider='arvan' and previous.used_platform_key
                  and previous.gateway is not distinct from u.gateway and previous.provider_request_id=u.provider_request_id
                  and (previous.created_at,previous.id)<(u.created_at,u.id)))`
        : sql`select null::uuid as usage_id,${cmd.usageDay ?? null}::date as usage_day,regexp_replace(lower(${cmd.model ?? ""}::text),'^(google|moonshotai|anthropic|openai)/','') as model,'day_model'::text as mode`;
      rows = await queryRows(sql`with target as (${target}), confirmed as (
        select finance_confirm_arvan(${cmd.reference},${cmd.lineKey},t.mode,t.usage_id,t.usage_day,t.model,
          ${String(toRial(cmd.amount, cmd.unit))}::bigint,${cmd.unit},${actor}::uuid) as id from target t
        ) select id from confirmed where id is not null`);
      if (!rows.length) reject("سند تکراری است، مصرف معتبر نیست یا برای این روز و مدل تطبیق هم‌پوشان وجود دارد.");
      break;
    }
  }
  if (!rows.length) reject("این مرجع قبلاً ثبت شده است.");
  return rows[0];
}

export async function listClientQuotes(ownerId: string, projectId: string) {
  return queryRows<ClientQuote>(sql`select q.id,q.reference,q.currency,q.tariff_revision::text as "tariffRevision",
    q.scope->>'title' as title,q.scope->>'included' as included,q.scope->>'optional' as optional,q.scope->>'reason' as reason,
    q.min_rial::text as "minimumRial",q.max_rial::text as "maximumRial",q.agreed_rial::text as "agreedRial",
    q.monthly_rial::text as "monthlyRial",to_json(q.expires_at)#>>'{}' as "expiresAt",to_json(q.accepted_at)#>>'{}' as "acceptedAt",
    (p.spec_approved_at is not null and p.spec=q.project_spec and p.template::text=q.project_template) as "scopeCurrent",
    coalesce(q.fulfilled_run_id,r.id) as "runId",case when q.fulfilled_at is not null then 'succeeded' else r.status end as "runStatus",
    bill.agreed_rial::text as "billedRial",
    coalesce((select sum(amount_rial) from finance_receipts where quote_id=q.id),0)::text as "receivedRial"
    from finance_quotes q join projects p on p.id=q.project_id and p.user_id=q.owner_id
    left join workflow_runs r on r.finance_quote_id=q.id
    left join finance_billable_orders bill on bill.id=q.id
    where q.project_id=${projectId}::uuid and q.owner_id=${ownerId}::uuid order by q.created_at desc,q.id desc`);
}

export async function acceptFinanceQuote(ownerId: string, projectId: string, quoteId: string) {
  const rows = await queryRows<{ acceptedAt: string }>(sql`update finance_quotes q
    set accepted_at=coalesce(q.accepted_at,now())
    from projects p where q.id=${quoteId}::uuid and q.project_id=${projectId}::uuid and q.owner_id=${ownerId}::uuid
      and p.id=q.project_id and p.user_id=q.owner_id
      and (q.accepted_at is not null or (q.expires_at>now() and p.spec_approved_at is not null
        and p.spec=q.project_spec and p.template::text=q.project_template))
    returning to_json(q.accepted_at)#>>'{}' as "acceptedAt"`);
  if (!rows.length) reject("پیش‌فاکتور در دسترس نیست، منقضی شده یا دامنهٔ پروژه تغییر کرده است.");
  return rows[0];
}

export async function findFinanceRun(ownerId: string, projectId: string, quoteId: string) {
  const [run] = await queryRows<{ id: string }>(sql`select coalesce(q.fulfilled_run_id,r.id) as id
    from finance_quotes q join projects p on p.id=q.project_id and p.user_id=q.owner_id
    left join workflow_runs r on r.finance_quote_id=q.id
    where q.id=${quoteId}::uuid and q.project_id=${projectId}::uuid and q.owner_id=${ownerId}::uuid
      and (q.fulfilled_run_id is not null or r.id is not null)`);
  return run;
}
