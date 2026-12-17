import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  dnsInstructionsForDomain,
  extractCustomDomainFromHost,
  validateCustomDomain,
} from "../src/lib/custom-domains-shared";
import { verifyProjectCustomDomain, type DnsResolver } from "../src/lib/custom-domains";
import { appSpecSchema } from "../src/lib/spec";
import { proxy } from "../src/proxy";

const h = vi.hoisted(() => ({
  database: null as unknown,
  sessionUser: null as schema.User | null,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

vi.mock("../src/lib/session", () => ({
  requireApiUser: async () => {
    if (!h.sessionUser) throw new Error("Unauthorized");
    return h.sessionUser;
  },
}));

import { POST as publishRoute } from "../src/app/api/projects/[id]/publish/route";
import { GET as listDomainsRoute, POST as addDomainRoute } from "../src/app/api/projects/[id]/domains/route";
import { DELETE as deleteDomainRoute } from "../src/app/api/projects/[id]/domains/[domainId]/route";
import { GET as projectAnalyticsRoute } from "../src/app/api/projects/[id]/analytics/route";
import { POST as publicAnalyticsRoute } from "../src/app/api/public/analytics/route";
import { GET as customDomainSiteRoute } from "../src/app/sites/domain/[domain]/route";
import { GET as subdomainSiteRoute } from "../src/app/sites/[subdomain]/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let otherUser: schema.User;
let project: schema.Project;
let otherProject: schema.Project;

const baseSpec = appSpecSchema.parse({
  appName: "فروشگاه گل نرگس",
  summary: "سفارش آنلاین گل و دسته گل با ارسال فوری.",
  language: "fa",
  primaryColor: "#087a63",
  designStyle: "minimal-clean",
  screens: [{ name: "صفحه اصلی", purpose: "نمایش محصولات", elements: ["ثبت سفارش"] }],
  features: ["سبد خرید"],
});

const appTsx = `export default function App() {
  return <main className="p-6"><h1>فروشگاه گل نرگس</h1><form><button type="submit">ثبت سفارش</button></form></main>;
}
`;

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60000);

afterAll(async () => {
  await client.close();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "test-session-secret-32-chars-minimum-000");
  await client.exec("DELETE FROM rate_limits; DELETE FROM users;");
  [owner] = await database.insert(schema.users).values({ email: "domain-owner@example.com" }).returning();
  [otherUser] = await database.insert(schema.users).values({ email: "domain-other@example.com" }).returning();

  [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "فروشگاه گل نرگس",
      slug: "narges-flower",
      idea: "فروشگاه آنلاین گل با سبد خرید و فرم تماس.",
      kind: "website",
      template: "web",
      aiProvider: "openai",
      status: "generated",
      spec: baseSpec,
      specApprovedAt: new Date(),
    })
    .returning();

  const [gen] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: project.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: [{ path: "src/App.tsx", content: appTsx }],
      aiFiles: [{ path: "src/App.tsx", content: appTsx }],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen!.id })
    .where(eq(schema.projects.id, project.id));

  [otherProject] = await database
    .insert(schema.projects)
    .values({
      userId: otherUser!.id,
      name: "پروژه دیگر",
      slug: "other-brand",
      idea: "سایت دوم برای تست مالکیت دامنه.",
      kind: "website",
      template: "web",
      aiProvider: "openai",
      status: "generated",
      spec: baseSpec,
      specApprovedAt: new Date(),
    })
    .returning();

  await database.insert(schema.projectHostingSubscriptions).values([
    {
      projectId: project.id,
      cycle: "monthly",
      paidToman: 290_000,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
    {
      projectId: otherProject.id,
      cycle: "monthly",
      paidToman: 290_000,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  ]);
});

