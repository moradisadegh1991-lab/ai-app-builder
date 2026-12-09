import { describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { capacityProbeSchema, type CapacityProbe } from "../src/lib/agents/contracts";
// The same standalone JS module is mounted in the isolated Worker container.
import { verifyLastSeat } from "../worker/capacity.mjs";

const probe: CapacityProbe = {
  readPath: "/api/classes",
  remainingPath: ["0", "remaining"],
  writePath: "/api/classes/1/enroll",
  setup: [],
  contenders: [{ name: "A", contact: "09000000001" }, { name: "B", contact: "09000000002" }],
};
const base = "http://preview.test:4173";

describe("last-seat runtime acceptance", () => {
  it("uses the PostgreSQL capacity invariant and requires zero places after one accepted request", async () => {
    const db = new PGlite();
    try {
      await db.exec("CREATE TABLE class (remaining integer CHECK (remaining >= 0)); INSERT INTO class VALUES (1)");
      const api = vi.fn(async (url: URL, init: RequestInit) => {
        expect(url.origin).toBe(base);
        expect(init.redirect).toBe("error");
        if (init.method === "GET") return Response.json((await db.query("SELECT remaining FROM class")).rows);
        const accepted = await db.query("UPDATE class SET remaining = remaining - 1 WHERE remaining > 0 RETURNING remaining");
        return Response.json({}, { status: accepted.rows.length ? 201 : 409 });
      });
      await expect(verifyLastSeat(base, probe, api)).resolves.toBeUndefined();
      expect(api).toHaveBeenCalledTimes(4);
    } finally {
      await db.close();
    }
  });

  it("rejects double acceptance, a missing fixture and a wrong counter", async () => {
    const scenario = (before: number, after: number, statuses: number[]) => vi.fn(async (_url: URL, init: RequestInit) =>
      init.method === "POST"
        ? Response.json({}, { status: statuses.shift()! })
        : Response.json([{ remaining: statuses.length === 2 ? before : after }]));
    await expect(verifyLastSeat(base, probe, scenario(1, -1, [201, 201]))).rejects.toThrow("201/201");
    await expect(verifyLastSeat(base, probe, scenario(2, 0, [201, 409]))).rejects.toThrow("exactly one place");
    await expect(verifyLastSeat(base, probe, scenario(1, 1, [201, 409]))).rejects.toThrow("not zero");
  });

  it("accepts only local concrete routes and distinct synthetic contenders", () => {
    expect(capacityProbeSchema.safeParse(probe).success).toBe(true);
    for (const writePath of ["https://example.test/api/x", "/api/../x", "/api/%2f", "/api/classes/:id", "/api/classes?q=x"]) {
      expect(capacityProbeSchema.safeParse({ ...probe, writePath }).success).toBe(false);
    }
    expect(capacityProbeSchema.safeParse({ ...probe, contenders: [probe.contenders[0], probe.contenders[0]] }).success).toBe(false);
  });
});
