import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ user: vi.fn(), save: vi.fn(), list: vi.fn(), sync: vi.fn(), clearModel: vi.fn(), clearAll: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireApiUser: h.user }));
vi.mock("@/lib/db", () => ({ db: () => ({ select: () => ({ from: h.list }) }), schema: { aiTariffs: {} } }));
vi.mock("@/lib/ai/arvan-catalog-sync", () => ({ syncArvanCatalog: h.sync }));
vi.mock("@/lib/ai/model-circuit-breaker", () => ({
  getActiveModelCooldowns: () => [{ model: "Gemini-2.5-Flash", status: 404, failures: 1, openedAt: 1, cooldownUntil: 9999999999999 }],
  recordModelSuccess: h.clearModel,
  resetModelCircuitBreaker: h.clearAll,
}));
vi.mock("@/lib/ai/admin-pricing", async () => {
  const { z } = await import("zod");
  const { HttpError } = await import("@/lib/http");
  return {
    requirePricingAdmin: (id: string, email?: string | null) => {
      if (id !== "admin" && email !== "admin@example.com") throw new HttpError(403, "Forbidden");
    },
    saveTariff: h.save,
    tariffInput: z.object({ model: z.string(), inputTomanPerMillion: z.number().positive(), outputTomanPerMillion: z.number().positive() }).strict(),
  };
});
import { GET, POST, PUT } from "../src/app/api/admin/ai-pricing/route";
const body = { model: "google/gemini-2.5-pro", inputTomanPerMillion: 100, outputTomanPerMillion: 200 };
function request(origin: string, value: unknown = body, method: "PUT" | "POST" = "PUT") {
  return new Request("https://example.com/api/admin/ai-pricing", { method, headers: { origin, "content-type": "application/json" }, body: JSON.stringify(value) });
}
beforeEach(() => {
  vi.clearAllMocks();
  h.user.mockResolvedValue({ id: "admin", email: "admin@example.com" });
  h.list.mockResolvedValue([]);
  h.save.mockResolvedValue(body);
  h.sync.mockResolvedValue({
    source: "live",
    checkedAt: "2026-12-17T00:00:00.000Z",
    expiresAt: 1800000000000,
    totalGatewayModels: 10,
    trackedModels: ["Gemini-2.5-Flash", "Kimi-K2.6"],
    availableModels: ["Kimi-K2.6"],
    missingModels: ["Gemini-2.5-Flash"],
  });
});
describe("pricing API authorization", () => {
  it("rejects non-admin reads and writes without touching storage", async () => {
    h.user.mockResolvedValue({ id: "other", email: "other@example.com" });
    expect((await GET()).status).toBe(403);
    expect((await PUT(request("https://example.com"))).status).toBe(403);
    expect((await POST(request("https://example.com", { action: "syncCatalog" }, "POST"))).status).toBe(403);
    expect(h.list).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("rejects cross-origin and invalid requests before saving", async () => {
    expect((await PUT(request("https://evil.example"))).status).toBe(403);
    expect((await POST(request("https://evil.example", { action: "syncCatalog" }, "POST"))).status).toBe(403);
    expect((await PUT(request("https://example.com", { ...body, inputTomanPerMillion: 0 }))).status).toBe(400);
    expect(h.save).not.toHaveBeenCalled();
  });
  it("accepts a valid same-origin admin request and returns arvanModelHealth in GET/POST", async () => {
    const getRes = await GET();
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.arvanModelHealth.cooldowns).toHaveLength(1);
    expect(getJson.arvanModelHealth.catalog.missingModels).toEqual(["Gemini-2.5-Flash"]);

    const syncRes = await POST(request("https://example.com", { action: "syncCatalog" }, "POST"));
    expect(syncRes.status).toBe(200);
    expect(h.sync).toHaveBeenCalledWith({ forceRefresh: true });

    const clearOne = await POST(request("https://example.com", { action: "clearCooldown", model: "Gemini-2.5-Flash" }, "POST"));
    expect(clearOne.status).toBe(200);
    expect(h.clearModel).toHaveBeenCalledWith("Gemini-2.5-Flash");

    const clearAll = await POST(request("https://example.com", { action: "clearCooldown" }, "POST"));
    expect(clearAll.status).toBe(200);
    expect(h.clearAll).toHaveBeenCalledTimes(1);

    expect((await PUT(request("https://example.com"))).status).toBe(200);
    expect(h.save).toHaveBeenCalledWith("admin", body);
  });
});
