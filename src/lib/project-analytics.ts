import { createHash } from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { HttpError } from "./http";
import { validateSubdomain } from "./managed-hosting-domain";
import { queryRows } from "./workflows/sql";

export const ANALYTICS_EVENT_TYPES = ["pageview", "form_submit", "order", "cta_click"] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export interface ProjectAnalyticsDailyPoint {
  date: string;
  pageviews: number;
  formSubmits: number;
  orders: number;
}

export interface ProjectAnalyticsRecentEvent {
  id: string;
  eventType: AnalyticsEventType;
  path: string;
  host: string | null;
  label: string | null;
  amountToman: number | null;
  createdAt: string;
}

export interface ProjectAnalyticsSummary {
  periodDays: number;
  totals: {
    pageviews: number;
    uniqueVisitors: number;
    formSubmits: number;
    orders: number;
    ctaClicks: number;
    totalRevenueToman: number;
    conversionRatePct: number;
    allTimeViews: number;
  };
  daily: ProjectAnalyticsDailyPoint[];
  topPaths: { path: string; views: number }[];
  recentEvents: ProjectAnalyticsRecentEvent[];
}

function sanitizeText(value: string | null | undefined, maxLen: number): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned || null;
}

function sanitizePath(raw: string | null | undefined): string {
  const cleaned = sanitizeText(raw, 120);
  if (!cleaned) return "/";
  return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
}

/**
 * Privacy-preserving daily visitor fingerprint: salted hash of IP + User-Agent + UTC day.
 * Never stores raw IP addresses or sets tracking cookies.
 */
export function dailyVisitorHash(projectId: string, request?: Request | null): string {
  const salt = process.env.SESSION_SECRET || "idea2app-analytics-salt";
  const forwarded = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = request?.headers.get("x-real-ip") ?? forwarded ?? "unknown";
  const ua = (request?.headers.get("user-agent") ?? "").slice(0, 120);
  const day = new Date().toISOString().slice(0, 10);
  return createHash("sha256")
    .update(`${salt}:${projectId}:${day}:${ip}:${ua}`)
    .digest("hex")
    .slice(0, 20);
}

export async function recordProjectAnalyticsEvent(input: {
  projectId: string;
  eventType: AnalyticsEventType;
  path?: string | null;
  host?: string | null;
  label?: string | null;
  amountToman?: number | null;
  visitorHash?: string | null;
  referrer?: string | null;
}): Promise<schema.ProjectAnalyticsEvent> {
  const amount =
    typeof input.amountToman === "number" && Number.isFinite(input.amountToman) && input.amountToman >= 0
      ? Math.min(Math.round(input.amountToman), 10_000_000_000)
      : null;

  const [row] = await db()
    .insert(schema.projectAnalyticsEvents)
    .values({
      projectId: input.projectId,
      eventType: input.eventType,
      path: sanitizePath(input.path),
      host: sanitizeText(input.host, 120),
      label: sanitizeText(input.label, 120),
      amountToman: amount,
      visitorHash: sanitizeText(input.visitorHash, 40),
      referrer: sanitizeText(input.referrer, 200),
    })
    .returning();

  return row!;
}

/** Best-effort server-side pageview logger called when rendering a live managed site or custom domain. */
export async function recordPublicSitePageview(
  projectId: string,
  request: Request,
  hostOverride?: string | null,
): Promise<void> {
  try {
    const url = new URL(request.url);
    const host = hostOverride ?? request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const referrer = request.headers.get("referer");
    const path = url.searchParams.get("p") || "/";
    await recordProjectAnalyticsEvent({
      projectId,
      eventType: "pageview",
      path,
      host,
      visitorHash: dailyVisitorHash(projectId, request),
      referrer,
    });
  } catch {
    // Analytics must never interrupt rendering a public site.
  }
}

/**
 * Validates and records a first-party browser event (`form_submit`, `order`, `cta_click`, `pageview`)
 * for a currently live published site.
 */
export async function ingestPublicAnalyticsEvent(
  input: {
    subdomain?: string;
    projectId?: string;
    type: AnalyticsEventType;
    path?: string;
    label?: string;
    amountToman?: number;
  },
  request: Request,
): Promise<{ recorded: boolean }> {
  let site: { projectId: string } | undefined;

  if (input.subdomain) {
    const check = validateSubdomain(input.subdomain);
    if (!check.ok) throw new HttpError(400, "ساب‌دامین نامعتبر است.");
    const [found] = await db()
      .select({ projectId: schema.managedPublishes.projectId })
      .from(schema.managedPublishes)
      .where(
        and(
          eq(schema.managedPublishes.subdomain, check.subdomain),
          eq(schema.managedPublishes.status, "live"),
        ),
      )
      .limit(1);
    site = found;
  } else if (input.projectId && /^[0-9a-f-]{36}$/i.test(input.projectId)) {
    const [found] = await db()
      .select({ projectId: schema.managedPublishes.projectId })
      .from(schema.managedPublishes)
      .where(
        and(
          eq(schema.managedPublishes.projectId, input.projectId),
          eq(schema.managedPublishes.status, "live"),
        ),
      )
      .limit(1);
    site = found;
  } else {
    throw new HttpError(400, "شناسهٔ سایت منتشرشده ارسال نشده است.");
  }

  if (!site) {
    throw new HttpError(404, "سایت منتشرشدهٔ فعال پیدا نشد.");
  }

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const referrer = request.headers.get("referer");

  await recordProjectAnalyticsEvent({
    projectId: site.projectId,
    eventType: input.type,
    path: input.path,
    host,
    label: input.label,
    amountToman: input.amountToman,
    visitorHash: dailyVisitorHash(site.projectId, request),
    referrer,
  });

  return { recorded: true };
}

