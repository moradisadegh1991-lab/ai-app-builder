import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { handleRoute, HttpError, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";
import { requirePricingAdmin, saveTariff, tariffInput } from "@/lib/ai/admin-pricing";
import { getActiveModelCooldowns, recordModelSuccess, resetModelCircuitBreaker } from "@/lib/ai/model-circuit-breaker";
import { syncArvanCatalog } from "@/lib/ai/arvan-catalog-sync";

const healthActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("syncCatalog") }),
  z.object({ action: z.literal("clearCooldown"), model: z.string().trim().min(1).max(120).optional() }),
]);

export async function GET(request?: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const refreshCatalog = request ? new URL(request.url).searchParams.get("refreshCatalog") === "1" : false;
    const [entries, catalog] = await Promise.all([
      db()
        .select()
        .from(schema.aiTariffs)
        .catch(() => []),
      syncArvanCatalog({ forceRefresh: refreshCatalog }),
    ]);
    return NextResponse.json(
      {
        entries,
        arvanModelHealth: {
          cooldowns: getActiveModelCooldowns(),
          catalog,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) throw new HttpError(403, "مبدأ درخواست مجاز نیست.");
    const input = await readJson(request, (value) => healthActionSchema.parse(value));
    if (input.action === "syncCatalog") {
      const catalog = await syncArvanCatalog({ forceRefresh: true });
      return NextResponse.json({
        arvanModelHealth: {
          cooldowns: getActiveModelCooldowns(),
          catalog,
        },
      });
    }
    if (input.model) {
      recordModelSuccess(input.model);
    } else {
      resetModelCircuitBreaker();
    }
    const catalog = await syncArvanCatalog({ forceRefresh: false });
    return NextResponse.json({
      arvanModelHealth: {
        cooldowns: getActiveModelCooldowns(),
        catalog,
      },
    });
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) throw new HttpError(403, "مبدأ درخواست مجاز نیست.");
    const input = await readJson(request, value => tariffInput.parse(value));
    return NextResponse.json({ price: await saveTariff(user.id, input) });
  });
}
