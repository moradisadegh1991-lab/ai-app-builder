import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { getPlatformConfig, isAdminOrDeveloper, savePlatformConfig } from "@/lib/platform/config";
import { getCurrentUser, requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const createTicketSchema = z.object({
  email: z.string().trim().email().optional(),
  stage: z.string().trim().min(1).max(80).default("general"),
  language: z.enum(["fa", "ar", "en"]).default("fa"),
  message: z.string().trim().min(5, "لطفاً پیام خود را کمی کامل‌تر بنویسید.").max(2000),
});

const replyTicketSchema = z.object({
  ticketId: z.string().min(1).max(80),
  reply: z.string().trim().min(1).max(2000),
  status: z.enum(["answered", "closed"]).default("answered"),
});

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const cfg = getPlatformConfig();
    if (isAdminOrDeveloper(user.email, user.id)) {
      return NextResponse.json({ tickets: cfg.supportTickets, isStaff: true }, { headers: { "Cache-Control": "no-store" } });
    }
    const mine = cfg.supportTickets.filter((t) => t.userId === user.id || t.email.toLowerCase() === user.email.toLowerCase());
    return NextResponse.json({ tickets: mine, isStaff: false }, { headers: { "Cache-Control": "no-store" } });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await getCurrentUser().catch(() => null);
    const body = await readJson(request, (v) => createTicketSchema.parse(v));
    const email = user?.email ?? body.email;
    if (!email) throw new HttpError(400, "وارد کردن ایمیل برای پاسخگویی پشتیبان الزامی است.");

    const now = new Date().toISOString();
    const ticket = {
      id: randomUUID(),
      userId: user?.id ?? null,
      email,
      stage: body.stage,
      language: body.language,
      message: body.message,
      status: "open" as const,
      createdAt: now,
      updatedAt: now,
    };

    const cfg = structuredClone(getPlatformConfig());
    cfg.supportTickets = [ticket, ...cfg.supportTickets].slice(0, 300);
    savePlatformConfig(cfg);

    return NextResponse.json({ ok: true, ticket }, { status: 201 });
  });
}

export async function PATCH(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    if (!isAdminOrDeveloper(user.email, user.id)) {
      throw new HttpError(403, "پاسخ به تیکت‌ها فقط برای مدیران و پشتیبان‌ها مجاز است.");
    }
    const body = await readJson(request, (v) => replyTicketSchema.parse(v));
    const cfg = structuredClone(getPlatformConfig());
    const ticket = cfg.supportTickets.find((t) => t.id === body.ticketId);
    if (!ticket) throw new HttpError(404, "تیکت پیدا نشد.");

    ticket.reply = body.reply;
    ticket.status = body.status;
    ticket.updatedAt = new Date().toISOString();
    savePlatformConfig(cfg);

    return NextResponse.json({ ok: true, ticket });
  });
}
