import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminRevenueRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const { days } = await searchParams;
  const qs = days ? `&days=${encodeURIComponent(days)}` : "";
  redirect(`/admin/finance?tab=revenue${qs}`);
}
