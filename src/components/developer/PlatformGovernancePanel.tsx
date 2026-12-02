"use client";

import { useState } from "react";
import {
  FEATURE_KEYS,
  PRIMARY_DEVELOPER_EMAIL,
  type FeatureKey,
  type PlatformConfig,
  type UserRole,
} from "@/lib/platform/shared";
import { Icon } from "@/components/ui/Icon";

const FEATURE_LABELS: Record<FeatureKey, string> = {
  byok: "استفاده از کلید API شخصی (BYOK)",
  agentModelSelection: "انتخاب مدل اصلی و پشتیبان هر ایجنت",
  extraTokenPurchase: "خرید بسته توکن اضافی",
  manageUserQuotas: "تغییر سهمیه توکن کاربران",
  managePlanPricing: "محاسبه و تغییر نرخ و امکانات طرح‌ها",
  managePaymentGateways: "تنظیم درگاه بانکی و کیف پول ارز دیجیتال",
  viewSupportTickets: "مشاهده و پاسخ به تیکت‌های پشتیبانی",
  manageRoles: "تعیین نقش و سطح دسترسی گروه‌های کاربری",
};

const ROLE_LABELS: Record<UserRole, string> = {
  customer: "مشتری",
  admin: "مدیر سیستم",
  developer: "توسعه‌دهنده",
};

