import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createZarinpalPaymentRequest } from "@/billing/zarinpal";
import { executeRows, withTransaction } from "@/lib/db";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

const checkoutSchema = z.object({
  workspaceId: z.string().uuid(),
  planOrPackCode: z.enum(["starter", "pro", "agency", "topup_100"]),
});

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (raw) => checkoutSchema.parse(raw));

    // Verify the authenticated user owns or belongs to this workspace.
    const authorized = await withTransaction(async (tx) => {
      const rows = await executeRows<{ id: string }>(
        tx,
        sql`
          SELECT w.id
          FROM workspaces w
          LEFT JOIN workspace_members wm
            ON wm.workspace_id = w.id AND wm.user_id = ${user.id}::uuid
          WHERE w.id = ${body.workspaceId}::uuid
            AND (w.owner_user_id = ${user.id}::uuid OR wm.user_id IS NOT NULL)
          LIMIT 1
        `,
      );
      return rows.length > 0;
    });

    if (!authorized) {
      throw new HttpError(403, "دسترسی به این فضای کاری مجاز نیست.");
    }

    const result = await createZarinpalPaymentRequest({
      workspaceId: body.workspaceId,
      planOrPackCode: body.planOrPackCode,
      email: user.email,
    });

    return NextResponse.json({
      invoiceId: result.invoiceId,
      authority: result.authority,
      amountToman: result.amountToman,
      redirectUrl: result.paymentUrl,
    });
  });
}
