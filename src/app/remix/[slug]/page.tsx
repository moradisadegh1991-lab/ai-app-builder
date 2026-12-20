import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { RemixLandingClient } from "@/components/remix/RemixLandingClient";
import { resolveRemixSourceBySlug } from "@/growth/remix";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function RemixProjectPage(ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const [source, user] = await Promise.all([resolveRemixSourceBySlug(slug), getCurrentUser()]);

  if (!source) {
    notFound();
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      {user ? (
        <Header user={user} />
      ) : (
        <header dir="rtl" className="border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
            <Link href="/" className="text-base font-extrabold text-white">
              Idea2App
            </Link>
            <Link
              href={`/?next=${encodeURIComponent(`/remix/${source.slug}`)}`}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              ورود و شروع رایگان
            </Link>
          </div>
        </header>
      )}
      <main id="main-content">
        <RemixLandingClient source={source} isAuthenticated={Boolean(user)} />
      </main>
    </div>
  );
}