describe("Custom Domains (.ir / .com) & Built-in Analytics (P3-3)", () => {
  it("validates custom domains, generates DNS instructions, and routes external hosts safely in proxy.ts", () => {
    expect(validateCustomDomain("https://MyShop.IR/")).toEqual({
      ok: true,
      domain: "myshop.ir",
      isApex: true,
    });
    expect(validateCustomDomain("shop.mybrand.com")).toEqual({
      ok: true,
      domain: "shop.mybrand.com",
      isApex: false,
    });
    expect(validateCustomDomain("clinic.co.ir")).toEqual({
      ok: true,
      domain: "clinic.co.ir",
      isApex: true,
    });

    // Rejects invalid / internal / platform domains
    expect(validateCustomDomain("127.0.0.1").ok).toBe(false);
    expect(validateCustomDomain("localhost").ok).toBe(false);
    expect(validateCustomDomain("baran.idea2app.ir").ok).toBe(false);
    expect(validateCustomDomain("idea2app.ir").ok).toBe(false);

    // DNS instructions
    const apexRecords = dnsInstructionsForDomain("myshop.ir", "idea2app-verify=abc123", {
      subdomain: "narges-flower",
      serverIp: "89.144.53.38",
    });
    expect(apexRecords).toHaveLength(2);
    expect(apexRecords[0]).toMatchObject({ type: "TXT", host: "_idea2app.myshop.ir", value: "idea2app-verify=abc123" });
    expect(apexRecords[1]).toMatchObject({ type: "A", host: "@", value: "89.144.53.38" });

    const subRecords = dnsInstructionsForDomain("www.myshop.ir", "idea2app-verify=abc123", {
      subdomain: "narges-flower",
    });
    expect(subRecords[1]).toMatchObject({ type: "CNAME", host: "www", value: "narges-flower.idea2app.ir" });

    // Host extraction ignores platform & localhost hosts
    expect(extractCustomDomainFromHost("localhost:3000")).toBeNull();
    expect(extractCustomDomainFromHost("idea2app.ir")).toBeNull();
    expect(extractCustomDomainFromHost("narges.idea2app.ir")).toBeNull();
    expect(extractCustomDomainFromHost("demo.vercel.app")).toBeNull();
    expect(extractCustomDomainFromHost("myshop.ir")).toBe("myshop.ir");

    // Proxy rewrites custom domains to /sites/domain/<domain>
    const customReq = new NextRequest("https://myshop.ir/products", {
      headers: { host: "myshop.ir" },
    });
    const customRes = proxy(customReq);
    expect(customRes.headers.get("x-middleware-rewrite")).toBe("https://myshop.ir/sites/domain/myshop.ir");

    // Proxy still rewrites *.idea2app.ir to /sites/<subdomain>
    const subReq = new NextRequest("https://narges.idea2app.ir/", {
      headers: { host: "narges.idea2app.ir" },
    });
    const subRes = proxy(subReq);
    expect(subRes.headers.get("x-middleware-rewrite")).toBe("https://narges.idea2app.ir/sites/narges");

    // Proxy passes through localhost untouched
    const localReq = new NextRequest("http://localhost:3000/dashboard", {
      headers: { host: "localhost:3000" },
    });
    expect(proxy(localReq).headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("attaches custom .ir domain, enforces ownership & DNS TXT verification, and serves live HTML", async () => {
    h.sessionUser = owner;

    // 1. Publish managed site first
    const pubRes = await publishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subdomain: "narges-flower" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(pubRes.status).toBe(200);

    // 2. Attach custom domain mynarges.ir
    const addRes = await addDomainRoute(
      new Request(`http://localhost/api/projects/${project.id}/domains`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain: "mynarges.ir" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(addRes.status).toBe(201);
    const addBody = await addRes.json();
    expect(addBody.domain.domain).toBe("mynarges.ir");
    expect(addBody.domain.status).toBe("pending");
    expect(addBody.domain.verificationToken).toMatch(/^idea2app-verify=[0-9a-f]{24}$/);

    // 3. Another user cannot claim the same domain (409)
    h.sessionUser = otherUser;
    const hijackRes = await addDomainRoute(
      new Request(`http://localhost/api/projects/${otherProject.id}/domains`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain: "mynarges.ir" }),
      }),
      { params: Promise.resolve({ id: otherProject.id }) },
    );
    expect(hijackRes.status).toBe(409);

    // 4. Unverified domain returns 404 publicly
    const unverifiedPublic = await customDomainSiteRoute(new Request("https://mynarges.ir/"), {
      params: Promise.resolve({ domain: "mynarges.ir" }),
    });
    expect(unverifiedPublic.status).toBe(404);

    // 5. DNS verification fails if TXT record is missing
    const failingDns: DnsResolver = {
      resolveTxt: async () => [],
      resolveCname: async () => ["narges-flower.idea2app.ir"],
      resolve4: async () => ["89.144.53.38"],
    };
    const failCheck = await verifyProjectCustomDomain(project, addBody.domain.id, failingDns);
    expect(failCheck.txtMatched).toBe(false);
    expect(failCheck.domain.status).toBe("failed");

    // 6. DNS verification succeeds when TXT + CNAME match
    const passingDns: DnsResolver = {
      resolveTxt: async (host) =>
        host === "_idea2app.mynarges.ir" ? [[addBody.domain.verificationToken]] : [],
      resolveCname: async () => ["narges-flower.idea2app.ir"],
      resolve4: async () => [],
    };
    const okCheck = await verifyProjectCustomDomain(project, addBody.domain.id, passingDns);
    expect(okCheck.txtMatched).toBe(true);
    expect(okCheck.routingMatched).toBe(true);
    expect(okCheck.domain.status).toBe("verified");

    // 7. Verified domain now serves live HTML with hardened CSP (`connect-src 'self'`) and tracker script
    const liveRes = await customDomainSiteRoute(
      new Request("https://mynarges.ir/", {
        headers: { host: "mynarges.ir", "x-real-ip": "203.0.113.10", "user-agent": "TestBrowser/1.0" },
      }),
      { params: Promise.resolve({ domain: "mynarges.ir" }) },
    );
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers.get("content-security-policy")).toContain("connect-src 'self'");
    const html = await liveRes.text();
    expect(html).toContain("فروشگاه گل نرگس");
    expect(html).toContain("/api/public/analytics");
    expect(html).toContain("__idea2appTrack");

    // 8. List domains & delete domain
    h.sessionUser = owner;
    const listRes = await listDomainsRoute(
      new Request(`http://localhost/api/projects/${project.id}/domains`),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.domains).toHaveLength(1);
    expect(listBody.domains[0].status).toBe("verified");

    const delRes = await deleteDomainRoute(
      new Request(`http://localhost/api/projects/${project.id}/domains/${addBody.domain.id}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: project.id, domainId: addBody.domain.id }) },
    );
    expect(delRes.status).toBe(200);

    const afterDelPublic = await customDomainSiteRoute(new Request("https://mynarges.ir/"), {
      params: Promise.resolve({ domain: "mynarges.ir" }),
    });
    expect(afterDelPublic.status).toBe(404);
  });

  it("tracks views, unique visitors, form submissions, orders & revenue, and enforces owner access on analytics API", async () => {
    h.sessionUser = owner;

    // Publish live site
    const pubRes = await publishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subdomain: "narges-live" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(pubRes.status).toBe(200);

    // Simulate 2 pageviews from 2 different visitors
    await subdomainSiteRoute(
      new Request("https://narges-live.idea2app.ir/", {
        headers: { host: "narges-live.idea2app.ir", "x-real-ip": "198.51.100.1", "user-agent": "Chrome" },
      }),
      { params: Promise.resolve({ subdomain: "narges-live" }) },
    );
    await subdomainSiteRoute(
      new Request("https://narges-live.idea2app.ir/?p=/products", {
        headers: { host: "narges-live.idea2app.ir", "x-real-ip": "198.51.100.2", "user-agent": "Safari" },
      }),
      { params: Promise.resolve({ subdomain: "narges-live" }) },
    );

    // Simulate a form submission and 2 orders via public first-party analytics beacon
    const formBeacon = await publicAnalyticsRoute(
      new Request("https://narges-live.idea2app.ir/api/public/analytics", {
        method: "POST",
        headers: { "content-type": "application/json", host: "narges-live.idea2app.ir", "x-real-ip": "198.51.100.1" },
        body: JSON.stringify({
          subdomain: "narges-live",
          type: "form_submit",
          path: "/contact",
          label: "فرم مشاوره خرید گل",
        }),
      }),
    );
    expect(formBeacon.status).toBe(202);

    const orderBeacon1 = await publicAnalyticsRoute(
      new Request("https://narges-live.idea2app.ir/api/public/analytics", {
        method: "POST",
        headers: { "content-type": "application/json", host: "narges-live.idea2app.ir", "x-real-ip": "198.51.100.2" },
        body: JSON.stringify({
          subdomain: "narges-live",
          type: "order",
          path: "/checkout",
          label: "سفارش دسته گل رز",
          amountToman: 850_000,
        }),
      }),
    );
    expect(orderBeacon1.status).toBe(202);

    const orderBeacon2 = await publicAnalyticsRoute(
      new Request("https://narges-live.idea2app.ir/api/public/analytics", {
        method: "POST",
        headers: { "content-type": "application/json", host: "narges-live.idea2app.ir", "x-real-ip": "198.51.100.2" },
        body: JSON.stringify({
          subdomain: "narges-live",
          type: "order",
          path: "/checkout",
          label: "سفارش باکس گل",
          amountToman: 1_150_000,
        }),
      }),
    );
    expect(orderBeacon2.status).toBe(202);

    // Beacon for nonexistent subdomain returns 404
    const badBeacon = await publicAnalyticsRoute(
      new Request("https://unknown.idea2app.ir/api/public/analytics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subdomain: "does-not-exist", type: "order" }),
      }),
    );
    expect(badBeacon.status).toBe(404);

    // Owner fetches analytics summary
    const statsRes = await projectAnalyticsRoute(
      new Request(`http://localhost/api/projects/${project.id}/analytics?days=7`),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(statsRes.status).toBe(200);
    const { analytics } = await statsRes.json();

    expect(analytics.periodDays).toBe(7);
    expect(analytics.daily).toHaveLength(7);
    expect(analytics.totals.pageviews).toBe(2);
    expect(analytics.totals.uniqueVisitors).toBeGreaterThanOrEqual(2);
    expect(analytics.totals.formSubmits).toBe(1);
    expect(analytics.totals.orders).toBe(2);
    expect(analytics.totals.totalRevenueToman).toBe(2_000_000);
    expect(analytics.totals.allTimeViews).toBeGreaterThanOrEqual(2);
    expect(analytics.recentEvents.some((e: { label: string }) => e.label === "سفارش باکس گل")).toBe(true);
    expect(analytics.recentEvents.some((e: { label: string }) => e.label === "فرم مشاوره خرید گل")).toBe(true);

    // Non-owner cannot read analytics (404)
    h.sessionUser = otherUser;
    const forbiddenStats = await projectAnalyticsRoute(
      new Request(`http://localhost/api/projects/${project.id}/analytics?days=7`),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(forbiddenStats.status).toBe(404);
  });
});
