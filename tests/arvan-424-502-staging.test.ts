import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;
let project: schema.Project;

const NGINX_502_HTML =
  "<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>";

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
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: devUser!.id,
      name: "سایت جدید",
      slug: "new-site",
      idea: "یک وب‌سایت معرفی خدمات شرکتی",
      aiProvider: "gemini",
      kind: "website",
    })
    .returning();
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-secret-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Arvan 424 -> 502 staging workflow simulation (VPS-like PostgreSQL)", () => {
  it("fails cleanly without HTML leakage or extra retries, retains both holds, and supports auditable settlement", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"error":"upstream failed dependency"}', {
          status: 424,
          headers: { "content-type": "application/json", "x-request-id": "arvan-424-req-1" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(NGINX_502_HTML, {
          status: 502,
          headers: { "content-type": "text/html", "x-request-id": "arvan-502-req-2" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let runId: string;
    try {
      runId = await enqueueWorkflow(devUser!, project!, { kind: "spec", provider: "gemini" });
      const worked = await workOne(undefined, { runId });
      expect(worked).toBe(true);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }

    // Exactly two gateway calls: Gemini-2.5-Pro (424) -> Gemini-2.5-Flash (502). No third call or retry.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const req1Body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    const req2Body = JSON.parse(String(fetchMock.mock.calls[1]![1]?.body));
    expect(req1Body.model).toBe("Gemini-2.5-Pro");
    expect(req2Body.model).toBe("Gemini-2.5-Flash");
    expect(req2Body.max_tokens).toBe(8000);
    expect(req2Body.response_format).toEqual({ type: "json_object" });

    // Workflow run is failed with sanitized Persian error and request ID; no raw nginx HTML leaked.
    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId!));
    expect(run?.status).toBe("failed");
    expect(run?.error).toContain("HTTP 502");
    expect(run?.error).toContain("arvan-502-req-2");
    expect(run?.error).not.toMatch(/<html|nginx|Bad Gateway/i);

    // No automatic retry when worker polls again.
    expect(await workOne(undefined, { runId })).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Both reservations are retained in 'held' state with zero usage_records created.
    const reservations = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.runId, runId!));
    expect(reservations).toHaveLength(2);
    expect(reservations.every((r) => r.state === "held")).toBe(true);
    expect(reservations.every((r) => r.usedPlatformKey === true)).toBe(true);
    expect(reservations.every((r) => (r.reservedToman ?? 0) > 0)).toBe(true);
    // Gemini-2.5-Pro reservation cap is strictly higher than Kimi-K2.6 cap.
    const amounts = reservations.map((r) => Number(r.reservedToman)).sort((a, b) => b - a);
    expect(amounts[0]!).toBeGreaterThan(amounts[1]!);

    const recordsBefore = await database
      .select()
      .from(schema.usageRecords)
      .where(eq(schema.usageRecords.runId, runId!));
    expect(recordsBefore).toHaveLength(0);

    // Auditable settlement Case B: settle a held reservation with invoice-confirmed non-zero cost.
    const [resWithInvoiceCost, resWithZeroCost] = reservations;
    await client.query(
      `WITH guard AS (SELECT pg_advisory_xact_lock(19871205)),
       settled AS (
         UPDATE usage_reservations
         SET state = 'settled', tokens = $2, reserved_toman = $3
         FROM guard
         WHERE id = $1::uuid AND state = 'held'
         RETURNING id, user_id, project_id, run_id, used_platform_key
       )
       INSERT INTO usage_records (
         user_id, project_id, provider, model, purpose,
         input_tokens, output_tokens, used_platform_key,
         reservation_id, run_id, agent_role, gateway,
         estimated_cost_toman, tariff_snapshot
       )
       SELECT
         user_id, project_id, 'arvan', 'Kimi-K2.6', 'spec',
         $4, $5, used_platform_key,
         id, run_id, 'architect', 'api.arvancloudai.ir',
         $3, $6::jsonb
       FROM settled`,
      [
        resWithInvoiceCost!.id,
        1500,
        1200,
        1200,
        300,
        JSON.stringify({
          source: "arvan-invoice-reconciliation",
          invoiceRef: "arvan-2026-12-03-req-2",
          reconciledAt: "2026-12-03T17:00:00Z",
          inputTomanPerMillion: 304000,
          outputTomanPerMillion: 1280000,
          updatedAt: "2026-12-03T17:00:00Z",
        }),
      ],
    );

    // Auditable settlement Case A: release only after Arvan billing confirms 0 Toman charge.
    await client.query(
      `UPDATE usage_reservations SET state = 'released' WHERE id = $1::uuid AND state = 'held'`,
      [resWithZeroCost!.id],
    );

    const reservationsAfter = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.runId, runId!));
    expect(reservationsAfter.map((r) => r.state).sort()).toEqual(["released", "settled"]);

    const recordsAfter = await database
      .select()
      .from(schema.usageRecords)
      .where(eq(schema.usageRecords.runId, runId!));
    expect(recordsAfter).toHaveLength(1);
    expect(recordsAfter[0]).toMatchObject({
      reservationId: resWithInvoiceCost!.id,
      estimatedCostToman: 1200,
      model: "Kimi-K2.6",
    });
  });
});
