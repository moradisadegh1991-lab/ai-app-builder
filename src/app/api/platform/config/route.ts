import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { grantPlan } from "@/lib/billing/subscription";
import { grantCreditTokens, MAX_CREDIT_GRANT_TOKENS } from "@/lib/billing/token-credits";
import { CRYPTO_NETWORKS, isPlausibleWalletAddress, reviewCryptoOrder, withCryptoOrders } from "@/lib/billing/crypto-payments";
import { db, schema } from "@/lib/db";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import {
  FEATURE_KEYS,
  PRIMARY_DEVELOPER_EMAIL,
  getPlatformConfig,
  hasFeatureAccess,
  isAdminOrDeveloper,
  isDeveloperAccount,
  resolveUserRole,
  savePlatformConfig,
  type FeatureKey,
  type UserRole,
} from "@/lib/platform/config";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const updateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("role_permissions"),
    role: z.enum(["customer", "admin", "developer"]),
    permissions: z.partialRecord(z.enum(FEATURE_KEYS), z.boolean()),
  }),
  z.object({
    action: z.literal("user_role"),
    email: z.string().trim().email(),
    role: z.enum(["customer", "admin", "developer"]),
  }),
  z.object({
    action: z.literal("plan_config"),
    planId: z.enum(["free", "plus", "pro", "max"]),
    windowTokens: z.number().int().min(10_000).max(100_000_000),
    weeklyTokens: z.number().int().min(10_000).max(500_000_000),
    maxProjects: z.number().int().min(1).max(10_000).nullable(),
    monthlyCloudApkBuilds: z.number().int().min(0).max(10_000).nullable().optional(),
    priceToman: z.number().int().min(0).max(1_000_000_000),
    priceUsd: z.number().min(0).max(100_000),
    allowedModels: z.array(z.string().trim().min(1).max(120)).min(1).max(40),
  }),
  z.object({
    action: z.literal("extra_token_pricing"),
    tomanPer100k: z.number().int().min(1_000).max(100_000_000),
    usdPer100k: z.number().min(0.1).max(1_000),
  }),
  z.object({
    action: z.literal("user_quota"),
    userId: z.string().uuid(),
    windowTokens: z.number().int().min(10_000).max(100_000_000).optional(),
    weeklyTokens: z.number().int().min(10_000).max(500_000_000).optional(),
    /** Deprecated: no longer writable. Use `grant_credit_tokens` for consumable credit. */
    bonusTokens: z.number().int().min(0).max(500_000_000).optional(),
  }),
  z.object({
    action: z.literal("grant_credit_tokens"),
    userId: z.string().uuid(),
    tokens: z.number().int().min(1_000).max(MAX_CREDIT_GRANT_TOKENS),
    /** Client-generated idempotency key so a retried request grants once. */
    requestId: z.string().uuid(),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("payment_gateways"),
    bankGateway: z.object({
      enabled: z.boolean(),
      name: z.string().trim().min(2).max(120),
      provider: z.enum(["zarinpal", "custom"]),
      merchantHint: z.string().trim().max(200),
    }),
    crypto: z.object({
      enabled: z.boolean(),
      usdtTrc20Address: z.string().trim().max(160),
      tonAddress: z.string().trim().max(160),
      btcAddress: z.string().trim().max(160),
      noteFa: z.string().trim().max(400),
      noteAr: z.string().trim().max(400),
      noteEn: z.string().trim().max(400),
    }),
  }),
  z.object({
    action: z.literal("review_crypto_order"),
    orderId: z.string().min(1).max(80),
    decision: z.enum(["approved", "rejected"]),
  }),
]);

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const role = resolveUserRole(user.email, user.id);
    const cfg = getPlatformConfig();

    if (isAdminOrDeveloper(user.email, user.id)) {
      return NextResponse.json(
        { role, isDeveloper: role === "developer", config: await withCryptoOrders(cfg) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // Customers only receive public plan definitions, extra token pricing, and payment instructions.
    return NextResponse.json(
      {
        role,
        isDeveloper: false,
        plans: cfg.plans,
        extraTokenPricing: cfg.extraTokenPricing,
        payments: cfg.payments,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    if (!isAdminOrDeveloper(user.email, user.id)) {
      throw new HttpError(403, "دسترسی مدیریتی یا توسعه‌دهنده الزامی است.");
    }
    const body = await readJson(request, (v) => updateSchema.parse(v));
    const isDev = isDeveloperAccount(user.email);
    const cfg = structuredClone(getPlatformConfig());

    switch (body.action) {
      case "role_permissions": {
        if (!isDev) throw new HttpError(403, "تغییر سطح دسترسی گروه‌های کاربری فقط برای حساب توسعه‌دهنده مجاز است.");
        for (const [k, val] of Object.entries(body.permissions)) {
          if (typeof val === "boolean") {
            cfg.rolePermissions[body.role][k as FeatureKey] = val;
          }
        }
        break;
      }
      case "user_role": {
        if (!isDev) throw new HttpError(403, "تغییر نقش کاربران فقط برای حساب توسعه‌دهنده مجاز است.");
        const email = body.email.toLowerCase();
        if (email === PRIMARY_DEVELOPER_EMAIL && body.role !== "developer") {
          throw new HttpError(400, "نقش حساب اصلی توسعه‌دهنده قابل کاهش نیست.");
        }
        if (body.role === "developer" && !isDeveloperAccount(email)) {
          throw new HttpError(400, "نقش توسعه‌دهنده فقط از طریق پیکربندی سرور (UNLIMITED_EMAILS) تعیین می‌شود.");
        }
        cfg.userRoles[email] = body.role as UserRole;
        break;
      }
      case "plan_config": {
        if (!isDev && !hasFeatureAccess(user.email, "managePlanPricing", user.id)) {
          throw new HttpError(403, "دسترسی ویرایش طرح‌ها و تعرفه‌ها برای نقش شما فعال نیست.");
        }
        if (body.weeklyTokens < body.windowTokens) {
          throw new HttpError(400, "سهمیه هفتگی نمی‌تواند کمتر از سهمیه ۵ ساعته باشد.");
        }
        const cur = cfg.plans[body.planId];
        cfg.plans[body.planId] = {
          ...cur,
          windowTokens: body.windowTokens,
          weeklyTokens: body.weeklyTokens,
          maxProjects: body.maxProjects,
          monthlyCloudApkBuilds:
            body.monthlyCloudApkBuilds !== undefined ? body.monthlyCloudApkBuilds : cur.monthlyCloudApkBuilds,
          priceToman: body.priceToman,
          priceUsd: body.priceUsd,
          allowedModels: body.allowedModels,
        };
        break;
      }
      case "extra_token_pricing": {
        if (!isDev && !hasFeatureAccess(user.email, "managePlanPricing", user.id)) {
          throw new HttpError(403, "دسترسی ویرایش نرخ توکن اضافی برای نقش شما فعال نیست.");
        }
        cfg.extraTokenPricing = {
          tomanPer100k: body.tomanPer100k,
          usdPer100k: body.usdPer100k,
        };
        break;
      }
      case "user_quota": {
        if (!isDev && !hasFeatureAccess(user.email, "manageUserQuotas", user.id)) {
          throw new HttpError(403, "دسترسی مدیریت سهمیه کاربران برای نقش شما فعال نیست.");
        }
        if (
          body.windowTokens !== undefined &&
          body.weeklyTokens !== undefined &&
          body.weeklyTokens < body.windowTokens
        ) {
          throw new HttpError(400, "سهمیه هفتگی کاربر نمی‌تواند کمتر از سهمیه ۵ ساعته باشد.");
        }
        cfg.userQuotas[body.userId] = {
          windowTokens: body.windowTokens,
          weeklyTokens: body.weeklyTokens,
          // Preserve any unconverted legacy value; it is migrated into the credit ledger on next use.
          bonusTokens: cfg.userQuotas[body.userId]?.bonusTokens ?? 0,
        };
        break;
      }
      case "grant_credit_tokens": {
        if (!isDev && !hasFeatureAccess(user.email, "manageUserQuotas", user.id)) {
          throw new HttpError(403, "دسترسی مدیریت سهمیه کاربران برای نقش شما فعال نیست.");
        }
        const [target] = await db()
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.id, body.userId))
          .limit(1);
        if (!target) throw new HttpError(404, "کاربر پیدا نشد.");
        await grantCreditTokens({
          userId: body.userId,
          tokens: body.tokens,
          kind: "grant",
          reference: `grant:${body.requestId}`,
          note: body.note ?? null,
          actorId: user.id,
        });
        break;
      }
      case "payment_gateways": {
        if (!isDev && !hasFeatureAccess(user.email, "managePaymentGateways", user.id)) {
          throw new HttpError(403, "دسترسی مدیریت درگاه‌های پرداخت برای نقش شما فعال نیست.");
        }
        for (const network of CRYPTO_NETWORKS) {
          const address = network === "USDT-TRC20" ? body.crypto.usdtTrc20Address : network === "TON" ? body.crypto.tonAddress : body.crypto.btcAddress;
          if (address && !isPlausibleWalletAddress(network, address)) {
            throw new HttpError(400, `آدرس کیف‌پول ${network} معتبر نیست.`);
          }
        }
        cfg.payments = {
          bankGateway: body.bankGateway,
          crypto: body.crypto,
        };
        break;
      }
      case "review_crypto_order": {
        if (!isDev && !hasFeatureAccess(user.email, "managePaymentGateways", user.id)) {
          throw new HttpError(403, "دسترسی تأیید تراکنش‌های رمزارزی برای نقش شما فعال نیست.");
        }
        if (!z.string().uuid().safeParse(body.orderId).success) throw new HttpError(404, "سفارش رمزارزی پیدا نشد.");
        // Approval credits the plan or token pack exactly once through complete_payment().
        await reviewCryptoOrder(body.orderId, body.decision, user.id);
        break;
      }
    }

    const saved = savePlatformConfig(cfg);
    return NextResponse.json({ ok: true, config: await withCryptoOrders(saved) });
  });
}
