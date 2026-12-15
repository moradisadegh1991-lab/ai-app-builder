import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  DEFAULT_FREE_TIER_RPD,
  DEFAULT_FREE_TIER_RPM,
  enforceFreeTierRateLimit,
  freeTierLimits,
} from "../src/lib/billing/free-tier";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;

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
  vi.unstubAllEnvs();
  await client.exec("DELETE FROM rate_limits;");
});

describe("P5-4 AI Studio–style Free Tier RPM / RPD rate limits", () => {
  it("resolves default and env-overridden RPM/RPD limits safely", () => {
    expect(freeTierLimits()).toEqual({
      rpm: DEFAULT_FREE_TIER_RPM,
      rpd: DEFAULT_FREE_TIER_RPD,
    });
    vi.stubEnv("FREE_TIER_RPM", "3");
    vi.stubEnv("FREE_TIER_RPD", "12");
    expect(freeTierLimits()).toEqual({ rpm: 3, rpd: 12 });
  });

  it("blocks free-tier platform calls past RPM and RPD with clear 429 messages", async () => {
    vi.stubEnv("FREE_TIER_RPM", "2");
    vi.stubEnv("FREE_TIER_RPD", "5");

    const base = {
      userId: "free-user-rpm",
      planId: "free" as const,
      isDeveloper: false,
      usedPlatformKey: true,
      hasWalletOrCredit: false,
    };

    await enforceFreeTierRateLimit(base);
    await enforceFreeTierRateLimit(base);
    await expect(enforceFreeTierRateLimit(base)).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining("سقف درخواست دقیقه‌ای طرح رایگان"),
    });

    // Separate user hits RPD limit when RPM is higher than RPD
    vi.stubEnv("FREE_TIER_RPM", "10");
    vi.stubEnv("FREE_TIER_RPD", "2");
    const rpdUser = { ...base, userId: "free-user-rpd" };
    await enforceFreeTierRateLimit(rpdUser);
    await enforceFreeTierRateLimit(rpdUser);
    await expect(enforceFreeTierRateLimit(rpdUser)).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining("سهمیهٔ رایگان روزانه"),
    });
  });

  it("bypasses Free Tier RPM/RPD for wallet-funded, paid-plan, developer, and BYOK users", async () => {
    vi.stubEnv("FREE_TIER_RPM", "1");
    vi.stubEnv("FREE_TIER_RPD", "1");

    // Wallet-funded user bypasses free-tier limits
    for (let i = 0; i < 3; i += 1) {
      await enforceFreeTierRateLimit({
        userId: "wallet-user",
        planId: "free",
        isDeveloper: false,
        usedPlatformKey: true,
        hasWalletOrCredit: true,
      });
    }

    // Paid plan user bypasses free-tier limits
    for (let i = 0; i < 3; i += 1) {
      await enforceFreeTierRateLimit({
        userId: "pro-user",
        planId: "pro",
        isDeveloper: false,
        usedPlatformKey: true,
        hasWalletOrCredit: false,
      });
    }

    // BYOK user bypasses free-tier limits
    for (let i = 0; i < 3; i += 1) {
      await enforceFreeTierRateLimit({
        userId: "byok-user",
        planId: "free",
        isDeveloper: false,
        usedPlatformKey: false,
        hasWalletOrCredit: false,
      });
    }
  });
});
