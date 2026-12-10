import { z } from "zod";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { financeCommand, financeId } from "@/lib/finance/contracts";
import { financeJson, financeRoute } from "@/lib/finance/http";
import { financeReport } from "@/lib/finance/report";
import { financeCommandForAdmin, financeOrdersEnabled } from "@/lib/finance/store";
import { readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

const pageSchema = z.coerce.number().int().min(0).max(10_000);

export function GET(request: Request) {
  return financeRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const params = new URL(request.url).searchParams;
    const projectId = financeId.optional().parse(params.get("project") || undefined);
    const page = pageSchema.parse(params.get("page") || 0);
    const report = await financeReport(params.get("days") === "7" ? 7 : 30, projectId, page);
    return financeJson({ ...report, ordersEnabled: financeOrdersEnabled() });
  });
}

export function POST(request: Request) {
  return financeRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    return financeJson(await financeCommandForAdmin(user.id, await readJson(request, financeCommand.parse)), 201);
  });
}
