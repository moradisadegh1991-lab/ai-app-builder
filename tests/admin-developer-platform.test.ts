import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminPlanUpdateSchema } from "@/lib/admin/platform";
import { agentModelOverridesSchema, listAgentModelConfigs } from "@/lib/ai/agent-models";

const h = vi.hoisted(() => ({
  user: vi.fn(),
  loadUsers: vi.fn(),
  setPlan: vi.fn(),
  loadWorkflows: vi.fn(),
  cancelWorkflow: vi.fn(),
  loadDev: vi.fn(),
  saveAgentModels: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireApiUser: h.user }));
vi.mock("@/lib/ai/admin-pricing", async () => {
  const { HttpError } = await import("@/lib/http");
  return {
    isPricingAdmin: (id: string) => id === "admin-1",
    requirePricingAdmin: (id: string) => {
      if (id !== "admin-1") throw new HttpError(403, "Forbidden");
    },
  };
});
vi.mock("@/lib/ai/agent-models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/agent-models")>();
  return {
    ...actual,
    saveAgentModelOverrides: h.saveAgentModels,
  };
});
vi.mock("@/lib/admin/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/platform")>();
  return {
    ...actual,
    loadAdminUsers: h.loadUsers,
    setUserSubscriptionPlan: h.setPlan,
    loadAdminWorkflows: h.loadWorkflows,
    cancelAdminWorkflow: h.cancelWorkflow,
  };
});
vi.mock("@/lib/developer/dashboard", () => ({
  loadDeveloperOverview: h.loadDev,
}));

import { GET as getAdminUsers, PATCH as patchAdminUsers } from "../src/app/api/admin/users/route";
import { GET as getAdminWorkflows, DELETE as deleteAdminWorkflow } from "../src/app/api/admin/workflows/route";
import { GET as getDeveloperOverview } from "../src/app/api/developer/overview/route";
import { GET as getAgentModels, PUT as putAgentModels } from "../src/app/api/developer/agent-models/route";

describe("admin & developer platform routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates adminPlanUpdateSchema strictly", () => {
    const valid = adminPlanUpdateSchema.parse({
      userId: "11111111-1111-4111-8111-111111111111",
      plan: "plus",
      days: 30,
    });
    expect(valid.plan).toBe("plus");
    expect(() => adminPlanUpdateSchema.parse({ userId: "not-a-uuid", plan: "plus" })).toThrow();
    expect(() =>
      adminPlanUpdateSchema.parse({
        userId: "11111111-1111-4111-8111-111111111111",
        plan: "enterprise",
      }),
    ).toThrow();
  });

  it("blocks non-admin users from /api/admin/users and /api/admin/workflows", async () => {
    h.user.mockResolvedValue({ id: "regular-user" });

    const r1 = await getAdminUsers(new Request("http://localhost/api/admin/users"));
    expect(r1.status).toBe(403);

    const r2 = await getAdminWorkflows();
    expect(r2.status).toBe(403);

    const r3 = await deleteAdminWorkflow(new Request("http://localhost/api/admin/workflows?runId=abc", { method: "DELETE" }));
    expect(r3.status).toBe(403);
  });

  it("allows admins to search users and update subscription plans", async () => {
    h.user.mockResolvedValue({ id: "admin-1" });
    h.loadUsers.mockResolvedValue([{ id: "u1", email: "founder@example.com", plan: "free" }]);
    h.setPlan.mockResolvedValue({ userId: "11111111-1111-4111-8111-111111111111", plan: "pro", currentPeriodEnd: "2027-01-01T00:00:00.000Z" });

    const getRes = await getAdminUsers(new Request("http://localhost/api/admin/users?q=founder"));
    expect(getRes.status).toBe(200);
    expect(h.loadUsers).toHaveBeenCalledWith("founder");

    const patchRes = await patchAdminUsers(
      new Request("http://localhost/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: "11111111-1111-4111-8111-111111111111",
          plan: "pro",
          days: 90,
        }),
      }),
    );
    expect(patchRes.status).toBe(200);
    expect(h.setPlan).toHaveBeenCalledWith({
      userId: "11111111-1111-4111-8111-111111111111",
      plan: "pro",
      days: 90,
    });
  });

  it("allows admins to inspect workflows and cancel a run, rejecting missing runId", async () => {
    h.user.mockResolvedValue({ id: "admin-1" });
    h.loadWorkflows.mockResolvedValue({ queued: 1, running: 0, stuck: 0, succeeded24h: 4, failed24h: 0, runs: [] });
    h.cancelWorkflow.mockResolvedValue({ ok: true, runId: "22222222-2222-4222-8222-222222222222" });

    const listRes = await getAdminWorkflows();
    expect(listRes.status).toBe(200);

    const badDel = await deleteAdminWorkflow(new Request("http://localhost/api/admin/workflows", { method: "DELETE" }));
    expect(badDel.status).toBe(400);

    const okDel = await deleteAdminWorkflow(
      new Request("http://localhost/api/admin/workflows?runId=22222222-2222-4222-8222-222222222222", { method: "DELETE" }),
    );
    expect(okDel.status).toBe(200);
    expect(h.cancelWorkflow).toHaveBeenCalledWith("22222222-2222-4222-8222-222222222222");
  });

  it("scopes /api/developer/overview strictly to the authenticated user", async () => {
    h.user.mockResolvedValue({ id: "dev-user-42" });
    h.loadDev.mockResolvedValue({ stats: { totalProjects: 3 } });

    const res = await getDeveloperOverview();
    expect(res.status).toBe(200);
    expect(h.loadDev).toHaveBeenCalledWith("dev-user-42");
  });

  it("exposes Arvan per-agent model config and restricts updates to admins", async () => {
    expect(() => agentModelOverridesSchema.parse({ overrides: { architect: "Gemini-2.5-Pro", frontend: "Kimi-K2.6" } })).not.toThrow();
    expect(() => agentModelOverridesSchema.parse({ overrides: { architect: "bad<script>" } })).toThrow();

    const cfg = listAgentModelConfigs();
    expect(cfg.roles).toHaveLength(6);
    expect(cfg.catalog.length).toBeGreaterThan(50);

    h.user.mockResolvedValue({ id: "regular-dev" });
    const getRes = await getAgentModels();
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { canEdit: boolean };
    expect(getJson.canEdit).toBe(false);

    const deniedPut = await putAgentModels(
      new Request("http://localhost/api/developer/agent-models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ overrides: { architect: "Gemini-2.5-Pro" } }),
      }),
    );
    expect(deniedPut.status).toBe(403);

    h.user.mockResolvedValue({ id: "admin-1" });
    const okPut = await putAgentModels(
      new Request("http://localhost/api/developer/agent-models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ overrides: { architect: "Gemini-2.5-Pro", frontend: "Kimi-K2.6" } }),
      }),
    );
    expect(okPut.status).toBe(200);
    expect(h.saveAgentModels).toHaveBeenCalledWith({ architect: "Gemini-2.5-Pro", frontend: "Kimi-K2.6" });
  });
});
