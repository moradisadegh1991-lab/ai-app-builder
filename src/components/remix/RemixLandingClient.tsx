"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LivePreview } from "@/components/preview/LivePreview";
import type { RemixSourceView } from "@/growth/remix";

interface RemixLandingClientProps {
  source: RemixSourceView;
  isAuthenticated: boolean;
}

export function RemixLandingClient({ source, isAuthenticated }: RemixLandingClientProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRemix() {
    if (!isAuthenticated) {
      router.push(`/?next=${encodeURIComponent(`/remix/${source.slug}`)}`);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(source.slug)}/remix`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as { redirectUrl?: string; error?: string };
      if (!res.ok || !data.redirectUrl) {
        setError(data.error ?? "امکان ساخت کپی از این پروژه فراهم نشد. لطفاً دوباره تلاش کنید.");
        setLoading(false);
        return;
      }
      router.push(data.redirectUrl);
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی کنید.");
      setLoading(false);
    }
  }

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <section className="rounded-3xl border border-white/10 bg-slate-900/75 p-6 backdrop-blur-xl">
        <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2 text-start">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-semibold text-emerald-300">
                {source.category}
              </span>
              <span className="text-slate-400">ارائه‌شده توسط: {source.creatorLabel}</span>
            </div>
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{source.title}</h1>
            <p className="max-w-2xl text-sm leading-7 text-slate-300">{source.tagline}</p>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleRemix}
              disabled={loading}
              className="rounded-2xl bg-emerald-500 px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "در حال آماده‌سازی کپی..." : "ساخت کپی و ویرایش رایگان"}
            </button>
          </div>
        </div>

        {source.features.length > 0 ? (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
            {source.features.map((feature) => (
              <span
                key={feature}
                className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-300"
              >
                {feature}
              </span>
            ))}
          </div>
        ) : null}

        {error ? (
          <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </p>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-3xl border border-white/10 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/90 px-4 py-3 text-xs text-slate-300">
          <span>پیش‌نمایش زنده پروژه</span>
          <span className="font-mono text-slate-400">/remix/{source.slug}</span>
        </div>
        {source.previewUrl ? (
          <iframe
            src={source.previewUrl}
            title={source.title}
            className="h-[680px] w-full border-0 bg-white"
            sandbox="allow-scripts allow-forms allow-same-origin"
          />
        ) : (
          <div className="min-h-[680px]">
            <LivePreview files={source.filesJson} />
          </div>
        )}
      </section>
    </div>
  );
}
