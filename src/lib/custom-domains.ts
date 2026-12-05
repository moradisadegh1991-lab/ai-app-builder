import { randomBytes } from "node:crypto";
import { resolve4, resolveCname, resolveTxt } from "node:dns/promises";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  dnsInstructionsForDomain,
  MAX_CUSTOM_DOMAINS_PER_PROJECT,
  TXT_VERIFY_PREFIX,
  validateCustomDomain,
  type DnsRecordInstruction,
} from "./custom-domains-shared";
import { db, schema } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { managedHostingDomain } from "./managed-hosting-domain";

export {
  dnsInstructionsForDomain,
  extractCustomDomainFromHost,
  MAX_CUSTOM_DOMAINS_PER_PROJECT,
  normalizeCustomDomain,
  TXT_VERIFY_PREFIX,
  validateCustomDomain,
} from "./custom-domains-shared";

export interface DnsResolver {
  resolveTxt(hostname: string): Promise<string[][]>;
  resolveCname(hostname: string): Promise<string[]>;
  resolve4(hostname: string): Promise<string[]>;
}

const defaultDnsResolver: DnsResolver = {
  resolveTxt: (hostname) => resolveTxt(hostname),
  resolveCname: (hostname) => resolveCname(hostname),
  resolve4: (hostname) => resolve4(hostname),
};

export interface CustomDomainView {
  id: string;
  domain: string;
  status: "pending" | "verified" | "failed";
  url: string;
  verificationToken: string;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  dnsRecords: DnsRecordInstruction[];
  createdAt: string;
}

