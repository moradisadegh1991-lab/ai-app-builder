import { and, desc, eq, ne } from "drizzle-orm";
import { Header } from "@/components/Header";
import { AccountDashboard } from "@/components/account/AccountDashboard";
import { cookies } from "next/headers";
import { configuredCryptoNetworks, listCryptoOrders, resolvedPaymentGateways } from "@/lib/billing/crypto-payments";
import { availableGateways } from "@/lib/billing/payments";
import { BILLING_REGION_COOKIE, paymentMethodsFor, resolveBillingRegion } from "@/lib/billing/region";
import { BILLING_CURRENCY_COOKIE, resolveDisplayCurrency } from "@/lib/billing/currency";
import { listWalletLedger, walletBalanceToman } from "@/lib/billing/wallet";
import { loadUserUsageDashboard } from "@/lib/billing/usage-dashboard";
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
  const [cookieStore, lang] = await Promise.all([cookies(), getServerLanguage()]);
  const region = resolveBillingRegion(cookieStore.get(BILLING_REGION_COOKIE)?.value, lang);
  const displayCurrency = resolveDisplayCurrency(cookieStore.get(BILLING_CURRENCY_COOKIE)?.value, lang);
  const cryptoNetworks = configuredCryptoNetworks(cfg);
  const methods = paymentMethodsFor(region, {
    zarinpal: availableGateways().includes("zarinpal"),
    crypto: cryptoNetworks.length > 0,
  });

  const [usage, projects, payments, myCryptoOrders, walletToman, walletEntries, usageDashboard] = await Promise.all([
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
  ]);
  const myTickets = cfg.supportTickets.filter(
    (t) => t.userId === user.id || t.email.toLowerCase() === user.email.toLowerCase(),
  );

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
          paymentGateways={resolvedPaymentGateways(cfg)}
          extraTokenPricing={cfg.extraTokenPricing}
          plans={cfg.plans}
          billing={{ region, currency: displayCurrency, zarinpalAvailable: methods.includes("zarinpal"), cryptoNetworks }}
          wallet={{ balanceToman: walletToman, entries: walletEntries }}
          usageDashboard={{ data: usageDashboard, usdToTomanRate: env.usdToToman() }}
        />
      </main>
    </div>
  );
}
