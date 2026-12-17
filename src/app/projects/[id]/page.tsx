import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { Header } from "@/components/Header";
import { ProjectWorkspace } from "@/components/ProjectWorkspace";
import { resolvedRuntimeCryptoState } from "@/lib/billing/crypto-payments";
import { BILLING_CURRENCY_COOKIE, resolveDisplayCurrency } from "@/lib/billing/currency";
import { availableGateways, availableGatewaysRuntime } from "@/lib/billing/payments";
import { BILLING_REGION_COOKIE, resolveBillingRegion } from "@/lib/billing/region";
import { walletBalanceToman } from "@/lib/billing/wallet";
import { financeOrdersEnabled } from "@/lib/finance/store";
import { HttpError } from "@/lib/http";
import { getServerLanguage } from "@/lib/i18n-server";
import { getIntegration } from "@/lib/integrations/store";
import { getOwnedProject, projectView } from "@/lib/projects";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;

  const project = await getOwnedProject(user.id, id).catch((error) => {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  });

  const [view, githubIntegration, lang, cookieStore, gateways, cryptoState, walletBal] =
    await Promise.all([
      projectView(project),
      getIntegration(user.id, "github"),
      getServerLanguage(),
      cookies(),
      availableGatewaysRuntime().catch(() => availableGateways()),
      resolvedRuntimeCryptoState().catch(() => null),
      walletBalanceToman(user.id).catch(() => 0),
    ]);

  const billingRegion = resolveBillingRegion(cookieStore.get(BILLING_REGION_COOKIE)?.value, lang);

  const currency = resolveDisplayCurrency(cookieStore.get(BILLING_CURRENCY_COOKIE)?.value, lang);

  return (
    <>
      <Header user={user} />
      <div className="page-container !max-w-[100rem] py-6">
        {financeOrdersEnabled() && (
          <Link href={`/projects/${id}/finance`} className="btn-secondary btn-sm mb-3">
            پیش‌فاکتور و سفارش مالی
          </Link>
        )}
        <ProjectWorkspace
          initialProject={view}
          githubConnected={Boolean(githubIntegration)}
          hostingBilling={{
            currency,
            usdToTomanRate: cryptoState?.settings.crypto.usdToToman ?? 65_000,
            region: billingRegion,
            zarinpalAvailable: gateways.includes("zarinpal"),
            cryptoNetworks: cryptoState?.networks ?? [],
            paymentGateways: cryptoState?.payments,
            walletBalanceToman: walletBal,
          }}
        />
      </div>
    </>
  );
}
