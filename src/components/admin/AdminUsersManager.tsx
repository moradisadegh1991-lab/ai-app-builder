"use client";

import { useState } from "react";
import type { AdminUserRow } from "@/lib/admin/platform";
import { PLANS } from "@/lib/billing/plans";
import type { PlanId } from "@/lib/db/schema";
import { Icon } from "@/components/ui/Icon";

export function AdminUsersManager({ initialUsers }: { initialUsers: AdminUserRow[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [draftPlans, setDraftPlans] = useState<Record<string, PlanId>>({});
  const [draftDays, setDraftDays] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function searchUsers(q: string) {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("دریافت فهرست کاربران ناموفق بود.");
      const json = (await res.json()) as { users: AdminUserRow[] };
      setUsers(json.users);
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }

  async function savePlan(user: AdminUserRow) {
    const plan = draftPlans[user.id] ?? user.plan;
    const days = draftDays[user.id] ?? 30;
    setSavingId(user.id);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: user.id, plan, days }),
      });
      const json = (await res.json()) as { error?: string; subscription?: { plan: PlanId; currentPeriodEnd: string | null } };
      if (!res.ok) throw new Error(json.error ?? "بروزرسانی اشتراک ناموفق بود.");
      await searchUsers(query);
      setNotice({
        ok: true,
        text: `طرح کاربر ${user.email} با موفقیت به «${PLANS[plan].name}» تغییر یافت.`,
      });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-extrabold text-fg">مدیریت کاربران و اعطای اشتراک</h2>
          <p className="mt-0.5 text-xs text-muted">
            جست‌وجوی کاربران، مشاهدهٔ مصرف توکن و تغییر فوری طرح اشتراک ({users.length.toLocaleString("fa-IR")} کاربر)
          </p>
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void searchUsers(query);
          }}
        >
          <input
            type="search"
            className="input !py-1.5 text-xs sm:w-64"
            placeholder="جست‌وجو با ایمیل یا نام…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className="btn-secondary btn-sm" disabled={loading}>
            <Icon name="search" size={14} />
            {loading ? "…" : "جست‌وجو"}
          </button>
        </form>
      </div>

      {notice && (
        <div
          role="status"
          className={`mb-4 rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.ok
              ? "border-success-line bg-success-soft text-success-fg"
              : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {notice.text}
        </div>
      )}

      {users.length === 0 ? (
        <p className="rounded-xl bg-surface-2 p-6 text-center text-xs text-muted">کاربری پیدا نشد.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="pb-3 font-semibold">کاربر</th>
                <th className="pb-3 font-semibold">پروژه‌ها</th>
                <th className="pb-3 font-semibold">سهمیه ۵ ساعته / هفتگی</th>
                <th className="pb-3 font-semibold">پرداخت ریالی / ارزی</th>
                <th className="pb-3 font-semibold">طرح فعلی</th>
                <th className="pb-3 font-semibold">تغییر طرح / تمدید</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => {
                const selectedPlan = draftPlans[u.id] ?? u.plan;
                const selectedDays = draftDays[u.id] ?? 30;
                return (
                  <tr key={u.id} className="hover:bg-surface-2/60">
                    <td className="py-3">
                      <div className="font-bold text-fg">{u.name ?? u.githubLogin ?? "بدون نام"}</div>
                      <div className="font-mono text-[11px] text-muted" dir="ltr">
                        {u.email}
                      </div>
                    </td>
                    <td className="py-3 font-semibold">{u.projectCount.toLocaleString("fa-IR")}</td>
                    <td className="py-3">
                      {(() => {
                        const wPct = u.windowLimit > 0 ? Math.min(100, Math.round((u.windowTokensUsed / u.windowLimit) * 100)) : 0;
                        const dPct = u.weekLimit > 0 ? Math.min(100, Math.round((u.weekTokensUsed / u.weekLimit) * 100)) : 0;
                        return (
                          <div className="min-w-40 space-y-1.5">
                            <div>
                              <div className="flex justify-between text-[10px] text-muted">
                                <span>۵ ساعت: {u.windowTokensUsed.toLocaleString("fa-IR")}</span>
                                <span>{wPct.toLocaleString("fa-IR")}٪</span>
                              </div>
                              <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                                <div
                                  className={`h-full rounded-full ${wPct >= 85 ? "bg-danger" : wPct >= 65 ? "bg-warning" : "bg-primary"}`}
                                  style={{ width: `${wPct}%` }}
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] text-muted">
                                <span>۷ روز: {u.weekTokensUsed.toLocaleString("fa-IR")}</span>
                                <span>{dPct.toLocaleString("fa-IR")}٪</span>
                              </div>
                              <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                                <div
                                  className={`h-full rounded-full ${dPct >= 85 ? "bg-danger" : dPct >= 65 ? "bg-warning" : "bg-success"}`}
                                  style={{ width: `${dPct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 font-bold text-fg">
                      <div>{u.paidToman.toLocaleString("fa-IR")} تومان</div>
                      {u.paidUsdCents > 0 && (
                        <div className="mt-0.5 font-mono text-[11px] font-semibold text-success-fg" dir="ltr">
                          +${(u.paidUsdCents / 100).toFixed(2)} USD
                        </div>
                      )}
                      {u.bonusTokens > 0 && (
                        <div className="mt-0.5 text-[10px] font-semibold text-primary">
                          +{u.bonusTokens.toLocaleString("fa-IR")} توکن اضافی
                        </div>
                      )}
                    </td>
                    <td className="py-3">
                      <span className={`badge ${u.plan === "free" ? "" : "badge-brand"}`}>
                        {PLANS[u.plan].name}
                      </span>
                      {u.planExpiresAt && (
                        <div className="mt-1 text-[10px] text-muted">
                          تا {new Date(u.planExpiresAt).toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" })}
                        </div>
                      )}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`طرح ${u.email}`}
                          className="input !min-h-8 !w-auto !py-1 text-xs"
                          value={selectedPlan}
                          onChange={(e) =>
                            setDraftPlans((prev) => ({ ...prev, [u.id]: e.target.value as PlanId }))
                          }
                        >
                          {(["free", "plus", "pro", "max"] as const).map((p) => (
                            <option key={p} value={p}>
                              {PLANS[p].name}
                            </option>
                          ))}
                        </select>
                        {selectedPlan !== "free" && (
                          <select
                            aria-label={`مدت اشتراک ${u.email}`}
                            className="input !min-h-8 !w-auto !py-1 text-xs"
                            value={selectedDays}
                            onChange={(e) =>
                              setDraftDays((prev) => ({ ...prev, [u.id]: Number(e.target.value) }))
                            }
                          >
                            <option value={7}>۷ روز</option>
                            <option value={30}>۳۰ روز</option>
                            <option value={90}>۹۰ روز</option>
                            <option value={365}>۱ سال</option>
                          </select>
                        )}
                        <button
                          type="button"
                          className="btn-primary btn-sm !min-h-8 !px-3 !text-[11px]"
                          disabled={savingId === u.id}
                          onClick={() => void savePlan(u)}
                        >
                          {savingId === u.id ? "…" : "ذخیره"}
                        </button>
                        <button
                          type="button"
                          title="افزودن ۵۰۰ هزار توکن سهمیه اضافی"
                          className="btn-secondary btn-sm !min-h-8 !px-2 !text-[10px]"
                          disabled={savingId === u.id}
                          onClick={async () => {
                            setSavingId(u.id);
                            setNotice(null);
                            try {
                              const res = await fetch("/api/platform/config", {
                                method: "PUT",
                                headers: { "content-type": "application/json" },
                                body: JSON.stringify({
                                  action: "user_quota",
                                  userId: u.id,
                                  bonusTokens: (u.bonusTokens ?? 0) + 500_000,
                                }),
                              });
                              if (!res.ok) throw new Error("افزایش سهمیه ناموفق بود.");
                              setUsers((prev) =>
                                prev.map((row) =>
                                  row.id === u.id
                                    ? {
                                        ...row,
                                        bonusTokens: (row.bonusTokens ?? 0) + 500_000,
                                        windowLimit: row.windowLimit + 500_000,
                                        weekLimit: row.weekLimit + 500_000,
                                      }
                                    : row,
                                ),
                              );
                              setNotice({ ok: true, text: `۵۰۰ هزار توکن سهمیه اضافی به ${u.email} اختصاص یافت.` });
                            } catch (e) {
                              setNotice({ ok: false, text: (e as Error).message });
                            } finally {
                              setSavingId(null);
                            }
                          }}
                        >
                          +۵۰۰K توکن
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
