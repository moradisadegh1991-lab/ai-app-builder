import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const profileSchema = z.object({
  name: z.string().trim().min(2, "نام نمایشی باید حداقل ۲ کاراکتر باشد.").max(80),
});

export async function PATCH(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (v) => profileSchema.parse(v));

    await db()
      .update(schema.users)
      .set({ name: body.name, updatedAt: new Date() })
      .where(eq(schema.users.id, user.id));

    return NextResponse.json({ ok: true, name: body.name });
  });
}
