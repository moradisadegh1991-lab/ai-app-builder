import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { ProjectFinanceQuotes } from "@/components/workspace/ProjectFinanceQuotes";
import { financeId } from "@/lib/finance/contracts";
import { financeOrdersEnabled, listClientQuotes } from "@/lib/finance/store";
import { HttpError } from "@/lib/http";
import { getOwnedProject } from "@/lib/projects";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ProjectFinancePage({ params }: { params: Promise<{ id: string }> }) {
  if (!financeOrdersEnabled()) notFound();
  const user = await requirePageUser();
  const input = financeId.safeParse((await params).id);
  if (!input.success) notFound();
  const project = await getOwnedProject(user.id, input.data).catch(error => {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  });
  const quotes = await listClientQuotes(user.id, project.id);
  return (
    <>
      <Header user={user} />
      <main id="main-content" dir="rtl" className="page-container space-y-5 py-8">
        <Link className="btn-secondary btn-sm" href={`/projects/${project.id}`}>بازگشت به پروژه</Link>
        <h1 className="text-2xl font-black">پیش‌فاکتورهای {project.name}</h1>
        <ProjectFinanceQuotes projectId={project.id} initialQuotes={quotes} />
      </main>
    </>
  );
}
