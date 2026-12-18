import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { HttpError } from "../src/lib/http";
import { appSpecSchema } from "../src/lib/spec";
import { buildZipBuffer } from "../src/lib/zip";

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
    if (!h.sessionUser) throw new HttpError(401, "Unauthorized");
    return h.sessionUser;
  },
  getCurrentUser: async () => h.sessionUser,
}));

import { POST as createProjectRoute } from "../src/app/api/projects/route";
import { GET as exportZipRoute } from "../src/app/api/projects/[id]/export-zip/route";
import { POST as hostingCheckoutRoute } from "../src/app/api/projects/[id]/hosting/checkout/route";
import { pushToGitHub } from "../src/lib/pipeline";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let websiteProject: schema.Project;

const baseSpec = appSpecSchema.parse({
  appName: "پلتفرم تست زیپ",
  summary: "سایت نمونه برای تست خروجی زیپ و میزبانی زیردامنه.",
  language: "fa",
  primaryColor: "#087a63",
  designStyle: "minimal-clean",
  screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: ["دکمه"] }],
  features: ["نمایشگر"],
});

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

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "test-session-secret-32-chars-minimum-000");
  await client.exec("DELETE FROM rate_limits; DELETE FROM project_hosting_subscriptions; DELETE FROM wallet_ledger; DELETE FROM users;");
  [owner] = await database.insert(schema.users).values({ email: "zip-owner@example.com" }).returning();

  [websiteProject] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "سایت نمونه",
      slug: "zip-sample-site",
      idea: "سایت شرکتی برای تست ZIP و میزبانی زیردامنه.",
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
      projectId: websiteProject.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: [{ path: "src/App.tsx", content: "export default function App() { return <h1>Hello</h1>; }" }],
      aiFiles: [{ path: "src/App.tsx", content: "export default function App() { return <h1>Hello</h1>; }" }],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen!.id })
    .where(eq(schema.projects.id, websiteProject.id));

  h.sessionUser = owner!;
});