export function PlatformGovernancePanel({
  initialConfig,
  isDeveloper,
}: {
  initialConfig: PlatformConfig;
  isDeveloper: boolean;
}) {
  const [cfg, setCfg] = useState(initialConfig);
  const [emailInput, setEmailInput] = useState("");
  const [roleInput, setRoleInput] = useState<UserRole>("admin");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function submitUpdate(payload: unknown, successMsg: string) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string; config?: PlatformConfig };
      if (!res.ok) throw new Error(json.error ?? "عملیات ناموفق بود.");
      if (json.config) setCfg(json.config);
      setNotice({ ok: true, text: successMsg });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.ok
              ? "border-success-line bg-success-soft text-success-fg"
              : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 1. Developer-only RBAC Matrix & Role Assignment */}
      <section className="rounded-2xl border border-primary-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="eyebrow">DEVELOPER RBAC GOVERNANCE</span>
            <h2 className="mt-1 text-base font-extrabold text-fg">
              تعیین سطح دسترسی گروه‌های کاربری (مشتری، مدیر سیستم، توسعه‌دهنده)
            </h2>
            <p className="mt-1 text-xs text-muted">
              حساب توسعه‌دهنده اصلی (<code dir="ltr">{PRIMARY_DEVELOPER_EMAIL}</code>) کنترل کامل نقش‌ها و دسترسی‌های پلتفرم را دارد و هم‌زمان مدیر سیستم نیز هست.
            </p>
          </div>
          {!isDeveloper && <span className="badge badge-info">فقط قابل ویرایش توسط توسعه‌دهنده</span>}
        </div>

        {/* Assign role to email */}
        {isDeveloper && (
          <form
            className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface-2 p-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!emailInput.trim()) return;
              void submitUpdate(
                { action: "user_role", email: emailInput.trim(), role: roleInput },
                `نقش کاربر ${emailInput.trim()} به «${ROLE_LABELS[roleInput]}» تغییر یافت.`,
              );
              setEmailInput("");
            }}
          >
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-semibold">
              ایمیل کاربر
              <input
                type="email"
                dir="ltr"
                required
                className="input !py-1.5 text-xs"
                placeholder="user@example.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              گروه کاربری
              <select
                className="input !py-1.5 text-xs"
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value as UserRole)}
              >
                <option value="customer">مشتری</option>
                <option value="admin">مدیر سیستم (دسترسی حرفه‌ای)</option>
                <option value="developer">توسعه‌دهنده (مدیر + RBAC)</option>
              </select>
            </label>
            <button type="submit" className="btn-primary btn-sm" disabled={saving}>
              تخصیص نقش
            </button>
          </form>
        )}

        {/* Active role assignments */}
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(cfg.userRoles).map(([email, role]) => (
            <span key={email} className="badge badge-brand gap-1.5">
              <span dir="ltr" className="font-mono text-[11px]">{email}</span>
              <span>← {ROLE_LABELS[role]}</span>
            </span>
          ))}
        </div>

        {/* Permissions Matrix */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="pb-2.5 font-semibold">امکان / دسترسی</th>
                {(["customer", "admin", "developer"] as const).map((r) => (
                  <th key={r} className="pb-2.5 text-center font-semibold">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {FEATURE_KEYS.map((feat) => (
                <tr key={feat}>
                  <td className="py-2.5 font-semibold text-fg">{FEATURE_LABELS[feat]}</td>
                  {(["customer", "admin", "developer"] as const).map((role) => {
                    const checked = cfg.rolePermissions[role][feat];
                    return (
                      <td key={role} className="py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!isDeveloper || role === "developer" || saving}
                          onChange={(e) =>
                            void submitUpdate(
                              {
                                action: "role_permissions",
                                role,
                                permissions: { [feat]: e.target.checked },
                              },
                              `دسترسی «${FEATURE_LABELS[feat]}» برای گروه ${ROLE_LABELS[role]} به‌روز شد.`,
                            )
                          }
                          aria-label={`${FEATURE_LABELS[feat]} - ${ROLE_LABELS[role]}`}
                          className="size-4 accent-primary"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Payment Gateways (Iranian Bank + Crypto Wallets) */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-fg">مدیریت درگاه بانکی و پرداخت ارز دیجیتال (فارسی، عربی، انگلیسی)</h2>
        <p className="mt-1 text-xs text-muted">
          کاربران فارسی می‌توانند از درگاه بانکی یا ارز دیجیتال استفاده کنند؛ کاربران عربی و انگلیسی پرداخت خود را با ارز دیجیتال انجام می‌دهند.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-sm text-fg">درگاه بانکی ریالی (ویژه کاربران فارسی)</strong>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={cfg.payments.bankGateway.enabled}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      payments: {
                        ...prev.payments,
                        bankGateway: { ...prev.payments.bankGateway, enabled: e.target.checked },
                      },
                    }))
                  }
                />
                فعال
              </label>
            </div>
            <label className="flex flex-col gap-1">
              نام درگاه نمایشی
              <input
                className="input !py-1.5 text-xs"
                value={cfg.payments.bankGateway.name}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    payments: {
                      ...prev.payments,
                      bankGateway: { ...prev.payments.bankGateway, name: e.target.value },
                    },
                  }))
                }
              />
            </label>
            <label className="flex flex-col gap-1">
              توضیح / شناسه مرچنت
              <input
                className="input !py-1.5 text-xs"
                value={cfg.payments.bankGateway.merchantHint}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    payments: {
                      ...prev.payments,
                      bankGateway: { ...prev.payments.bankGateway, merchantHint: e.target.value },
                    },
                  }))
                }
              />
            </label>
          </div>

          <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-sm text-fg">کیف پول ارز دیجیتال (فارسی، عربی و انگلیسی)</strong>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={cfg.payments.crypto.enabled}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      payments: {
                        ...prev.payments,
                        crypto: { ...prev.payments.crypto, enabled: e.target.checked },
                      },
                    }))
                  }
                />
                فعال
              </label>
            </div>
            <label className="flex flex-col gap-1">
              آدرس USDT (TRC20)
              <input
                dir="ltr"
                className="input !py-1.5 font-mono text-xs"
                value={cfg.payments.crypto.usdtTrc20Address}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    payments: {
                      ...prev.payments,
                      crypto: { ...prev.payments.crypto, usdtTrc20Address: e.target.value },
                    },
                  }))
                }
              />
            </label>
            <label className="flex flex-col gap-1">
              آدرس TON
              <input
                dir="ltr"
                className="input !py-1.5 font-mono text-xs"
                value={cfg.payments.crypto.tonAddress}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    payments: {
                      ...prev.payments,
                      crypto: { ...prev.payments.crypto, tonAddress: e.target.value },
                    },
                  }))
                }
              />
            </label>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={saving}
            onClick={() =>
              void submitUpdate(
                { action: "payment_gateways", ...cfg.payments },
                "تنظیمات درگاه بانکی و ارز دیجیتال با موفقیت ذخیره شد.",
              )
            }
          >
            <Icon name="check" size={14} />
            ذخیره تنظیمات پرداخت
          </button>
        </div>
      </section>

      {/* 3. Pending Crypto Orders Approval Queue */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-fg">
          صف تأیید پرداخت‌های ارز دیجیتال ({cfg.cryptoOrders.filter((o) => o.status === "pending").length.toLocaleString("fa-IR")} در انتظار)
        </h2>
        {cfg.cryptoOrders.length === 0 ? (
          <p className="mt-3 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
            هنوز تراکنش ارز دیجیتالی ثبت نشده است.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="pb-2">کاربر</th>
                  <th className="pb-2">بابت</th>
                  <th className="pb-2">مبلغ</th>
                  <th className="pb-2">شبکه / TX Hash</th>
                  <th className="pb-2">وضعیت / اقدام</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cfg.cryptoOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2.5 font-mono text-[11px]" dir="ltr">{o.userEmail}</td>
                    <td className="py-2.5 font-bold">
                      {o.kind === "plan" ? `طرح ${o.plan}` : `+${(o.tokens ?? 0).toLocaleString("fa-IR")} توکن`}
                    </td>
                    <td className="py-2.5">${o.amountUsd}</td>
                    <td className="py-2.5 font-mono text-[10px]" dir="ltr">
                      {o.network}: {o.txHash.slice(0, 22)}…
                    </td>
                    <td className="py-2.5">
                      {o.status === "pending" ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            className="btn-primary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                            disabled={saving}
                            onClick={() =>
                              void submitUpdate(
                                { action: "review_crypto_order", orderId: o.id, decision: "approved" },
                                "تراکنش تأیید و سهمیه/طرح کاربر فعال شد.",
                              )
                            }
                          >
                            تأیید و فعال‌سازی
                          </button>
                          <button
                            type="button"
                            className="btn-danger btn-sm !min-h-7 !px-2 !text-[11px]"
                            disabled={saving}
                            onClick={() =>
                              void submitUpdate(
                                { action: "review_crypto_order", orderId: o.id, decision: "rejected" },
                                "تراکنش رد شد.",
                              )
                            }
                          >
                            رد
                          </button>
                        </div>
                      ) : (
                        <span className={`badge ${o.status === "approved" ? "badge-success" : "badge-danger"}`}>
                          {o.status === "approved" ? "تأییدشده" : "ردشده"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
