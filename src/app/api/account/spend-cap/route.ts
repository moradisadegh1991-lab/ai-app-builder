import { NextResponse } from "next/server";
import { z } from "zod";
import { updateUserMonthlySpendCap, userMonthlySpendStatus } from "@/lib/billing/spend-cap";
import { handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

const bodySchema = z.object({
  monthlySpendCapToman: z.number().int().min(10_000).max(500_000_000).nullable(),
});

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const status = await userMonthlySpendStatus(user.id);
    return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store" } });
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { monthlySpendCapToman } = await readJson(request, (raw) => bodySchema.parse(raw));
    const status = await updateUserMonthlySpendCap(user.id, monthlySpendCapToman);
    return NextResponse.json({ ok: true, status });
  });
}