function clampPeriodDays(days: number): 7 | 14 | 30 {
  if (days <= 7) return 7;
  if (days >= 30) return 30;
  return 14;
}

/**
 * Computes real-time analytics (views, unique visitors, form submissions, orders, revenue,
 * conversion rate, daily trend, top paths, and recent activity) for a project owner.
 */
export async function getProjectAnalyticsSummary(
  projectId: string,
  rawDays = 14,
): Promise<ProjectAnalyticsSummary> {
  const periodDays = clampPeriodDays(rawDays);
  const since = new Date(Date.now() - (periodDays - 1) * 24 * 60 * 60_000);
  since.setUTCHours(0, 0, 0, 0);

  const [totalsRows, dailyRows, pathRows, recentRows, publishRows] = await Promise.all([
    queryRows<{
      pageviews: number;
      unique_visitors: number;
      form_submits: number;
      orders: number;
      cta_clicks: number;
      total_revenue: string | number;
    }>(sql`
      select
        count(*) filter (where event_type = 'pageview')::int as pageviews,
        count(distinct visitor_hash) filter (where visitor_hash is not null)::int as unique_visitors,
        count(*) filter (where event_type = 'form_submit')::int as form_submits,
        count(*) filter (where event_type = 'order')::int as orders,
        count(*) filter (where event_type = 'cta_click')::int as cta_clicks,
        coalesce(sum(amount_toman) filter (where event_type = 'order' and amount_toman is not null), 0)::bigint as total_revenue
      from project_analytics_events
      where project_id = ${projectId}::uuid
        and created_at >= ${since.toISOString()}::timestamptz
    `),
    queryRows<{
      day: string;
      pageviews: number;
      form_submits: number;
      orders: number;
    }>(sql`
      select
        to_char(date_trunc('day', created_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
        count(*) filter (where event_type = 'pageview')::int as pageviews,
        count(*) filter (where event_type = 'form_submit')::int as form_submits,
        count(*) filter (where event_type = 'order')::int as orders
      from project_analytics_events
      where project_id = ${projectId}::uuid
        and created_at >= ${since.toISOString()}::timestamptz
      group by 1
      order by 1 asc
    `),
    queryRows<{ path: string; views: number }>(sql`
      select path, count(*)::int as views
      from project_analytics_events
      where project_id = ${projectId}::uuid
        and event_type = 'pageview'
        and created_at >= ${since.toISOString()}::timestamptz
      group by path
      order by views desc
      limit 5
    `),
    db()
      .select({
        id: schema.projectAnalyticsEvents.id,
        eventType: schema.projectAnalyticsEvents.eventType,
        path: schema.projectAnalyticsEvents.path,
        host: schema.projectAnalyticsEvents.host,
        label: schema.projectAnalyticsEvents.label,
        amountToman: schema.projectAnalyticsEvents.amountToman,
        createdAt: schema.projectAnalyticsEvents.createdAt,
      })
      .from(schema.projectAnalyticsEvents)
      .where(
        and(
          eq(schema.projectAnalyticsEvents.projectId, projectId),
          gte(schema.projectAnalyticsEvents.createdAt, since),
        ),
      )
      .orderBy(desc(schema.projectAnalyticsEvents.createdAt))
      .limit(12),
    db()
      .select({ viewsCount: schema.managedPublishes.viewsCount })
      .from(schema.managedPublishes)
      .where(eq(schema.managedPublishes.projectId, projectId))
      .limit(1),
  ]);

  const t = totalsRows[0];
  const pageviews = Number(t?.pageviews ?? 0);
  const uniqueVisitors = Number(t?.unique_visitors ?? 0);
  const formSubmits = Number(t?.form_submits ?? 0);
  const orders = Number(t?.orders ?? 0);
  const ctaClicks = Number(t?.cta_clicks ?? 0);
  const totalRevenueToman = Number(t?.total_revenue ?? 0);
  const allTimeViews = Math.max(Number(publishRows[0]?.viewsCount ?? 0), pageviews);
  const conversions = formSubmits + orders;
  const conversionRatePct = pageviews > 0 ? Math.min(100, Math.round((conversions / pageviews) * 1000) / 10) : 0;

  // Build dense daily series with zero-filled days
  const byDay = new Map(dailyRows.map((row) => [row.day, row]));
  const daily: ProjectAnalyticsDailyPoint[] = [];
  for (let i = 0; i < periodDays; i++) {
    const d = new Date(since.getTime() + i * 24 * 60 * 60_000);
    const key = d.toISOString().slice(0, 10);
    const found = byDay.get(key);
    daily.push({
      date: key,
      pageviews: Number(found?.pageviews ?? 0),
      formSubmits: Number(found?.form_submits ?? 0),
      orders: Number(found?.orders ?? 0),
    });
  }

  return {
    periodDays,
    totals: {
      pageviews,
      uniqueVisitors,
      formSubmits,
      orders,
      ctaClicks,
      totalRevenueToman,
      conversionRatePct,
      allTimeViews,
    },
    daily,
    topPaths: pathRows.map((row) => ({ path: row.path, views: Number(row.views ?? 0) })),
    recentEvents: recentRows.map((row) => ({
      id: row.id,
      eventType: (ANALYTICS_EVENT_TYPES.includes(row.eventType as AnalyticsEventType)
        ? row.eventType
        : "pageview") as AnalyticsEventType,
      path: row.path,
      host: row.host ?? null,
      label: row.label ?? null,
      amountToman: row.amountToman ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

/**
 * Lightweight, zero-dependency, CSP-safe (`connect-src 'self'`) first-party inline analytics IIFE
 * appended inside the single `<script>` block of managed published HTML bundles to track form
 * submissions, orders, and booking CTAs in real time.
 */
export function buildAnalyticsTrackerCode(subdomain: string): string {
  const safeSubdomain = JSON.stringify(subdomain).replace(/<\//g, "<\\/");
  return `;(function(){
  try {
    var SUB=${safeSubdomain};
    var ORDER_RE=/(سفارش|خرید|پرداخت|سبد|رزرو|نوبت|order|checkout|buy|book|cart|pay)/i;
    var CTA_RE=/(ثبت\\s*سفارش|تکمیل\\s*خرید|پرداخت|ثبت\\s*نوبت|تأیید\\s*رزرو|ثبت\\s*رزرو|ارسال\\s*درخواست|ارسال\\s*پیام|ثبت\\s*فرم)/i;
    var lastSent=0;
    function parseAmount(el){
      if(!el) return undefined;
      var attr=el.getAttribute && el.getAttribute("data-amount");
      if(attr && /^\\d+$/.test(attr.trim())) return Number(attr.trim());
      var txt=(el.textContent||"").replace(/[۰-۹]/g,function(d){return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d));});
      var m=txt.match(/([\\d,٬]{4,})\\s*(تومان|ریال)/);
      if(m){ var n=Number(m[1].replace(/[,٬]/g,"")); if(n>0 && n<1e10) return n; }
      return undefined;
    }
    function send(type,label,amount){
      var now=Date.now();
      if(type!=="pageview" && now-lastSent<600) return;
      lastSent=now;
      var payload=JSON.stringify({
        subdomain:SUB,
        type:type,
        path:(location.hash && location.hash.length>1 ? "/"+location.hash.replace(/^#\\/?/,"") : location.pathname)||"/",
        label:label ? String(label).trim().slice(0,100) : undefined,
        amountToman:typeof amount==="number" && amount>0 ? amount : undefined
      });
      if(navigator.sendBeacon){
        navigator.sendBeacon("/api/public/analytics", new Blob([payload],{type:"application/json"}));
      } else {
        fetch("/api/public/analytics",{method:"POST",headers:{"content-type":"application/json"},body:payload,keepalive:true}).catch(function(){});
      }
    }
    window.__idea2appTrack=function(type,meta){
      send(type||"cta_click", meta && meta.label, meta && meta.amountToman);
    };
    document.addEventListener("submit",function(e){
      var form=e.target;
      if(!form || form.tagName!=="FORM") return;
      var btn=form.querySelector("button[type='submit'],button:not([type]),input[type='submit']");
      var heading=form.querySelector("h1,h2,h3,legend");
      var label=(btn && (btn.textContent||btn.value)) || (heading && heading.textContent) || "فرم سایت";
      var full=(label+" "+(form.textContent||"").slice(0,300));
      var type=ORDER_RE.test(full) ? "order" : "form_submit";
      send(type, label, type==="order" ? parseAmount(form) : undefined);
    },true);
    document.addEventListener("click",function(e){
      var el=e.target && e.target.closest ? e.target.closest("button,a,[role='button']") : null;
      if(!el) return;
      if(el.tagName==="BUTTON" && el.type!=="button" && el.closest("form")) return;
      var txt=(el.textContent||"").trim();
      if(!txt || txt.length>60) return;
      if(CTA_RE.test(txt)){
        var type=ORDER_RE.test(txt) ? "order" : "form_submit";
        send(type, txt, type==="order" ? parseAmount(el.closest("section,article,div")||el) : undefined);
      }
    },true);
  } catch(_) {}
})();`;
}
