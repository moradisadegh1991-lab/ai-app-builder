import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { requestOxaPayPayment } from "@/billing/oxapay";
import { ensurePersonalWorkspaceForUser } from "@/growth/remix";
import { resolvedRuntimeCryptoState } from "@/lib/billing/crypto-payments";
import { executeRows, withTransaction } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

const requestSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  planOrPackCode: z.enum(["starter", "pro", "agency", "topup_100"]).default("topup_100"),
});

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (raw) => requestSchema.parse(raw));

    let workspaceId = body.workspaceId;
    if (workspaceId) {
      const authorized = await withTransaction(async (tx) => {
        const rows = await executeRows<{ id: string }>(
          tx,
          sql`
            SELECT w.id
            FROM workspaces w
            LEFT JOIN workspace_members wm
              ON wm.workspace_id = w.id AND wm.user_id = ${user.id}::uuid
            WHERE w.id = ${workspaceId}::uuid
              AND (w.owner_user_id = ${user.id}::uuid OR wm.user_id IS NOT NULL)
            LIMIT 1
          `,
        );
        return rows.length > 0;
      });
      if (!authorized) {
        throw new HttpError(403, "دسترسی به این فضای کاری مجاز نیست.");
      }
    } else {
      workspaceId = await ensurePersonalWorkspaceForUser(user.id, user.name);
    }

    const cryptoState = await resolvedRuntimeCryptoState().catch(() => null);
    const usdToTomanRate = cryptoState?.settings.crypto.usdToToman ?? env.usdToToman();

    const result = await requestOxaPayPayment({
      workspaceId,
      planOrPackCode: body.planOrPackCode,
      email: user.email,
      options: { usdToTomanRate },
    });

    return NextResponse.json({
      invoiceId: result.invoiceId,
      trackId: result.trackId,
      amountToman: result.amountToman,
      amountUsdt: result.amountUsdt,
      redirectUrl: result.paymentUrl,
    });
  });
}
