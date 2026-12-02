"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AGENT_LABELS, AGENT_ROLES, type AgentRole } from "@/lib/agents/contracts";
import { estimateStageAndProject, type AgentPairChoice } from "@/lib/platform/shared";
import { Icon } from "@/components/ui/Icon";

interface UserModelsResponse {
  tier: "free" | "plus" | "pro";
  canCustomize: boolean;
  allowedModels: string[];
  pairs: Record<AgentRole, AgentPairChoice>;
}

function formatRangeSec(minSec: number, maxSec: number) {
  if (maxSec >= 120) {
    return `${Math.round(minSec / 60).toLocaleString("fa-IR")} تا ${Math.ceil(maxSec / 60).toLocaleString("fa-IR")} دقیقه`;
  }
  return `${minSec.toLocaleString("fa-IR")} تا ${maxSec.toLocaleString("fa-IR")} ثانیه`;
}

export function AgentModelPreferences({ needsBackend = true }: { needsBackend?: boolean }) {
  const [data, setData] = useState<UserModelsResponse | null>(null);
  const [pairs, setPairs] = useState<Record<AgentRole, AgentPairChoice> | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/developer/user-models", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: UserModelsResponse | null) => {
        if (json?.pairs) {
          setData(json);
          setPairs(json.pairs);
        }
      })
      .catch(() => undefined);
  }, []);

  const estimate = useMemo(() => {
    if (!pairs) return null;
    return estimateStageAndProject(pairs, needsBackend);
  }, [pairs, needsBackend]);

  if (!data || !pairs || !estimate) return null;

  async function save() {
    if (!pairs) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/developer/user-models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pairs }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "ذخیره انتخاب مدل‌ها ناموفق بود.");
      setNotice({ ok: true, text: "مدل اصلی و پشتیبان هر ایجنت ذخیره شد و در اجرای بعدی اعمال می‌شود." });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="zap" size={16} />
          </span>
          <div>
            <div className="text-xs font-extrabold text-fg sm:text-sm">
              مدل اصلی و پشتیبان هر ایجنت + برآورد زمان و هزینه کل پروژه
            </div>
            <div className="text-[11px] text-muted">
              زمان تقریبی کل: <strong>{formatRangeSec(estimate.totalMinSec, estimate.totalMaxSec)}</strong> · هزینه
              تقریبی:{" "}
              <strong>
                {estimate.totalMinToman.toLocaleString("fa-IR")} تا {estimate.totalMaxToman.toLocaleString("fa-IR")} تومان
              </strong>
            </div>
          </div>
        </div>
        <span className="badge badge-brand">
          {data.canCustomize ? "قابل شخصی‌سازی (پلاس / حرفه‌ای)" : "پیش‌فرض هوشمند رایگان"}
        </span>
      </summary>

      <div className="mt-4 space-y-4 border-t border-line pt-4">
        {!data.canCustomize && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-line bg-primary-soft/50 px-3.5 py-2.5 text-xs">
            <span>
              انتخاب دستی مدل اصلی و پشتیبان برای هر ایجنت ویژه کاربران <strong>پلاس</strong> و <strong>حرفه‌ای</strong> است.
            </span>
            <Link href="/pricing" className="font-bold text-primary hover:underline">
              ارتقا طرح ←
            </Link>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {estimate.stages.map((st) => (
            <div key={st.role} className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-fg">{AGENT_LABELS[st.role]}</strong>
                <span className="text-[10px] text-muted">{formatRangeSec(st.minSec, st.maxSec)}</span>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-muted">مدل اصلی</span>
                  <select
                    dir="ltr"
                    disabled={!data.canCustomize || saving}
                    className="input !min-h-8 !py-1 font-mono text-[11px]"
                    value={pairs[st.role].primary}
                    onChange={(e) =>
                      setPairs((prev) =>
                        prev ? { ...prev, [st.role]: { ...prev[st.role], primary: e.target.value } } : prev,
                      )
                    }
                  >
                    {data.allowedModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-muted">مدل پشتیبان</span>
                  <select
                    dir="ltr"
                    disabled={!data.canCustomize || saving}
                    className="input !min-h-8 !py-1 font-mono text-[11px]"
                    value={pairs[st.role].fallback}
                    onChange={(e) =>
                      setPairs((prev) =>
                        prev ? { ...prev, [st.role]: { ...prev[st.role], fallback: e.target.value } } : prev,
                      )
                    }
                  >
                    {data.allowedModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[10px] text-muted">
                <span>حداقل تا حداکثر هزینه مرحله:</span>
                <strong className="text-fg">
                  {st.minToman.toLocaleString("fa-IR")} – {st.maxToman.toLocaleString("fa-IR")} ت
                </strong>
              </div>
            </div>
          ))}
        </div>

        {notice && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              notice.ok
                ? "border-success-line bg-success-soft text-success-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
            }`}
          >
            {notice.text}
          </div>
        )}

        {data.canCustomize && (
          <div className="flex justify-end">
            <button type="button" className="btn-primary btn-sm" disabled={saving} onClick={() => void save()}>
              <Icon name="check" size={14} />
              {saving ? "در حال ذخیره…" : "ذخیره مدل‌های اصلی و پشتیبان"}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
