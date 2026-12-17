import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  CRYPTO_NETWORKS,
  configuredCryptoNetworks,
  createCryptoOrder,
  resolvedRuntimeCryptoState,
} from "@/lib/billing/crypto-payments";
import { startCheckout } from "@/lib/billing/payments";
import { getProjectSettlementStatus } from "@/lib/billing/project-settlement";
import { BILLING_REGION_COOKIE, resolveBillingRegion } from "@/lib/billing/region";
import { getServerLanguage } from "@/lib/i18n-server";
import {
  HOSTING_CYCLES,
  activateHostingWithWallet,
  getProjectHostingSubscription,
  priceForHostingCycle,
} from "@/lib/hosting-plans";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { publishProjectToManagedSubdomain } from "@/lib/managed-hosting";
import { getPlatformConfig } from "@/lib/platform/config";
import { env } from "@/lib/env";
import { currentGeneration, getOwnedProject, projectView } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const hostingCheckoutSchema = z.object({
  cycle: z.enum(HOSTING_CYCLES),
  method: z.enum(["wallet", "zarinpal", "crypto"]),
  network: z.enum(CRYPTO_NETWORKS).optional(),
  txHash: z
    .string()
    .trim()
    .min(8)
    .max(180)
    .regex(/^[A-Za-z0-9:_-]+$/)
    .optional(),
  subdomain: z.string().trim().max(60).optional(),
});

/**
 * Paid managed subdomain hosting checkout (monthly / quarterly / semiannual / annual)
 * via wallet balance (instant), Zarinpal (Iran bank gateway), or crypto TX submission.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const body = await readJson(request, (raw) => hostingCheckoutSchema.parse(raw));

    const generation = await currentGeneration(project);
    const settlement = await getProjectSettlementStatus(
      user.id,
      user.email,
      project.id,
      Boolean(generation?.files?.length),
    );
    if (!settlement.settled) {
      throw new HttpError(
        402,
        settlement.reason ?? "پیش از فعال‌سازی استقرار روی زیردامنه، تسویه حساب پروژه را تکمیل کنید.",
      );
    }

    const priceToman = await priceForHostingCycle(body.cycle);

    if (body.method === "wallet") {
      const activated = await activateHostingWithWallet(user.id, project.id, body.cycle);
      if (body.subdomain && generation?.files?.length) {
        await publishProjectToManagedSubdomain(project, generation, body.subdomain).catch(() => undefined);
      }
      const fresh = await getOwnedProject(user.id, project.id);
      return NextResponse.json({
        ok: true,
        activated,
        hostingSubscription: await getProjectHostingSubscription(project.id, user.email, user.id),
        project: await projectView(fresh),
      });
    }

    if (body.method === "zarinpal") {
      const [cookieStore, lang] = await Promise.all([cookies(), getServerLanguage()]);
      const region = resolveBillingRegion(cookieStore.get(BILLING_REGION_COOKIE)?.value, lang);
      if (region !== "IR") {
        throw new HttpError(400, "درگاه بانکی شتاب فقط برای کاربران داخل ایران در دسترس است.");
      }
      const redirectUrl = await startCheckout(
        user,
        {
          kind: "hosting",
          projectId: project.id,
          hostingCycle: body.cycle,
          amountToman: priceToman,
          description: `استقرار زیردامنه پروژه ${project.name} (${body.cycle})`,
        },
        "zarinpal",
      );
      return NextResponse.json({ ok: true, redirectUrl });
    }

    // Crypto payment submission (pending admin verification)
    if (!body.network || !body.txHash) {
      throw new HttpError(400, "شبکهٔ ارز دیجیتال و شناسهٔ تراکنش (TX Hash) را وارد کنید.");
    }
    const cfg = getPlatformConfig();
    const runtime = await resolvedRuntimeCryptoState().catch(() => null);
    const activeNetworks = runtime ? runtime.networks : configuredCryptoNetworks(cfg);
    if (!activeNetworks.includes(body.network)) {
      throw new HttpError(400, `پرداخت با شبکه ${body.network} در حال حاضر فعال نیست.`);
    }
    const rate = runtime?.settings.crypto.usdToToman ?? (env.usdToToman() || 65_000);
    const amountUsdCents = Math.max(100, Math.round((priceToman / rate) * 100));
    const orderId = await createCryptoOrder({
      userId: user.id,
      kind: "hosting",
      projectId: project.id,
      hostingCycle: body.cycle,
      network: body.network,
      txHash: body.txHash,
      amountUsdCents,
      amountToman: priceToman,
    });
    return NextResponse.json({ ok: true, order: { id: orderId, status: "pending" } }, { status: 201 });
  });
}
