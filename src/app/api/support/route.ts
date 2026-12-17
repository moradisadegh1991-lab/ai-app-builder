import { randomUUID } from "node:crypto";
import { desc, eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import { arvanDefaultModel } from "@/lib/ai/arvan-reference";
import { callProvider } from "@/lib/ai/providers";
import { getProjectSettlementStatus } from "@/lib/billing/project-settlement";
import { usageSummary } from "@/lib/billing/subscription";
import { walletBalanceToman } from "@/lib/billing/wallet";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { getProjectHostingSubscription } from "@/lib/hosting-plans";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { getPlatformConfig, isAdminOrDeveloper, savePlatformConfig } from "@/lib/platform/config";
import type { SupportTicket } from "@/lib/platform/shared";
import { getOwnedProject } from "@/lib/projects";
import { getCurrentUser, requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_MESSAGES = 12;
const chatBuckets = new Map<string, number[]>();

const createTicketSchema = z.object({
  mode: z.literal("ticket").optional(),
  email: z.string().trim().email().optional(),
  stage: z.string().trim().min(1).max(80).default("general"),
  language: z.enum(["fa", "ar", "en"]).default("fa"),
  message: z.string().trim().min(5, "لطفاً پیام خود را کمی کامل‌تر بنویسید.").max(2000),
});

const chatSupportSchema = z.object({
  mode: z.literal("chat"),
  message: z.string().trim().min(2).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1200),
      }),
    )
    .max(12)
    .optional(),
  pagePath: z.string().trim().max(240).optional(),
  projectId: z.string().trim().max(80).optional(),
  language: z.enum(["fa", "ar", "en"]).default("fa"),
});

const postBodySchema = z.union([chatSupportSchema, createTicketSchema]);

const replyTicketSchema = z.object({
  ticketId: z.string().min(1).max(80),
  reply: z.string().trim().min(1).max(2000),
  status: z.enum(["answered", "closed"]).default("answered"),
});

interface SuggestedAction {
  label: string;
  href: string;
}

function checkChatRateLimit(key: string) {
  const now = Date.now();
  const prev = (chatBuckets.get(key) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_MESSAGES) {
    throw new HttpError(429, "تعداد پیام‌های پشتیبان هوشمند به سقف موقت رسید. لطفاً چند دقیقه دیگر دوباره تلاش کنید.");
  }
  prev.push(now);
  chatBuckets.set(key, prev);
}

