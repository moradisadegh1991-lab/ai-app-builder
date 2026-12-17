import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { HttpError } from "../src/lib/http";
import {
  getRuntimeHostingPrices,
  getRuntimePaymentSettings,
  saveRuntimeHostingPrices,
  saveRuntimePaymentSettings,
} from "../src/lib/platform/settings-store";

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

import { GET as financeSettingsGet, PUT as financeSettingsPut } from "../src/app/api/admin/finance/settings/route";
import { GET as supportGet, PATCH as supportPatch, POST as supportPost } from "../src/app/api/support/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let adminUser: schema.User;
let regularUser: schema.User;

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
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "test-session-secret-32-chars-minimum-000");
  await client.exec("DELETE FROM support_tickets; DELETE FROM platform_settings; DELETE FROM users;");

  [adminUser] = await database.insert(schema.users).values({ email: "finance-admin@example.com" }).returning();
  [regularUser] = await database.insert(schema.users).values({ email: "customer@example.com" }).returning();

  vi.stubEnv("PRICING_ADMIN_USER_IDS", adminUser!.id);
  h.sessionUser = adminUser!;
});

describe("Encrypted Runtime Payment Settings, Hosting Prices & PostgreSQL Smart Support", () => {
  it("encrypts Zarinpal Merchant ID at rest and returns masked metadata to admins", async () => {
    const secretMerchant = "12345678-aaaa-bbbb-cccc-1234567890ef";
    await saveRuntimePaymentSettings(adminUser!.id, {
      bankGateway: {
        enabled: true,
        name: "زرین‌پال آزمایشی",
        provider: "zarinpal",
        sandbox: true,
        merchantHint: "",
      },
      crypto: {
        enabled: true,
        usdtTrc20Address: "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE",
        tonAddress: "",
        btcAddress: "",
        usdToToman: 70_000,
        noteFa: "تست پرداخت رمزارز",
        noteAr: "",
        noteEn: "",
      },
      zarinpalMerchantId: secretMerchant,
    });
    await saveRuntimeHostingPrices(adminUser!.id, {
      monthlyToman: 320_000,
      quarterlyToman: 850_000,
      semiannualToman: 1_600_000,
      annualToman: 2_900_000,
    });

    const [row] = await database
      .select()
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, "payment_gateways"));
    expect(row?.encryptedSecret).toBeTruthy();
    expect(row?.encryptedSecret).not.toContain(secretMerchant);

    const runtime = await getRuntimePaymentSettings();
    expect(runtime.zarinpalMerchantId).toBe(secretMerchant);
    expect(runtime.hasZarinpalMerchantId).toBe(true);
    expect(runtime.zarinpalMerchantHint).not.toBe(secretMerchant);
    expect(runtime.crypto.usdToToman).toBe(70_000);

    const hosting = await getRuntimeHostingPrices();
    expect(hosting.monthlyToman).toBe(320_000);
    expect(hosting.annualToman).toBe(2_900_000);
  });

  it("guards /api/admin/finance/settings for admin + same-origin CSRF", async () => {
    h.sessionUser = regularUser!;
    const denied = await financeSettingsGet();
    expect(denied.status).toBe(403);

    h.sessionUser = adminUser!;
    const crossOriginPut = await financeSettingsPut(
      new Request("https://app.example.com/api/admin/finance/settings", {
        method: "PUT",
        headers: { "content-type": "application/json", origin: "https://evil.example.com" },
        body: JSON.stringify({}),
      }),
    );
    expect(crossOriginPut.status).toBe(403);

    const validPut = await financeSettingsPut(
      new Request("http://localhost/api/admin/finance/settings", {
        method: "PUT",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({
          bankGateway: { enabled: true, name: "زرین‌پال", provider: "zarinpal", sandbox: false },
          zarinpalMerchantId: "aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb",
          crypto: {
            enabled: true,
            usdtTrc20Address: "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE",
            tonAddress: "",
            btcAddress: "",
            usdToToman: 68_000,
            noteFa: "تست",
            noteAr: "",
            noteEn: "",
          },
          hostingPrices: {
            monthlyToman: 290_000,
            quarterlyToman: 790_000,
            semiannualToman: 1_490_000,
            annualToman: 2_690_000,
          },
        }),
      }),
    );
    expect(validPut.status).toBe(200);
    const json = await validPut.json();
    expect(json.settings.hasZarinpalMerchantId).toBe(true);
    expect(json.settings.zarinpalMerchantIdMasked).not.toContain("aaaaaaaa-1111-2222-3333");
  });

  it("handles AI/context-aware support chat without leaking vendor names and stores tickets in PostgreSQL", async () => {
    h.sessionUser = regularUser!;

    const chatRes = await supportPost(
      new Request("http://localhost/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "chat",
          message: "چطور پروژه را به صورت ZIP دانلود کنم یا روی زیردامنه منتشر کنم؟",
          pagePath: "/dashboard",
          language: "fa",
        }),
      }),
    );
    expect(chatRes.status).toBe(200);
    const chatData = await chatRes.json();
    expect(chatData.ok).toBe(true);
    expect(chatData.reply).toContain("ZIP");
    expect(chatData.reply).not.toMatch(/آروان|Arvan|Vercel|ورسل|Neon|نئون|Liara|لیارا/i);

    const ticketRes = await supportPost(
      new Request("http://localhost/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "ticket",
          stage: "delivery",
          language: "fa",
          message: "درخواست راهنمایی درباره فعال‌سازی زیردامنه پروژه",
        }),
      }),
    );
    expect(ticketRes.status).toBe(201);
    const { ticket } = await ticketRes.json();
    expect(ticket.status).toBe("open");

    // Non-admin cannot reply
    const userPatch = await supportPatch(
      new Request("http://localhost/api/support", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticketId: ticket.id, reply: "Unauthorized", status: "answered" }),
      }),
    );
    expect(userPatch.status).toBe(403);

    // Admin replies
    h.sessionUser = adminUser!;
    const adminPatch = await supportPatch(
      new Request("http://localhost/api/support", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticketId: ticket.id, reply: "زیردامنه بررسی و آماده فعال‌سازی است.", status: "answered" }),
      }),
    );
    expect(adminPatch.status).toBe(200);
    const patched = await adminPatch.json();
    expect(patched.ticket.status).toBe("answered");

    // User reads ticket & sees reply
    h.sessionUser = regularUser!;
    const userList = await supportGet();
    const listed = await userList.json();
    expect(listed.tickets.some((t: { id: string; reply?: string }) => t.id === ticket.id && t.reply?.includes("آماده"))).toBe(true);
  });
});
