import { z } from "zod";
import { financeId } from "@/lib/finance/contracts";
import { financeJson, financeRoute } from "@/lib/finance/http";
import { acceptFinanceQuote, findFinanceRun, listClientQuotes, requireFinanceOrders } from "@/lib/finance/store";
import { HttpError, readJson } from "@/lib/http";
import { getOwnedProject } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";
import { enqueueFreshCodeRun } from "@/lib/workflows/queue";

const actionSchema = z.object({ action: z.enum(["accept", "start"]), quoteId: financeId });

export function GET(_request: Request, ctx: ProjectRouteContext) {
  return financeRoute(async () => {
    requireFinanceOrders();
    const user = await requireApiUser();
    const project = await getOwnedProject(user.id, financeId.parse((await ctx.params).id));
    return financeJson({ quotes: await listClientQuotes(user.id, project.id) });
  });
}

export function POST(request: Request, ctx: ProjectRouteContext) {
  return financeRoute(async () => {
    requireFinanceOrders();
    const user = await requireApiUser();
    const project = await getOwnedProject(user.id, financeId.parse((await ctx.params).id));
    const { action, quoteId } = await readJson(request, actionSchema.parse);
    if (action === "accept") return financeJson(await acceptFinanceQuote(user.id, project.id, quoteId));
    const existing = await findFinanceRun(user.id, project.id, quoteId);
    if (existing) return financeJson({ runId: existing.id });
    try {
      return financeJson({ runId: await enqueueFreshCodeRun(user, project, { financeQuoteId: quoteId }) }, 202);
    } catch (error) {
      // A retry or a competing tab can see the first committed run after an insert conflict.
      if (error instanceof HttpError && error.status === 409) {
        const winner = await findFinanceRun(user.id, project.id, quoteId);
        if (winner) return financeJson({ runId: winner.id });
      }
      throw error;
    }
  });
}
