"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import type { AdminUserRow } from "@/lib/admin/platform";
import type { PlanId } from "@/lib/db/schema";
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedToman,
  formatLocalizedUsd,
  localizedPlanMeta,
  pickLang,
} from "@/lib/i18n";

export function AdminUsersManager({ initialUsers }: { initialUsers: AdminUserRow[] }) {
  const { lang } = useLanguage();
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [draftPlans, setDraftPlans] = useState<Record<string, PlanId>>({});
  const [draftDays, setDraftDays] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const pctSign = pickLang(lang, "٪", "٪", "%");

  async function searchUsers(q: string) {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(
          pickLang(
            lang,
            "دریافت فهرست کاربران ناموفق بود.",
            "تعذّر جلب قائمة المستخدمين.",
            "Failed to load user list.",
          ),
        );
      }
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
      if (!res.ok) {
        throw new Error(
          json.error ??
            pickLang(
              lang,
              "بروزرسانی اشتراک ناموفق بود.",
              "تعذّر تحديث الاشتراك.",
              "Failed to update subscription.",
            ),
        );
      }
      await searchUsers(query);
      const planName = localizedPlanMeta(plan, lang).name;
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          `طرح کاربر ${user.email} با موفقیت به «${planName}» تغییر یافت.`,
          `تم تحديث باقة المستخدم ${user.email} إلى «${planName}» بنجاح.`,
          `Updated ${user.email}'s plan to "${planName}".`,
        ),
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
          <h2 className="text-base font-extrabold text-fg">
            {pickLang(
              lang,
              "مدیریت کاربران و اعطای اشتراک",
              "إدارة المستخدمين ومنح الاشتراكات",
              "User Management & Plan Grants",
            )}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {pickLang(
              lang,
              `جست‌وجوی کاربران، مشاهدهٔ مصرف توکن و تغییر فوری طرح اشتراک (${formatLocalizedNumber(users.length, lang)} کاربر)`,
              `البحث عن المستخدمين ومراقبة استهلاك الرموز وتغيير باقة الاشتراك فوراً (${formatLocalizedNumber(users.length, lang)} مستخدم)`,
              `Search users, monitor token quotas, and update subscription plans (${formatLocalizedNumber(users.length, lang)} users)`,
            )}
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
            placeholder={pickLang(
              lang,
              "جست‌وجو با ایمیل یا نام…",
              "ابحث بالبريد أو الاسم…",
              "Search by email or name…",
            )}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className="btn-secondary btn-sm" disabled={loading}>
            <Icon name="search" size={14} />
            {loading ? "…" : pickLang(lang, "جست‌وجو", "بحث", "Search")}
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
        <p className="rounded-xl bg-surface-2 p-6 text-center text-xs text-muted">
          {pickLang(lang, "کاربری پیدا نشد.", "لم يتم العثور على مستخدمين.", "No users found.")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="pb-3 text-start font-semibold">{pickLang(lang, "کاربر", "المستخدم", "User")}</th>
                <th className="pb-3 text-start font-semibold">{pickLang(lang, "پروژه‌ها", "المشاريع", "Projects")}</th>
                <th className="pb-3 text-start font-semibold">
                  {pickLang(lang, "سهمیه ۵ ساعته / هفتگی", "حصة ٥ ساعات / أسبوعية", "5h / Weekly Quota")}
                </th>
                <th className="pb-3 text-start font-semibold">
                  {pickLang(lang, "پرداخت ریالی / ارزی", "المدفوعات (تومان / دولار)", "Payments (IRT / USD)")}
                </th>
                <th className="pb-3 text-start font-semibold">
                  {pickLang(lang, "طرح فعلی", "الباقة الحالية", "Current Plan")}
                </th>
                <th className="pb-3 text-start font-semibold">
                  {pickLang(lang, "تغییر طرح / تمدید", "تغيير الباقة / التمديد", "Change Plan / Extend")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => {
                const selectedPlan = draftPlans[u.id] ?? u.plan;
                const selectedDays = draftDays[u.id] ?? 30;
                return (
                  <tr key={u.id} className="hover:bg-surface-2/60">
                    <td className="py-3">
                      <div className="font-bold text-fg">
                        {u.name ?? u.githubLogin ?? pickLang(lang, "بدون نام", "بدون اسم", "Unnamed")}
                      </div>
                      <div className="font-mono text-[11px] text-muted" dir="ltr">
                        {u.email}
                      </div>
                    </td>
                    <td className="py-3 font-semibold">{formatLocalizedNumber(u.projectCount, lang)}</td>
                    <td className="py-3">
                      {(() => {
                        const wPct = u.windowLimit > 0 ? Math.min(100, Math.round((u.windowTokensUsed / u.windowLimit) * 100)) : 0;
                        const dPct = u.weekLimit > 0 ? Math.min(100, Math.round((u.weekTokensUsed / u.weekLimit) * 100)) : 0;
                        return (
                          <div className="min-w-40 space-y-1.5">
                            <div>
                              <div className="flex justify-between text-[10px] text-muted">
                                <span>
                                  {pickLang(lang, "۵ ساعت:", "٥ ساعات:", "5h:")}{" "}
                                  {formatLocalizedNumber(u.windowTokensUsed, lang)}
                                </span>
                                <span>
                                  {formatLocalizedNumber(wPct, lang)}
                                  {pctSign}
                                </span>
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
                                <span>
                                  {pickLang(lang, "۷ روز:", "٧ أيام:", "7d:")}{" "}
                                  {formatLocalizedNumber(u.weekTokensUsed, lang)}
                                </span>
                                <span>
                                  {formatLocalizedNumber(dPct, lang)}
                                  {pctSign}
                                </span>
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
                      <div>{formatLocalizedToman(u.paidToman, lang)}</div>
                      {u.paidUsdCents > 0 && (
                        <div className="mt-0.5 font-mono text-[11px] font-semibold text-success-fg" dir="ltr">
                          +{formatLocalizedUsd(u.paidUsdCents / 100, lang)} USD
                        </div>
                      )}
                      {u.bonusTokens > 0 && (
                        <div className="mt-0.5 text-[10px] font-semibold text-primary">
                          {pickLang(
                            lang,
                            `+${formatLocalizedNumber(u.bonusTokens, lang)} توکن اضافی`,
                            `+${formatLocalizedNumber(u.bonusTokens, lang)} رمز إضافي`,
                            `+${formatLocalizedNumber(u.bonusTokens, lang)} bonus tokens`,
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3">
                      <span className={`badge ${u.plan === "free" ? "" : "badge-brand"}`}>
                        {localizedPlanMeta(u.plan, lang).name}
                      </span>
                      {u.planExpiresAt && (
                        <div className="mt-1 text-[10px] text-muted">
                          {pickLang(lang, "تا", "حتى", "Until")}{" "}
                          {formatLocalizedDate(u.planExpiresAt, lang)}
                        </div>
                      )}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={pickLang(
                            lang,
                            `طرح ${u.email}`,
                            `باقة ${u.email}`,
                            `Plan for ${u.email}`,
                          )}
                          className="input !min-h-8 !w-auto !py-1 text-xs"
                          value={selectedPlan}
                          onChange={(e) =>
                            setDraftPlans((prev) => ({ ...prev, [u.id]: e.target.value as PlanId }))
                          }
                        >
                          {(["free", "plus", "pro", "max"] as const).map((p) => (
                            <option key={p} value={p}>
                              {localizedPlanMeta(p, lang).name}
                            </option>
                          ))}
                        </select>
                        {selectedPlan !== "free" && (
                          <select
                            aria-label={pickLang(
                              lang,
                              `مدت اشتراک ${u.email}`,
                              `مدة اشتراك ${u.email}`,
                              `Duration for ${u.email}`,
                            )}
                            className="input !min-h-8 !w-auto !py-1 text-xs"
                            value={selectedDays}
                            onChange={(e) =>
                              setDraftDays((prev) => ({ ...prev, [u.id]: Number(e.target.value) }))
                            }
                          >
                            <option value={7}>{pickLang(lang, "۷ روز", "٧ أيام", "7 days")}</option>
                            <option value={30}>{pickLang(lang, "۳۰ روز", "٣٠ يوماً", "30 days")}</option>
                            <option value={90}>{pickLang(lang, "۹۰ روز", "٩٠ يوماً", "90 days")}</option>
                            <option value={365}>{pickLang(lang, "۱ سال", "سنة واحدة", "1 year")}</option>
                          </select>
                        )}
                        <button
                          type="button"
                          className="btn-primary btn-sm !min-h-8 !px-3 !text-[11px]"
                          disabled={savingId === u.id}
                          onClick={() => void savePlan(u)}
                        >
                          {savingId === u.id ? "…" : pickLang(lang, "ذخیره", "حفظ", "Save")}
                        </button>
                        <button
                          type="button"
                          title={pickLang(
                            lang,
                            "افزودن ۵۰۰ هزار توکن سهمیه اضافی",
                            "إضافة ٥٠٠ ألف رمز إضافي للحصة",
                            "Grant 500K bonus tokens",
                          )}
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
                              if (!res.ok) {
                                throw new Error(
                                  pickLang(
                                    lang,
                                    "افزایش سهمیه ناموفق بود.",
                                    "تعذّر زيادة الحصة.",
                                    "Failed to grant bonus tokens.",
                                  ),
                                );
                              }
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
                              setNotice({
                                ok: true,
                                text: pickLang(
                                  lang,
                                  `۵۰۰ هزار توکن سهمیه اضافی به ${u.email} اختصاص یافت.`,
                                  `تم منح ٥٠٠ ألف رمز إضافي إلى ${u.email}.`,
                                  `Granted 500K bonus tokens to ${u.email}.`,
                                ),
                              });
                            } catch (e) {
                              setNotice({ ok: false, text: (e as Error).message });
                            } finally {
                              setSavingId(null);
                            }
                          }}
                        >
                          {pickLang(lang, "+۵۰۰K توکن", "+٥٠٠K رمز", "+500K tokens")}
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