function toTicketView(row: typeof schema.supportTickets.$inferSelect): SupportTicket {
  const lang = row.language === "en" || row.language === "ar" ? row.language : "fa";
  return {
    id: row.id,
    userId: row.userId,
    email: row.email,
    stage: row.stage,
    language: lang,
    message: row.message,
    status: row.status,
    reply: row.reply ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isSupportStaff(user: { id: string; email: string }): boolean {
  return (
    isAdminOrDeveloper(user.email, user.id) ||
    isPricingAdmin(user.id, process.env.PRICING_ADMIN_USER_IDS, user.email)
  );
}

function clientIpKey(request: Request, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return `ip:${fwd || "anon"}`;
}

interface SafeSupportContext {
  signedIn: boolean;
  pagePath: string;
  planId?: string;
  walletToman?: number;
  project?: {
    id: string;
    name: string;
    kind: string;
    status: string;
    settled: boolean;
    hostingActive: boolean;
    subdomain?: string | null;
    needsBackend: boolean;
  };
}

function buildDeterministicSupportReply(
  question: string,
  lang: "fa" | "ar" | "en",
  ctx: SafeSupportContext,
): { reply: string; suggestedActions: SuggestedAction[] } {
  const q = question.toLowerCase();
  const projectHref = ctx.project ? `/projects/${ctx.project.id}` : "/dashboard";
  const pick = (fa: string, ar: string, en: string) => (lang === "en" ? en : lang === "ar" ? ar : fa);

  if (/(zip|زیپ|خروجی کد|دانلود کد|استقرار|زیردامنه|سایت|publish|hosting|subdomain|نشر|استضافة)/i.test(q)) {
    const projectNote = ctx.project
      ? ctx.project.settled
        ? pick(
            ` وضعیت پروژهٔ «${ctx.project.name}» تسویه‌شده است و می‌توانید بلافاصله بسته ZIP را دریافت یا میزبانی زیردامنه را فعال کنید.`,
            ` حالة مشروع "${ctx.project.name}" مسوّاة ويمكنك تنزيل ZIP أو تفعيل الاستضافة فوراً.`,
            ` Your project "${ctx.project.name}" is settled and ready for ZIP download or subdomain hosting.`,
          )
        : pick(
            ` برای پروژهٔ «${ctx.project.name}»، ابتدا تسویه حساب پروژه را تکمیل کنید تا دانلود ZIP و فعال‌سازی میزبانی باز شود.`,
            ` لمشروع "${ctx.project.name}"، أكمل التسوية المالية أولاً لفتح تنزيل ZIP والاستضافة.`,
            ` For "${ctx.project.name}", settle any pending project invoice first to unlock ZIP export and hosting.`,
          )
      : "";
    return {
      reply:
        pick(
          "پس از تسویه حساب پروژه، می‌توانید از تب «استقرار و تحویل» در فضای کاری پروژه، کل سورس‌کد آماده اجرا را در قالب فایل ZIP دریافت کنید یا با انتخاب یکی از پلن‌های ۱، ۳، ۶ یا ۱۲ ماهه روی زیردامنهٔ اختصاصی پلتفرم منتشر نمایید.",
          "بعد تسوية المشروع، يمكنك من تبويب «النشر والتسليم» تنزيل الكود الكامل بصيغة ZIP أو تفعيل استضافة النطاق الفرعي (شهر/٣ أشهر/٦ أشهر/سنة).",
          "Once settled, open your project's Deploy & Delivery tab to download the full runnable ZIP archive or activate managed subdomain hosting (monthly, quarterly, semiannual, or annual).",
        ) + projectNote,
      suggestedActions: [
        { label: pick("فضای کاری پروژه", "مساحة المشروع", "Open Project Workspace"), href: projectHref },
        { label: pick("راهنمای تحویل و استقرار", "دليل التسليم والاستضافة", "Delivery & Hosting Guide"), href: "/guides?g=delivery-hosting" },
      ],
    };
  }

  if (/(apk|android|اندروید|گیت|github|بک|api_url|اپلیکیشن)/i.test(q)) {
    return {
      reply: pick(
        "اتصال GitHub در پلتفرم منحصراً برای ساخت خروجی APK اپلیکیشن‌های اندروید استفاده می‌شود. برای اپ‌های آنلاین (نیازمند بک‌اند)، پلتفرم به‌صورت خودکار زیردامنهٔ سرور پروژه را آماده و نشانی آن را به‌عنوان متغیر API_URL به بیلد APK متصل می‌کند.",
        "يُستخدم ربط GitHub حصرياً لبناء ملفات APK لتطبيقات أندرويد. للتطبيقات المتصلة بالإنترنت، تقوم المنصة تلقائياً بربط عنوان API الخاص بالنطاق الفرعي أثناء البناء.",
        "GitHub integration is used exclusively for Android APK builds. For online Android apps, the platform automatically prepares your backend subdomain and wires API_URL into the APK build pipeline.",
      ),
      suggestedActions: [
        { label: pick("اتصال GitHub در تنظیمات", "ربط GitHub في الإعدادات", "Connect GitHub"), href: "/settings" },
        { label: pick("راهنمای ساخت APK اندروید", "دليل بناء APK", "Android APK Guide"), href: "/guides?g=android-apk" },
      ],
    };
  }

  if (/(ارز|تتر|usdt|تومان|کیف پول|پرداخت|درگاه|زرین|رمزارز|شارژ|زبان|تم|theme|language|currency)/i.test(q)) {
    return {
      reply: pick(
        "انتخاب زبان، تم روشن/تاریک و واحد نمایش ارز (تومان یا تتر) به‌صورت یکپارچه در بخش «تنظیمات ← زبان، ظاهر و ارز نمایش» و همچنین کارت کیف پول پنل کاربری در دسترس است. پرداخت از طریق درگاه بانکی و شبکه‌های رمزارزی پشتیبانی می‌شود.",
        "يمكنك اختيار اللغة والمظهر وعملة العرض (تومان أو USDT) من «الإعدادات ← التفضيلات» وكذلك من لوحة حسابي، مع دعم الدفع البنكي والعملات الرقمية.",
        "Language, theme, and display currency (Toman / USDT) are configured exclusively in Settings Preferences (and Currency toggle in My Account). Both bank gateway and crypto checkout are supported.",
      ),
      suggestedActions: [
        { label: pick("تنظیمات زبان، تم و ارز", "تفضيلات اللغة والمظهر والعملة", "Settings & Preferences"), href: "/settings#preferences" },
        { label: pick("طرح‌ها و شارژ کیف پول", "الباقات وشحن المحفظة", "Plans & Wallet Top-Up"), href: "/pricing" },
      ],
    };
  }

  if (/(دامنه|dns|domain|cname|txt)/i.test(q)) {
    return {
      reply: pick(
        "برای اتصال دامنهٔ اختصاصی (.ir یا .com)، ابتدا پروژه را روی زیردامنهٔ پلتفرم منتشر کنید، سپس در کارت «اتصال دامنهٔ اختصاصی» نام دامنه را ثبت کرده و رکوردهای TXT و CNAME نمایش‌داده‌شده را در پنل DNS خود اضافه نمایید.",
        "لربط نطاقك المخصّص، انشر المشروع أولاً على النطاق الفرعي للمنصة، ثم أضف النطاق وأدخل سجلات TXT وCNAME في مزوّد DNS الخاص بك.",
        "To attach a custom domain, first publish to a managed subdomain, add your domain in the Custom Domain card, and configure the displayed TXT and CNAME records at your DNS provider.",
      ),
      suggestedActions: [
        { label: pick("مدیریت پروژه", "إدارة المشروع", "Manage Project"), href: projectHref },
        { label: pick("راهنمای تحویل و دامنه", "دليل التسليم والنطاق", "Hosting & Domain Guide"), href: "/guides?g=delivery-hosting" },
      ],
    };
  }

  const walletHint =
    typeof ctx.walletToman === "number"
      ? pick(
          ` (طرح فعلی شما: ${ctx.planId ?? "free"} · موجودی کیف پول: ${ctx.walletToman.toLocaleString("fa-IR")} تومان)`,
          ` (باقتك الحالية: ${ctx.planId ?? "free"})`,
          ` (Current plan: ${ctx.planId ?? "free"})`,
        )
      : "";

  return {
    reply:
      pick(
        "دستیار هوشمند پلتفرم آمادهٔ راهنمایی شما در زمینهٔ ساخت پروژه، دریافت بسته ZIP، استقرار روی زیردامنه، ساخت خروجی APK اندروید و تنظیمات کیف پول یا ارز نمایش است. در صورت نیاز به بررسی اختصاصی توسط تیم پشتیبانی، روی دکمهٔ «ثبت تیکت پشتیبانی» کلیک کنید.",
        "المساعد الذكي جاهز لمساعدتك في بناء المشروع، تصدير ZIP، الاستضافة، بناء APK، وإعدادات الدفع. يمكنك تصعيد سؤالك كتذكرة دعم في أي وقت.",
        "Smart Support can guide you through project creation, ZIP export, managed subdomain hosting, Android APK builds, and billing/currency settings. Click Escalate to Ticket anytime for human support.",
      ) + walletHint,
    suggestedActions: [
      { label: pick("آموزش‌های جامع پلتفرم", "الأدلة الإرشادية", "Platform Guides"), href: "/guides" },
      { label: pick("پنل کاربری و تیکت‌ها", "حسابي والتذاكر", "My Account & Tickets"), href: "/account" },
    ],
  };
}

async function generateAiSupportAnswer(
  question: string,
  history: { role: "user" | "assistant"; content: string }[],
  lang: "fa" | "ar" | "en",
  ctx: SafeSupportContext,
): Promise<{ reply: string; suggestedActions: SuggestedAction[] } | null> {
  const gatewayBase = env.aiGatewayBaseUrl();
  const gatewayKey = env.aiGatewayKey();
  if (!gatewayBase || !gatewayKey || !gatewayBase.startsWith("https://")) return null;

  const model = process.env.SUPPORT_AI_MODEL?.trim() || arvanDefaultModel;
  const system = [
    "You are the official Idea2App Smart Support assistant.",
    `Respond strictly in formal ${lang === "fa" ? "Persian (فارسی رسمی و محترمانه)" : lang === "ar" ? "Arabic (العربية الفصحى)" : "English"}.`,
    "NEVER mention any external infrastructure or AI vendor names (never say Arvan, ArvanCloud, Liara, Vercel, Neon).",
    "Accurate platform rules:",
    "1) Theme switcher and language switcher exist ONLY in /settings#preferences.",
    "2) Display currency can be toggled between Toman (IRT) and Tether (USDT) in /settings#preferences and /account.",
    "3) After project settlement, users can download the full project source as a ZIP file OR pay for managed platform subdomain hosting (monthly, quarterly, semiannual, annual).",
    "4) GitHub connection is used EXCLUSIVELY for building Android APK packages; online Android apps automatically get wired to their platform subdomain API_URL.",
    "Output strict JSON with schema: { \"reply\": string, \"suggestedActions\": [ { \"label\": string, \"href\": string } ] }.",
    "Only use relative internal href paths starting with / (e.g. /guides?g=delivery-hosting, /settings#preferences, /pricing, /account).",
  ].join("\n");

  const contextSummary = JSON.stringify({
    pagePath: ctx.pagePath,
    signedIn: ctx.signedIn,
    planId: ctx.planId,
    project: ctx.project ?? null,
    recentHistory: history.slice(-6),
    userQuestion: question,
  });

  try {
    const res = await callProvider("gemini", {
      apiKey: gatewayKey,
      gatewayBaseUrl: gatewayBase,
      gatewayKind: "arvan",
      model,
      system,
      prompt: `Context & question:\n${contextSummary}`,
      maxOutputTokens: 700,
      signal: AbortSignal.timeout(8000),
    });
    const parsed = JSON.parse(res.text) as { reply?: unknown; suggestedActions?: unknown };
    if (typeof parsed.reply !== "string" || !parsed.reply.trim()) return null;
    const actions: SuggestedAction[] = Array.isArray(parsed.suggestedActions)
      ? parsed.suggestedActions
          .filter(
            (a): a is SuggestedAction =>
              Boolean(a) &&
              typeof (a as SuggestedAction).label === "string" &&
              typeof (a as SuggestedAction).href === "string" &&
              (a as SuggestedAction).href.startsWith("/"),
          )
          .slice(0, 3)
      : [];
    return { reply: parsed.reply.trim(), suggestedActions: actions };
  } catch {
    return null;
  }
}

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const staff = isSupportStaff(user);

    const dbRows = await db()
      .select()
      .from(schema.supportTickets)
      .where(
        staff
          ? undefined
          : or(eq(schema.supportTickets.userId, user.id), eq(schema.supportTickets.email, user.email.toLowerCase())),
      )
      .orderBy(desc(schema.supportTickets.createdAt))
      .limit(300)
      .catch(() => []);

    const cfg = getPlatformConfig();
    const legacy = staff
      ? cfg.supportTickets
      : cfg.supportTickets.filter(
          (t) => t.userId === user.id || t.email.toLowerCase() === user.email.toLowerCase(),
        );

    const seen = new Set<string>();
    const tickets: SupportTicket[] = [...dbRows.map(toTicketView), ...legacy].filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });

    return NextResponse.json({ tickets, isStaff: staff }, { headers: { "Cache-Control": "no-store" } });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await getCurrentUser().catch(() => null);
    const body = await readJson(request, (v) => postBodySchema.parse(v));

    if (body.mode === "chat") {
      checkChatRateLimit(clientIpKey(request, user?.id));

      const ctx: SafeSupportContext = {
        signedIn: Boolean(user),
        pagePath: body.pagePath || "/",
      };

      if (user) {
        const [usage, walletToman] = await Promise.all([
          usageSummary(user.id).catch(() => null),
          walletBalanceToman(user.id).catch(() => 0),
        ]);
        ctx.planId = usage?.plan.id;
        ctx.walletToman = walletToman;

        if (body.projectId && UUID_RE.test(body.projectId)) {
          const project = await getOwnedProject(user.id, body.projectId).catch(() => null);
          if (project) {
            const [settlement, hosting] = await Promise.all([
              getProjectSettlementStatus(user.id, user.email, project.id, Boolean(project.currentGenerationId)).catch(
                () => null,
              ),
              getProjectHostingSubscription(project.id, user.email, user.id).catch(() => null),
            ]);
            ctx.project = {
              id: project.id,
              name: project.name,
              kind: project.kind,
              status: project.status,
              settled: settlement?.settled ?? false,
              hostingActive: hosting?.active ?? false,
              subdomain: hosting?.cycle ?? null,
              needsBackend: Boolean(project.spec?.needsBackend),
            };
          }
        }
      }

      const aiResult = await generateAiSupportAnswer(body.message, body.history ?? [], body.language, ctx);
      const result = aiResult ?? buildDeterministicSupportReply(body.message, body.language, ctx);

      return NextResponse.json({
        ok: true,
        reply: result.reply,
        suggestedActions: result.suggestedActions,
        canEscalate: true,
      });
    }

    const email = (user?.email ?? body.email)?.trim().toLowerCase();
    if (!email) throw new HttpError(400, "وارد کردن ایمیل برای پاسخگویی پشتیبان الزامی است.");

    const id = randomUUID();
    const now = new Date();
    const [inserted] = await db()
      .insert(schema.supportTickets)
      .values({
        id,
        userId: user?.id ?? null,
        email,
        stage: body.stage,
        language: body.language,
        message: body.message,
        status: "open",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const ticket = inserted ? toTicketView(inserted) : {
      id,
      userId: user?.id ?? null,
      email,
      stage: body.stage,
      language: body.language,
      message: body.message,
      status: "open" as const,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    return NextResponse.json({ ok: true, ticket }, { status: 201 });
  });
}

export async function PATCH(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    if (!isSupportStaff(user)) {
      throw new HttpError(403, "پاسخ به تیکت‌ها فقط برای مدیران و پشتیبان‌ها مجاز است.");
    }
    const body = await readJson(request, (v) => replyTicketSchema.parse(v));

    if (UUID_RE.test(body.ticketId)) {
      const [updated] = await db()
        .update(schema.supportTickets)
        .set({
          reply: body.reply,
          status: body.status,
          repliedBy: user.id,
          updatedAt: new Date(),
        })
        .where(eq(schema.supportTickets.id, body.ticketId))
        .returning();

      if (updated) {
        return NextResponse.json({ ok: true, ticket: toTicketView(updated) });
      }
    }

    // Legacy JSON fallback for pre-migration tickets
    const cfg = structuredClone(getPlatformConfig());
    const legacy = cfg.supportTickets.find((t) => t.id === body.ticketId);
    if (!legacy) throw new HttpError(404, "تیکت پیدا نشد.");

    legacy.reply = body.reply;
    legacy.status = body.status;
    legacy.updatedAt = new Date().toISOString();
    savePlatformConfig(cfg);

    return NextResponse.json({ ok: true, ticket: legacy });
  });
}
