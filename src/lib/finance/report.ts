import { sql } from "drizzle-orm";
import { queryRows } from "../workflows/sql";

export interface FinanceTotals {
  sales: string;
  received: string;
  lifetimeSales: string;
  lifetimeReceived: string;
  once: string;
  monthly: string;
  unallocated: string;
  estimated: string;
  confirmed: string;
  aggregateConfirmed: string;
  unknownEstimate: number;
  unknownConfirmed: number;
  heldCount: number;
}

export interface FinanceUsageRow {
  id: string;
  projectId: string | null;
  project: string | null;
  runId: string | null;
  step: string | null;
  model: string | null;
  provider: string | null;
  requestId: string | null;
  httpStatus: string | null;
  attempt: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimateRial: string | null;
  confirmedRial: string | null;
  reservationRial: string | null;
  reservationState: string | null;
  platform: boolean;
  status: string | null;
  tariffSource: string | null;
  tariffVersion: string | null;
  at: string;
}

const dedupedUsage = sql`select u.* from usage_records u
  where (u.provider<>'arvan' or u.provider_request_id is null or not exists (
    select 1 from usage_records previous
    where previous.provider='arvan' and previous.used_platform_key=u.used_platform_key
      and previous.gateway is not distinct from u.gateway and previous.provider_request_id=u.provider_request_id
      and (previous.created_at,previous.id)<(u.created_at,u.id)
  ))`;

