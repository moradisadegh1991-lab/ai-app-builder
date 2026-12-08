import { desc, eq } from "drizzle-orm";
import { Header } from "@/components/Header";
import { AccountDashboard } from "@/components/account/AccountDashboard";
import { usageSummary } from "@/lib/billing/subscription";
import { db, schema } from "@/lib/db";
import { getPlatformConfig, resolveUserRole } from "@/lib/platform/config";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requirePageUser();
  const role = resolveUserRole(user.email, user.id);
  const cfg = getPlatformConfig();

  const [usage, projects, payments] = await Promise.all([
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
        provider: schema.payments.provider,
        amount: schema.payments.amount,
        currency: schema.payments.currency,
        status: schema.payments.status,
        createdAt: schema.payments.createdAt,
      })
      .from(schema.payments)
      .where(eq(schema.payments.userId, user.id))
      .orderBy(desc(schema.payments.createdAt))
      .limit(20),
  ]);

  const myCryptoOrders = cfg.cryptoOrders.filter((o) => o.userId === user.id);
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
          paymentGateways={cfg.payments}
          extraTokenPricing={cfg.extraTokenPricing}
          plans={cfg.plans}
        />
      </main>
    </div>
  );
}
