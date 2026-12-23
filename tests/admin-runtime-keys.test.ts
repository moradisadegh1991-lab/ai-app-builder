import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  clearRuntimeKeyCaches,
  getRuntimeAiGatewaySettings,
  getRuntimeMultiGatewaySettings,
  getRuntimeStoragePreviewSettings,
  saveRuntimeAiGatewaySettings,
  saveRuntimeMultiGatewaySettings,
  saveRuntimeStoragePreviewSettings,
} from "../src/lib/platform/settings-store";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => {
  const actualSchema = await import("../src/lib/db/schema");
  return {
    db: () => h.database,
    schema: actualSchema,
  };
});

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let adminId: string;

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  clearRuntimeKeyCaches();
  await client.exec("TRUNCATE TABLE platform_settings, users RESTART IDENTITY CASCADE;");
  const [admin] = await database.insert(schema.users).values({ email: "admin@idea2app.ir" }).returning();
  adminId = admin!.id;
});

describe("Encrypted Runtime Gateway & AI Keys Store", () => {
  it("encrypts, masks, retrieves, and clears Zibal, Zarinpal, and OxaPay credentials", async () => {
    const saved = await saveRuntimeMultiGatewaySettings(adminId, {
      zibal: { enabled: true, sandbox: false, merchantId: "zibal-live-merchant-9988" },
      zarinpal: { enabled: true, sandbox: true, merchantId: "11111111-2222-3333-4444-555555555555" },
      oxapay: { enabled: true, usdToToman: 88_000, merchantApiKey: "OXA-LIVE-SECRET-KEY-7766" },
    });

    expect(saved.zibal.enabled).toBe(true);
    expect(saved.zibal.merchantId).toBe("zibal-live-merchant-9988");
    expect(saved.zibal.source).toBe("db");
    expect(saved.zibal.merchantIdMasked).not.toBe("zibal-live-merchant-9988");

    expect(saved.oxapay.usdToToman).toBe(88_000);
    expect(saved.oxapay.merchantApiKey).toBe("OXA-LIVE-SECRET-KEY-7766");
    expect(saved.oxapay.hasMerchantApiKey).toBe(true);

    // Clear OxaPay key while keeping Zibal intact
    const cleared = await saveRuntimeMultiGatewaySettings(adminId, {
      zibal: { enabled: true, sandbox: false },
      zarinpal: { enabled: true, sandbox: true },
      oxapay: { enabled: false, usdToToman: 88_000, clearMerchantApiKey: true },
    });
    expect(cleared.zibal.merchantId).toBe("zibal-live-merchant-9988");
    expect(cleared.oxapay.hasMerchantApiKey).toBe(false);

    const reloaded = await getRuntimeMultiGatewaySettings(true);
    expect(reloaded.zibal.merchantId).toBe("zibal-live-merchant-9988");
  });

  it("encrypts and retrieves AI gateway config, tier slugs, and provider API keys", async () => {
    const saved = await saveRuntimeAiGatewaySettings(adminId, {
      gatewayKind: "litellm",
      gatewayBaseUrl: "http://127.0.0.1:4000/v1",
      gatewayApiKey: "sk-litellm-master-secret",
      fastModel: "tier-fast",
      standardModel: "tier-standard",
      premiumModel: "tier-premium",
      avalaiApiKey: "aa-avalai-secret-key",
      openrouterApiKey: "sk-or-v1-secret-key",
    });

    expect(saved.gatewayKind).toBe("litellm");
    expect(saved.gatewayBaseUrl).toBe("http://127.0.0.1:4000/v1");
    expect(saved.gatewayApiKey).toBe("sk-litellm-master-secret");
    expect(saved.avalaiApiKey).toBe("aa-avalai-secret-key");
    expect(saved.openrouterApiKey).toBe("sk-or-v1-secret-key");
    expect(saved.hasGatewayApiKey).toBe(true);
    expect(saved.gatewayApiKeyMasked).not.toBe("sk-litellm-master-secret");

    const reloaded = await getRuntimeAiGatewaySettings(true);
    expect(reloaded.standardModel).toBe("tier-standard");
    expect(reloaded.avalaiApiKey).toBe("aa-avalai-secret-key");
  });

  it("encrypts, masks, retrieves, and clears S3 object storage & Sandpack bundler settings", async () => {
    const saved = await saveRuntimeStoragePreviewSettings(adminId, {
      s3Endpoint: "https://account123.r2.cloudflarestorage.com/",
      s3Region: "auto",
      s3Bucket: "ideaapp-sites",
      s3PublicBaseUrl: "https://sites.anzanagenticai.ir/",
      s3AccessKeyId: "AKIA-TEST-ACCESS-KEY-1234",
      s3SecretAccessKey: "SECRET-TEST-KEY-9876543210",
      sandpackBundlerUrl: "https://bundler.anzanagenticai.ir/",
    });

    expect(saved.s3Endpoint).toBe("https://account123.r2.cloudflarestorage.com");
    expect(saved.s3Region).toBe("auto");
    expect(saved.s3Bucket).toBe("ideaapp-sites");
    expect(saved.s3PublicBaseUrl).toBe("https://sites.anzanagenticai.ir");
    expect(saved.sandpackBundlerUrl).toBe("https://bundler.anzanagenticai.ir");
    expect(saved.s3Source).toBe("db");
    expect(saved.s3AccessKeyId).toBe("AKIA-TEST-ACCESS-KEY-1234");
    expect(saved.s3AccessKeyIdMasked).not.toBe("AKIA-TEST-ACCESS-KEY-1234");
    expect(saved.s3SecretAccessKey).toBe("SECRET-TEST-KEY-9876543210");
    expect(saved.s3SecretAccessKeyMasked).not.toBe("SECRET-TEST-KEY-9876543210");

    const cleared = await saveRuntimeStoragePreviewSettings(adminId, {
      s3Endpoint: "https://account123.r2.cloudflarestorage.com",
      s3Region: "auto",
      s3Bucket: "ideaapp-sites",
      s3PublicBaseUrl: "https://sites.anzanagenticai.ir",
      clearS3SecretAccessKey: true,
      sandpackBundlerUrl: "https://bundler.anzanagenticai.ir",
    });
    expect(cleared.hasS3AccessKeyId).toBe(true);
    expect(cleared.hasS3SecretAccessKey).toBe(false);

    const reloaded = await getRuntimeStoragePreviewSettings(true);
    expect(reloaded.s3Bucket).toBe("ideaapp-sites");
    expect(reloaded.hasS3SecretAccessKey).toBe(false);
  });
});