describe("Pure-Node PKZIP Builder, Paid Hosting Activation & APK-Only GitHub Guard", () => {
  it("builds a valid PKZIP archive and blocks path traversal entries", () => {
    const zip = buildZipBuffer([
      { path: "src/App.tsx", content: "export default function App() { return null; }" },
    ]);

    expect(zip.subarray(0, 4).toString("latin1")).toBe("PK\x03\x04");
    expect(zip.toString("latin1")).toContain("src/App.tsx");

    expect(() =>
      buildZipBuffer([{ path: "../secret/leak.txt", content: "should throw" }]),
    ).toThrow(/نامعتبر/);
  });

  it("gates GET /api/projects/[id]/export-zip behind project settlement and serves valid ZIP when settled", async () => {
    await client.exec(`
      INSERT INTO finance_tariffs(id, reference, service, cadence, title, details, min_cost_rial, max_cost_rial, min_rial, max_rial, margin_bps, created_by)
      VALUES ('11111111-1111-4111-8111-111111111111', 'T-TEST-1', 'build', 'once', 'تعرفه تست', 'تست', 500000, 1000000, 1000000, 10000000, 2000, '${owner!.id}')
      ON CONFLICT DO NOTHING;
      INSERT INTO finance_quotes(id, reference, project_id, project_name, owner_id, tariff_id, tariff_revision, service, scope, project_spec, project_template, min_rial, max_rial, agreed_rial, monthly_rial, expires_at, accepted_at, fulfilled_at, fulfilled_run_id)
      VALUES ('22222222-2222-4222-8222-222222222222', 'Q-TEST-1', '${websiteProject.id}', 'سایت نمونه', '${owner!.id}', '11111111-1111-4111-8111-111111111111', 1, 'build', '{}'::jsonb, '{}'::jsonb, 'web', 1000000, 10000000, 5000000, 0, now() + interval '7 days', now(), now(), '33333333-3333-4333-8333-333333333333');
    `);

    const blocked = await exportZipRoute(new Request("http://localhost/api/projects/x/export-zip"), {
      params: Promise.resolve({ id: websiteProject.id }),
    });
    expect(blocked.status).toBe(402);

    // Record full receipt so settlement clears
    await client.exec(`
      INSERT INTO finance_receipts(reference, quote_id, amount_rial, received_on, created_by)
      VALUES ('R-TEST-1', '22222222-2222-4222-8222-222222222222', 5000000, CURRENT_DATE, '${owner!.id}');
    `);

    const ok = await exportZipRoute(new Request("http://localhost/api/projects/x/export-zip"), {
      params: Promise.resolve({ id: websiteProject.id }),
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/zip");
    const buf = Buffer.from(await ok.arrayBuffer());
    expect(buf.subarray(0, 4).toString("latin1")).toBe("PK\x03\x04");
  });

  it("activates managed subdomain hosting via wallet deduction and blocks insufficient wallet balance", async () => {
    // Insufficient wallet balance -> 402
    const poorRes = await hostingCheckoutRoute(
      new Request("http://localhost/api/projects/x/hosting/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ cycle: "monthly", method: "wallet" }),
      }),
      { params: Promise.resolve({ id: websiteProject.id }) },
    );
    expect(poorRes.status).toBe(402);

    // Fund wallet cleanly (500,000 Toman) -> activates monthly (290,000 Toman)
    await database.insert(schema.walletLedger).values({
      userId: owner!.id,
      amountToman: 500_000,
      kind: "deposit",
      reference: "test-hosting-deposit",
      note: "hosting wallet deposit",
    });

    const okRes = await hostingCheckoutRoute(
      new Request("http://localhost/api/projects/x/hosting/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ cycle: "monthly", method: "wallet" }),
      }),
      { params: Promise.resolve({ id: websiteProject.id }) },
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.ok).toBe(true);
    expect(body.hostingSubscription.active).toBe(true);
    expect(body.hostingSubscription.cycle).toBe("monthly");

    const subs = await database
      .select()
      .from(schema.projectHostingSubscriptions)
      .where(eq(schema.projectHostingSubscriptions.projectId, websiteProject.id));
    expect(subs).toHaveLength(1);
    expect(subs[0]!.cycle).toBe("monthly");
    expect(subs[0]!.paidToman).toBe(290_000);
  });

  it("rejects GitHub pushes for website projects (APK-only GitHub enforcement)", async () => {
    await expect(pushToGitHub(owner!, websiteProject!)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("allows creating websites and online Android apps with hosting='none' while blocking invalid local VPS hosting", async () => {
    // Give the user active plus plan capacity so multiple creates succeed cleanly
    await database.delete(schema.projects).where(eq(schema.projects.id, websiteProject.id));

    const webRes = await createProjectRoute(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idea: "یک وب‌سایت معرفی خدمات طراحی داخلی با گالری نمونه‌کار و فرم تماس آنلاین",
          kind: "website",
          needsCloud: true,
          hosting: "none",
          aiProvider: "openai",
          name: "وب‌سایت تست",
        }),
      }),
    );
    expect(webRes.status).toBe(201);
    const webJson = await webRes.json();
    expect(webJson.id).toBeTruthy();

    const onlineAppRes = await createProjectRoute(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idea: "اپلیکیشن اندروید سفارش آنلاین غذا با پنل مدیریت و اتصال به سرور",
          kind: "app",
          template: "capacitor",
          needsCloud: true,
          hosting: "none",
          aiProvider: "openai",
          name: "اپ آنلاین تست",
        }),
      }),
    );
    expect(onlineAppRes.status).toBe(201);

    const invalidLocalVps = await createProjectRoute(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idea: "اپلیکیشن آفلاین ماشین حساب مهندسی بدون نیاز به اینترنت و سرور",
          kind: "app",
          template: "capacitor",
          needsCloud: false,
          hosting: "vps",
          vpsProvider: "own",
          aiProvider: "openai",
          name: "اپ محلی نامعتبر",
        }),
      }),
    );
    expect(invalidLocalVps.status).toBe(400);
  });
});