export async function financeReport(days: 7 | 30, projectId?: string, page = 0, asOf?: Date) {
  const pid = projectId ?? null;
  const period = sql`select local_day+1 as until_day,local_day+1-${days}::integer as from_day
    from (select (coalesce(${asOf?.toISOString() ?? null}::timestamptz,now()) at time zone 'Asia/Tehran')::date as local_day) d`;
  const scopedUsage = sql`select u.* from (${dedupedUsage}) u, period d
    where u.created_at >= (d.from_day::timestamp at time zone 'Asia/Tehran')
      and u.created_at < (d.until_day::timestamp at time zone 'Asia/Tehran')
      and (${pid}::uuid is null or u.project_id=${pid}::uuid)`;
  const scopedHolds = sql`select h.* from usage_reservations h, period d
    where h.created_at >= (d.from_day::timestamp at time zone 'Asia/Tehran')
      and h.created_at < (d.until_day::timestamp at time zone 'Asia/Tehran')
      and (${pid}::uuid is null or coalesce(h.project_id,(select wr.project_id from workflow_runs wr where wr.id=h.run_id))=${pid}::uuid)`;
  const [totals, usage, projects, tariffs, quotes, confirmations, expenses, receipts] = await Promise.all([
    queryRows<FinanceTotals>(sql`with period as (${period}),
      meter as (${scopedUsage}),
      holds as (${scopedHolds}),
      months as (
        select m::date as first_day,d.until_day,d.from_day from period d,
        generate_series(date_trunc('month',d.from_day::timestamp),date_trunc('month',(d.until_day-1)::timestamp),interval '1 month') m
      ), occurrences as (
        select e.*, day.occurs_on,m.first_day,m.until_day
        from months m join finance_expenses e on e.start_on < m.first_day+interval '1 month'
        cross join lateral (select case when e.cadence='once' then e.start_on else least(
          m.first_day + (extract(day from e.start_on)::integer-1),
          (m.first_day+interval '1 month'-interval '1 day')::date) end as occurs_on) day
        where day.occurs_on>=greatest(m.from_day,e.start_on,m.first_day) and
          day.occurs_on<least(m.until_day,(m.first_day+interval '1 month')::date) and
          (e.end_on is null or day.occurs_on<=e.end_on)
      ), participants as (
        select first_day,project_id,count(*) over(partition by first_day) as total,
               row_number() over(partition by first_day order by project_id) as position
        from (
          select distinct m.first_day,u.project_id from months m join (${dedupedUsage}) u on u.project_id is not null
          and u.created_at >= (m.first_day::timestamp at time zone 'Asia/Tehran')
          and u.created_at < (least(m.until_day,(m.first_day+interval '1 month')::date)::timestamp at time zone 'Asia/Tehran')
        ) eligible
      ), expense_shares as (
        select o.cadence,o.project_id,o.amount_rial from occurrences o where o.allocation='direct'
        union all
        select o.cadence,p.project_id,case when p.total is null then o.amount_rial else
          o.amount_rial/p.total + case when p.position <= mod(o.amount_rial,p.total) then 1 else 0 end end
        from occurrences o left join participants p on p.first_day=o.first_day and o.allocation='monthly_active_projects'
        where o.allocation<>'direct'
      ), completed as (
        select b.id,b.agreed_rial,b.finished_at from finance_billable_orders b
        where (${pid}::uuid is null or b.project_id=${pid}::uuid)
      ), receipts as (
        select fr.amount_rial,fr.received_on from finance_receipts fr join completed c on c.id=fr.quote_id
      )
      select
        coalesce((select sum(agreed_rial) from completed,period where (finished_at at time zone 'Asia/Tehran')::date>=from_day
          and (finished_at at time zone 'Asia/Tehran')::date<until_day),0)::text as sales,
        coalesce((select sum(amount_rial) from receipts,period where received_on>=from_day and received_on<until_day),0)::text as received,
        coalesce((select sum(agreed_rial) from completed),0)::text as "lifetimeSales",
        coalesce((select sum(amount_rial) from receipts),0)::text as "lifetimeReceived",
        coalesce((select sum(amount_rial) from expense_shares where cadence='once' and (${pid}::uuid is null or project_id=${pid}::uuid)),0)::text as once,
        coalesce((select sum(amount_rial) from expense_shares where cadence='monthly' and (${pid}::uuid is null or project_id=${pid}::uuid)),0)::text as monthly,
        coalesce((select sum(amount_rial) from expense_shares where project_id is null),0)::text as unallocated,
        coalesce(sum(m.estimated_cost_toman::numeric*10) filter(where m.used_platform_key),0)::text as estimated,
        (coalesce(sum(a.amount_rial),0)+coalesce((select sum(amount_rial) from finance_arvan_confirmations c,period
          where ${pid}::uuid is null and c.mode='request' and c.usage_day>=from_day and c.usage_day<until_day
          and not exists(select 1 from usage_records u where u.id=c.usage_id)),0))::text as confirmed,
        coalesce((select sum(amount_rial) from finance_arvan_confirmations,period
          where ${pid}::uuid is null and mode='day_model' and usage_day>=from_day and usage_day<until_day),0)::text as "aggregateConfirmed",
        count(*) filter(where m.used_platform_key and m.estimated_cost_toman is null)::int as "unknownEstimate",
        count(*) filter(where m.used_platform_key and a.id is null and (${pid}::uuid is not null or aggregate_match.id is null))::int as "unknownConfirmed",
        (select count(*)::int from holds where state='held' and used_platform_key) as "heldCount"
      from meter m left join finance_arvan_confirmations a on a.usage_id=m.id
      left join finance_arvan_confirmations aggregate_match on aggregate_match.mode='day_model' and m.provider='arvan'
        and aggregate_match.usage_day=(m.created_at at time zone 'Asia/Tehran')::date
        and aggregate_match.model=regexp_replace(lower(m.model),'^(google|moonshotai|anthropic|openai)/','')`),
    queryRows<FinanceUsageRow>(sql`with period as (${period}), meter as (${scopedUsage}), holds as (${scopedHolds}), attempts as (
        select u.id,u.project_id,u.run_id,u.step_key as step,u.agent_role as role,u.model,u.provider,u.provider_request_id as request_id,null::text as http_status,
          u.input_tokens,u.output_tokens,(u.estimated_cost_toman::numeric*10)::text as estimate_rial,a.amount_rial::text as confirmed_rial,
          h.reserved_toman::numeric*10 as reserved_rial,h.state as reservation_state,u.used_platform_key,
          u.tariff_snapshot->>'source' as tariff_source,u.tariff_snapshot->>'updatedAt' as tariff_version,u.created_at as at
        from meter u left join usage_reservations h on h.id=u.reservation_id
          left join finance_arvan_confirmations a on a.usage_id=u.id
        union all
        select h.id,coalesce(h.project_id,r.project_id),h.run_id,h.attempt_meta->>'step',h.attempt_meta->>'role',
          h.attempt_meta->>'model',case when h.attempt_meta is not null then 'arvan' end,h.attempt_meta->>'requestId',h.attempt_meta->>'httpStatus',
          null,null,null,null,h.reserved_toman::numeric*10,h.state,h.used_platform_key,null,null,h.created_at
        from holds h left join workflow_runs r on r.id=h.run_id
        where not exists (select 1 from usage_records u where u.reservation_id=h.id)
      ) select a.id,a.project_id as "projectId",p.name as project,a.run_id as "runId",coalesce(a.step,a.role,r.input->>'kind') as step,a.model,a.provider,
         a.request_id as "requestId",a.http_status as "httpStatus",case when a.run_id is not null then
           (row_number() over(partition by a.run_id,coalesce(a.step,a.role,r.input->>'kind') order by a.at,a.id))::int end as attempt,
         a.input_tokens as "inputTokens",a.output_tokens as "outputTokens",a.estimate_rial as "estimateRial",a.confirmed_rial as "confirmedRial",
         a.reserved_rial::text as "reservationRial",a.reservation_state as "reservationState",a.used_platform_key as platform,
         r.status,a.tariff_source as "tariffSource",a.tariff_version as "tariffVersion",a.at
      from attempts a left join projects p on p.id=a.project_id left join workflow_runs r on r.id=a.run_id
      order by a.at desc,a.id desc limit 101 offset ${page * 100}`),
    queryRows<{ id: string; name: string }>(sql`select id,name from projects order by name,id`),
    queryRows<{ id: string; revision: string; reference: string; title: string; service: string; cadence: string; min: string; max: string; minCost: string; maxCost: string; marginBps: number }>(sql`
      select id,revision::text,reference,title,service,cadence,min_rial::text as min,max_rial::text as max,min_cost_rial::text as "minCost",
        max_cost_rial::text as "maxCost",margin_bps as "marginBps"
      from finance_tariffs order by revision desc limit 100`),
    queryRows<{ id: string; reference: string; project: string; acceptedAt: string | null; status: string | null; amount: string; received: string; billable: boolean }>(sql`
      select q.id,q.reference,q.project_name as project,q.accepted_at as "acceptedAt",
      case when q.fulfilled_at is not null then 'succeeded' else r.status end as status,q.agreed_rial::text as amount,
      (q.fulfilled_at is not null) as billable,
      coalesce((select sum(amount_rial) from finance_receipts where quote_id=q.id),0)::text as received
      from finance_quotes q left join workflow_runs r on r.finance_quote_id=q.id
      where (${pid}::uuid is null or q.project_id=${pid}::uuid) order by q.created_at desc,q.id desc limit 100`),
    queryRows<{ reference: string; line: string; day: string; model: string; amount: string; mode: string; unit: string }>(sql`
      with period as (${period}) select reference,line_key as line,usage_day::text as day,model,amount_rial::text as amount,mode,entered_unit as unit
      from finance_arvan_confirmations a,period d where a.usage_day>=d.from_day and a.usage_day<d.until_day
        and ((${pid}::uuid is null) or a.usage_id in (select id from usage_records where project_id=${pid}::uuid))
      order by usage_day desc,id desc limit 100`),
    queryRows<{ id: string; reference: string; title: string; category: string; amount: string; cadence: string; project: string | null;
      allocation: string; startOn: string; endOn: string | null; supportMinutes: number | null }>(sql`
      select e.id,e.reference,e.title,e.category,e.amount_rial::text as amount,e.cadence,p.name as project,
      case when e.allocation='direct' and e.project_id is null then 'unallocated' else e.allocation end as allocation,
      e.start_on::text as "startOn",e.end_on::text as "endOn",e.support_minutes as "supportMinutes"
      from finance_expenses e left join projects p on p.id=e.project_id
      where (${pid}::uuid is null or e.project_id=${pid}::uuid or e.allocation='monthly_active_projects')
      order by e.start_on desc,e.id desc limit 100`),
    queryRows<{ id: string; reference: string; quote: string; project: string; day: string; amount: string }>(sql`
      with period as (${period}) select r.id,r.reference,q.reference as quote,q.project_name as project,r.received_on::text as day,r.amount_rial::text as amount
      from finance_receipts r join finance_quotes q on q.id=r.quote_id,period d
      where r.received_on>=d.from_day and r.received_on<d.until_day and (${pid}::uuid is null or q.project_id=${pid}::uuid)
      order by r.received_on desc,r.id desc limit 100`),
  ]);

  const totalsRow = totals[0];
  const op = BigInt(totalsRow.once) + BigInt(totalsRow.monthly);
  const sales = BigInt(totalsRow.sales);
  const estimatedProfit = totalsRow.unknownEstimate || totalsRow.heldCount ? null : sales - op - BigInt(totalsRow.estimated);
  const confirmedProfit = totalsRow.unknownConfirmed || totalsRow.heldCount ? null : sales - op - BigInt(totalsRow.confirmed) - BigInt(totalsRow.aggregateConfirmed);
  return {
    ...totalsRow,
    balance: String(BigInt(totalsRow.lifetimeSales) - BigInt(totalsRow.lifetimeReceived)),
    estimatedProfit: estimatedProfit?.toString() ?? null,
    confirmedProfit: confirmedProfit?.toString() ?? null,
    estimatedMarginBps: estimatedProfit !== null && sales > 0n ? String(estimatedProfit * 10_000n / sales) : null,
    confirmedMarginBps: confirmedProfit !== null && sales > 0n ? String(confirmedProfit * 10_000n / sales) : null,
    usage: usage.slice(0, 100), hasNext: usage.length > 100, projects, tariffs, quotes, confirmations, expenses, receipts,
  };
}
