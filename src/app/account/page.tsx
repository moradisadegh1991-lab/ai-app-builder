import { and, desc, eq, ne, or } from "drizzle-orm";
import { Header } from "@/components/Header";
import { AccountDashboard } from "@/components/account/AccountDashboard";
import { cookies } from "next/headers";
import {
  configuredCryptoNetworks,
  listCryptoOrders,
  resolvedPaymentGateways,
  resolvedRuntimeCryptoState,
} from "@/lib/billing/crypto-payments";
import { availableGateways, availableGatewaysRuntime } from "@/lib/billing/payments";
import { BILLING_REGION_COOKIE, paymentMethodsFor, resolveBillingRegion } from "@/lib/billing/region";
import { BILLING_CURRENCY_COOKIE, resolveDisplayCurrency } from "@/lib/billing/currency";
import { listWalletLedger, walletBalanceToman } from "@/lib/billing/wallet";
import { loadUserUsageDashboard } from "@/lib/billing/usage-dashboard";
import { isOxaPayConfiguredAsync } from "@/billing/oxapay";
import { isZibalConfiguredAsync } from "@/billing/zibal";
import { env } from "@/lib/env";
import { getServerLanguage } from "@/lib/i18n-server";
import { usageSummary } from "@/lib/billing/subscription";
import { db, schema } from "@/lib/db";
import { getPlatformConfig, resolveUserRole } from "@/lib/platform/config";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requirePageUser();
  const role = resolveUserRole(user.email, user.id);
  const cfg = getPlatformConfig();
  const [cookieStore, lang, cryptoState, activeGateways, zibalAvailable, oxapayAvailable] = await Promise.all([
    cookies(),
    getServerLanguage(),
    resolvedRuntimeCryptoState().catch(() => null),
    availableGatewaysRuntime().catch(() => availableGateways()),
    isZibalConfiguredAsync(),
    isOxaPayConfiguredAsync(),
  ]);
  const region = resolveBillingRegion(cookieStore.get(BILLING_REGION_COOKIE)?.value, lang);
  const displayCurrency = resolveDisplayCurrency(cookieStore.get(BILLING_CURRENCY_COOKIE)?.value, lang);
  const runtimePayments = cryptoState?.payments ?? resolvedPaymentGateways(cfg);
  const cryptoNetworks = cryptoState?.networks ?? configuredCryptoNetworks(cfg);
  const usdToTomanRate = cryptoState?.settings.crypto.usdToToman ?? env.usdToToman();
  const methods = paymentMethodsFor(region, {
    zarinpal: activeGateways.includes("zarinpal"),
    crypto: cryptoNetworks.length > 0,
  });

  const [usage, projects, payments, myCryptoOrders, walletToman, walletEntries, usageDashboard, dbTickets] = await Promise.all([
    usageSummary(user.id),
    db()
      .select({
        id: schema.projects.id,
        name: schema.projects.name,
        kind: schema.projects.kind,
        status: schema.projects.status,
        updatedAt: schema.projects.updatedAt,
      })
      .from(schema.projects)
      .where(eq(schema.projects.userId, user.id))
      .orderBy(desc(schema.projects.updatedAt))
      .limit(20),
    db()
      .select({
        id: schema.payments.id,
        plan: schema.payments.plan,
        kind: schema.payments.kind,
        tokens: schema.payments.tokens,
        provider: schema.payments.provider,
        amount: schema.payments.amount,
        currency: schema.payments.currency,
        status: schema.payments.status,
        createdAt: schema.payments.createdAt,
      })
      .from(schema.payments)
      .where(and(eq(schema.payments.userId, user.id), ne(schema.payments.provider, "crypto")))
      .orderBy(desc(schema.payments.createdAt))
      .limit(20),
    listCryptoOrders({ userId: user.id, limit: 20 }),
    walletBalanceToman(user.id),
    listWalletLedger(user.id, 15),
    loadUserUsageDashboard(user.id, 30),
    db()
      .select()
      .from(schema.supportTickets)
      .where(or(eq(schema.supportTickets.userId, user.id), eq(schema.supportTickets.email, user.email.toLowerCase())))
      .orderBy(desc(schema.supportTickets.createdAt))
      .limit(50)
      .catch(() => []),
  ]);
  const legacyTickets = cfg.supportTickets.filter(
    (t) => t.userId === user.id || t.email.toLowerCase() === user.email.toLowerCase(),
  );
  const seenTicketIds = new Set<string>();
  const myTickets = [
    ...dbTickets.map((t) => ({
      id: t.id,
      userId: t.userId,
      email: t.email,
      stage: t.stage,
      language: (t.language === "en" || t.language === "ar" ? t.language : "fa") as "fa" | "ar" | "en",
      message: t.message,
      status: t.status,
      reply: t.reply ?? undefined,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    ...legacyTickets,
  ].filter((t) => {
    if (seenTicketIds.has(t.id)) return false;
    seenTicketIds.add(t.id);
    return true;
  });

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container py-8">
        <AccountDashboard
          user={{
            id: user.id,
            email: user.email,
            name: user.name,
            githubLogin: user.githubLogin,
            googleLinked: Boolean(user.googleId),
            avatarUrl: user.avatarUrl,
            createdAt: user.createdAt.toISOString(),
          }}
          role={role}
          usage={usage}
          projects={projects.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() }))}
          payments={payments.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() }))}
          cryptoOrders={myCryptoOrders}
          tickets={myTickets}
          paymentGateways={runtimePayments}
          extraTokenPricing={cfg.extraTokenPricing}
          plans={cfg.plans}
          billing={{
            region,
            currency: displayCurrency,
            zarinpalAvailable: methods.includes("zarinpal"),
            zibalAvailable,
            oxapayAvailable,
            cryptoNetworks,
          }}
          wallet={{ balanceToman: walletToman, entries: walletEntries }}
          usageDashboard={{ data: usageDashboard, usdToTomanRate }}
        />
      </main>
    </div>
  );
}