export function serializeCustomDomain(
  row: schema.CustomDomain,
  subdomain?: string | null,
): CustomDomainView {
  return {
    id: row.id,
    domain: row.domain,
    status: (row.status === "verified" || row.status === "failed" ? row.status : "pending"),
    url: `https://${row.domain}`,
    verificationToken: row.verificationToken,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    lastError: row.lastError ?? null,
    dnsRecords: dnsInstructionsForDomain(row.domain, row.verificationToken, {
      subdomain,
      cnameTarget: env.managedCnameTarget(),
      serverIp: env.managedServerIp(),
      baseDomain: managedHostingDomain(),
    }),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listProjectCustomDomains(
  projectId: string,
  subdomain?: string | null,
): Promise<CustomDomainView[]> {
  const rows = await db()
    .select()
    .from(schema.customDomains)
    .where(eq(schema.customDomains.projectId, projectId))
    .orderBy(desc(schema.customDomains.createdAt));

  return rows.map((row) => serializeCustomDomain(row, subdomain));
}

export async function addProjectCustomDomain(
  project: schema.Project,
  rawDomain: string,
): Promise<schema.CustomDomain> {
  if (project.template === "expo") {
    throw new HttpError(400, "اتصال دامنهٔ وب برای پروژه‌های وب‌سایت و Capacitor فعال است.");
  }

  const check = validateCustomDomain(rawDomain);
  if (!check.ok) {
    throw new HttpError(400, check.error);
  }
  const domain = check.domain;

  const existingForProject = await db()
    .select()
    .from(schema.customDomains)
    .where(eq(schema.customDomains.projectId, project.id));

  const alreadyOnProject = existingForProject.find((item) => item.domain === domain);
  if (alreadyOnProject) {
    return alreadyOnProject;
  }

  if (existingForProject.length >= MAX_CUSTOM_DOMAINS_PER_PROJECT) {
    throw new HttpError(
      400,
      `حداکثر ${MAX_CUSTOM_DOMAINS_PER_PROJECT.toLocaleString("fa-IR")} دامنهٔ اختصاصی می‌توانید به هر پروژه متصل کنید.`,
    );
  }

  const [conflict] = await db()
    .select({ id: schema.customDomains.id })
    .from(schema.customDomains)
    .where(eq(schema.customDomains.domain, domain))
    .limit(1);

  if (conflict) {
    throw new HttpError(409, `دامنهٔ «${domain}» قبلاً در پروژهٔ دیگری ثبت شده است.`);
  }

  const verificationToken = `idea2app-verify=${randomBytes(12).toString("hex")}`;
  const [inserted] = await db()
    .insert(schema.customDomains)
    .values({
      projectId: project.id,
      domain,
      status: "pending",
      verificationToken,
    })
    .returning();

  return inserted!;
}

export interface DomainVerificationResult {
  domain: schema.CustomDomain;
  txtMatched: boolean;
  routingMatched: boolean;
  message: string;
}

/**
 * Verifies domain ownership via DNS TXT record (`_idea2app.<domain>` or `<domain>`)
 * and checks CNAME / A routing records. Ownership TXT match is strictly required to prevent
 * domain hijacking across tenants.
 */
export async function verifyProjectCustomDomain(
  project: schema.Project,
  domainId: string,
  resolver: DnsResolver = defaultDnsResolver,
): Promise<DomainVerificationResult> {
  if (!/^[0-9a-f-]{36}$/i.test(domainId)) {
    throw new HttpError(404, "دامنهٔ مورد نظر پیدا نشد.");
  }

  const [record] = await db()
    .select()
    .from(schema.customDomains)
    .where(and(eq(schema.customDomains.id, domainId), eq(schema.customDomains.projectId, project.id)))
    .limit(1);

  if (!record) {
    throw new HttpError(404, "دامنهٔ مورد نظر پیدا نشد.");
  }

  const expectedToken = record.verificationToken;
  const txtHosts = [`${TXT_VERIFY_PREFIX}.${record.domain}`, record.domain];
  let txtMatched = false;

  for (const host of txtHosts) {
    try {
      const chunks = await resolver.resolveTxt(host);
      const flattened = chunks.map((entry) => entry.join("").trim());
      if (flattened.some((val) => val === expectedToken)) {
        txtMatched = true;
        break;
      }
    } catch {
      // NXDOMAIN / ENODATA on one candidate host; try next.
    }
  }

  const baseDomain = managedHostingDomain().toLowerCase();
  const expectedCnameTarget = env.managedCnameTarget()?.toLowerCase();
  const expectedServerIp = env.managedServerIp()?.trim();
  let routingMatched = false;

  try {
    const cnames = await resolver.resolveCname(record.domain);
    const normalizedCnames = cnames.map((c) => c.trim().toLowerCase().replace(/\.+$/, ""));
    if (
      normalizedCnames.some(
        (c) =>
          c === baseDomain ||
          c.endsWith(`.${baseDomain}`) ||
          (expectedCnameTarget && c === expectedCnameTarget),
      )
    ) {
      routingMatched = true;
    }
  } catch {
    // Apex domains or non-CNAME records fall through to A-record check.
  }

  if (!routingMatched) {
    try {
      const addresses = await resolver.resolve4(record.domain);
      if (expectedServerIp) {
        routingMatched = addresses.includes(expectedServerIp);
      } else {
        routingMatched = addresses.length > 0;
      }
    } catch {
      routingMatched = false;
    }
  }

  const now = new Date();
  let nextStatus: "verified" | "failed" = "failed";
  let lastError: string | null = null;
  let message: string;

  if (txtMatched && routingMatched) {
    nextStatus = "verified";
    lastError = null;
    message = `دامنهٔ ${record.domain} با موفقیت تأیید و فعال شد.`;
  } else if (!txtMatched) {
    nextStatus = "failed";
    lastError = `رکورد TXT با مقدار «${expectedToken}» روی ${TXT_VERIFY_PREFIX}.${record.domain} پیدا نشد. ممکن است انتشار DNS چند دقیقه زمان ببرد.`;
    message = lastError;
  } else {
    // Ownership TXT is verified, but routing CNAME/A is not pointing yet.
    nextStatus = "failed";
    lastError = expectedServerIp
      ? `مالکیت دامنه (TXT) تأیید شد، اما رکورد A/CNAME هنوز به ${expectedServerIp} یا ${baseDomain} اشاره نمی‌کند.`
      : `مالکیت دامنه (TXT) تأیید شد، اما رکورد CNAME یا A برای دامنه تنظیم نشده است.`;
    message = lastError;
  }

  const [updated] = await db()
    .update(schema.customDomains)
    .set({
      status: nextStatus,
      verifiedAt: nextStatus === "verified" ? now : record.verifiedAt,
      lastCheckedAt: now,
      lastError,
      updatedAt: now,
    })
    .where(eq(schema.customDomains.id, record.id))
    .returning();

  return {
    domain: updated!,
    txtMatched,
    routingMatched,
    message,
  };
}

export async function removeProjectCustomDomain(projectId: string, domainId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(domainId)) {
    throw new HttpError(404, "دامنهٔ مورد نظر پیدا نشد.");
  }
  const deleted = await db()
    .delete(schema.customDomains)
    .where(and(eq(schema.customDomains.id, domainId), eq(schema.customDomains.projectId, projectId)))
    .returning({ id: schema.customDomains.id });
  return deleted.length > 0;
}

/**
 * Resolves a verified custom domain to its live managed published HTML and atomically
 * increments `managed_publishes.views_count`.
 */
export async function loadLiveSiteByCustomDomain(
  rawDomain: string,
): Promise<{ site: schema.ManagedPublish; customDomain: schema.CustomDomain } | null> {
  const check = validateCustomDomain(rawDomain);
  if (!check.ok) return null;

  const [customDomain] = await db()
    .select()
    .from(schema.customDomains)
    .where(and(eq(schema.customDomains.domain, check.domain), eq(schema.customDomains.status, "verified")))
    .limit(1);

  if (!customDomain) return null;

  const [site] = await db()
    .update(schema.managedPublishes)
    .set({ viewsCount: sql`${schema.managedPublishes.viewsCount} + 1` })
    .where(
      and(
        eq(schema.managedPublishes.projectId, customDomain.projectId),
        eq(schema.managedPublishes.status, "live"),
      ),
    )
    .returning();

  if (!site) return null;
  return { site, customDomain };
}
