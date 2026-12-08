"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import {
  formatLocalizedNumber,
  formatLocalizedUsd,
  localizedPlanMeta,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import {
  FEATURE_KEYS,
  PRIMARY_DEVELOPER_EMAIL,
  type FeatureKey,
  type PlatformConfig,
  type UserRole,
} from "@/lib/platform/shared";

const FEATURE_LABELS: Record<FeatureKey, { fa: string; ar: string; en: string }> = {
  byok: {
    fa: "استفاده از کلید API شخصی (BYOK)",
    ar: "استخدام مفتاح API شخصي (BYOK)",
    en: "Use personal API keys (BYOK)",
  },
  agentModelSelection: {
    fa: "انتخاب مدل اصلی و پشتیبان هر ایجنت",
    ar: "اختيار النموذج الأساسي والاحتياطي لكل وكيل",
    en: "Select primary & fallback model per agent",
  },
  extraTokenPurchase: {
    fa: "خرید بسته توکن اضافی",
    ar: "شراء حزم رموز إضافية",
    en: "Purchase extra token top-up packs",
  },
  manageUserQuotas: {
    fa: "تغییر سهمیه توکن کاربران",
    ar: "تعديل حصص رموز المستخدمين",
    en: "Modify user token quotas",
  },
  managePlanPricing: {
    fa: "محاسبه و تغییر نرخ و امکانات طرح‌ها",
    ar: "حساب وتعديل أسعار ومزايا الباقات",
    en: "Configure plan pricing and limits",
  },
  managePaymentGateways: {
    fa: "تنظیم درگاه بانکی و کیف پول ارز دیجیتال",
    ar: "ضبط البوابة البنكية ومحافظ العملات الرقمية",
    en: "Configure bank & crypto payment gateways",
  },
  viewSupportTickets: {
    fa: "مشاهده و پاسخ به تیکت‌های پشتیبانی",
    ar: "عرض والرد على تذاكر الدعم",
    en: "View and reply to support tickets",
  },
  manageRoles: {
    fa: "تعیین نقش و سطح دسترسی گروه‌های کاربری",
    ar: "تحديد الأدوار وصلاحيات مجموعات المستخدمين",
    en: "Assign roles and manage RBAC permissions",
  },
};

function shortRoleLabel(role: UserRole, lang: AppLanguage): string {
  if (role === "developer") return pickLang(lang, "توسعه‌دهنده", "مطوّر", "Developer");
  if (role === "admin") return pickLang(lang, "مدیر سیستم", "مدير النظام", "Admin");
  return pickLang(lang, "مشتری", "عميل", "Customer");
}

function featureLabel(feat: FeatureKey, lang: AppLanguage): string {
  const entry = FEATURE_LABELS[feat];
  return pickLang(lang, entry.fa, entry.ar, entry.en);
}

export function PlatformGovernancePanel({
  initialConfig,
  isDeveloper,
}: {
  initialConfig: PlatformConfig;
  isDeveloper: boolean;
}) {
  const { lang } = useLanguage();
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
      if (!res.ok) {
        throw new Error(
          json.error ?? pickLang(lang, "عملیات ناموفق بود.", "فشلت العملية.", "Operation failed."),
        );
      }
      if (json.config) setCfg(json.config);
      setNotice({ ok: true, text: successMsg });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const pendingCryptoCount = cfg.cryptoOrders.filter((o) => o.status === "pending").length;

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
            <span className="eyebrow">
              {pickLang(
                lang,
                "حاکمیت دسترسی RBAC توسعه‌دهنده",
                "حوكمة صلاحيات RBAC للمطوّر",
                "DEVELOPER RBAC GOVERNANCE",
              )}
            </span>
            <h2 className="mt-1 text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "تعیین سطح دسترسی گروه‌های کاربری (مشتری، مدیر سیستم، توسعه‌دهنده)",
                "تحديد صلاحيات مجموعات المستخدمين (عميل، مدير النظام، مطوّر)",
                "Role-Based Access Control (Customer, Admin, Developer)",
              )}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(lang, "حساب توسعه‌دهنده اصلی (", "حساب المطوّر الرئيسي (", "Primary developer account (")}
              <code dir="ltr">{PRIMARY_DEVELOPER_EMAIL}</code>
              {pickLang(
                lang,
                ") کنترل کامل نقش‌ها و دسترسی‌های پلتفرم را دارد و هم‌زمان مدیر سیستم نیز هست.",
                ") يملك تحكماً كاملاً بالأدوار والصلاحيات وهو مدير للنظام أيضاً.",
                ") holds full platform RBAC governance and admin privileges.",
              )}
            </p>
          </div>
          {!isDeveloper && (
            <span className="badge badge-info">
              {pickLang(
                lang,
                "فقط قابل ویرایش توسط توسعه‌دهنده",
                "قابل للتعديل من قِبل المطوّر فقط",
                "Editable by Developer only",
              )}
            </span>
          )}
        </div>

        {/* Assign role to email */}
        {isDeveloper && (
          <form
            className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface-2 p-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!emailInput.trim()) return;
              const targetEmail = emailInput.trim();
              const roleText = shortRoleLabel(roleInput, lang);
              void submitUpdate(
                { action: "user_role", email: targetEmail, role: roleInput },
                pickLang(
                  lang,
                  `نقش کاربر ${targetEmail} به «${roleText}» تغییر یافت.`,
                  `تم تغيير دور المستخدم ${targetEmail} إلى «${roleText}».`,
                  `Updated ${targetEmail}'s role to "${roleText}".`,
                ),
              );
              setEmailInput("");
            }}
          >
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-semibold">
              {pickLang(lang, "ایمیل کاربر", "البريد الإلكتروني للمستخدم", "User Email")}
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
              {pickLang(lang, "گروه کاربری", "المجموعة / الدور", "User Role")}
              <select
                className="input !py-1.5 text-xs"
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value as UserRole)}
              >
                <option value="customer">{pickLang(lang, "مشتری", "عميل", "Customer")}</option>
                <option value="admin">
                  {pickLang(
                    lang,
                    "مدیر سیستم (دسترسی حرفه‌ای)",
                    "مدير النظام (صلاحية احترافية)",
                    "Admin (Pro Access)",
                  )}
                </option>
                <option value="developer">
                  {pickLang(
                    lang,
                    "توسعه‌دهنده (مدیر + RBAC)",
                    "مطوّر (مدير + RBAC)",
                    "Developer (Admin + RBAC)",
                  )}
                </option>
              </select>
            </label>
            <button type="submit" className="btn-primary btn-sm" disabled={saving}>
              {pickLang(lang, "تخصیص نقش", "تعيين الدور", "Assign Role")}
            </button>
          </form>
        )}

        {/* Active role assignments */}
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(cfg.userRoles).map(([email, role]) => (
            <span key={email} className="badge badge-brand gap-1.5">
              <span dir="ltr" className="font-mono text-[11px]">
                {email}
              </span>
              <span>
                {pickLang(lang, "←", "←", "→")} {shortRoleLabel(role, lang)}
              </span>
            </span>
          ))}
        </div>

        {/* Permissions Matrix */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="pb-2.5 text-start font-semibold">
                  {pickLang(lang, "امکان / دسترسی", "الميزة / الصلاحية", "Capability / Permission")}
                </th>
                {(["customer", "admin", "developer"] as const).map((r) => (
                  <th key={r} className="pb-2.5 text-center font-semibold">
                    {shortRoleLabel(r, lang)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {FEATURE_KEYS.map((feat) => {
                const featText = featureLabel(feat, lang);
                return (
                  <tr key={feat}>
                    <td className="py-2.5 font-semibold text-fg">{featText}</td>
                    {(["customer", "admin", "developer"] as const).map((role) => {
                      const checked = cfg.rolePermissions[role][feat];
                      const roleText = shortRoleLabel(role, lang);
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
                                pickLang(
                                  lang,
                                  `دسترسی «${featText}» برای گروه ${roleText} به‌روز شد.`,
                                  `تم تحديث صلاحية «${featText}» لمجموعة ${roleText}.`,
                                  `Updated "${featText}" permission for ${roleText}.`,
                                ),
                              )
                            }
                            aria-label={`${featText} - ${roleText}`}
                            className="size-4 accent-primary"
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Payment Gateways (Iranian Bank + Crypto Wallets) */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-fg">
          {pickLang(
            lang,
            "مدیریت درگاه بانکی و پرداخت ارز دیجیتال (فارسی، عربی، انگلیسی)",
            "إدارة البوابة البنكية والدفع بالعملات الرقمية (الفارسية، العربية، الإنجليزية)",
            "Bank Gateway & Crypto Payment Settings (FA, AR, EN)",
          )}
        </h2>
        <p className="mt-1 text-xs text-muted">
          {pickLang(
            lang,
            "کاربران فارسی می‌توانند از درگاه بانکی یا ارز دیجیتال استفاده کنند؛ کاربران عربی و انگلیسی پرداخت خود را با ارز دیجیتال انجام می‌دهند.",
            "يمكن لمستخدمي الفارسية الدفع عبر البوابة البنكية أو العملات الرقمية؛ بينما يدفع مستخدمو العربية والإنجليزية بالعملات الرقمية.",
            "Persian users can pay via the Iranian bank gateway or crypto; Arabic and English users pay via crypto wallets.",
          )}
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-sm text-fg">
                {pickLang(
                  lang,
                  "درگاه بانکی ریالی (ویژه کاربران فارسی)",
                  "البوابة البنكية بالتومان (لمستخدمي الفارسية)",
                  "Iranian Bank Gateway (Persian Users)",
                )}
              </strong>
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
                {pickLang(lang, "فعال", "مفعّل", "Enabled")}
              </label>
            </div>
            <label className="flex flex-col gap-1">
              {pickLang(lang, "نام درگاه نمایشی", "اسم البوابة المعروض", "Display Gateway Name")}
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
              {pickLang(lang, "توضیح / شناسه مرچنت", "ملاحظة / معرّف التاجر", "Merchant Hint / Description")}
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
              <strong className="text-sm text-fg">
                {pickLang(
                  lang,
                  "کیف پول ارز دیجیتال (فارسی، عربی و انگلیسی)",
                  "محفظة العملات الرقمية (الفارسية، العربية والإنجليزية)",
                  "Crypto Wallets (Persian, Arabic & English)",
                )}
              </strong>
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
                {pickLang(lang, "فعال", "مفعّل", "Enabled")}
              </label>
            </div>
            <label className="flex flex-col gap-1">
              {pickLang(lang, "آدرس USDT (TRC20)", "عنوان USDT (TRC20)", "USDT (TRC20) Address")}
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
              {pickLang(lang, "آدرس TON", "عنوان TON", "TON Address")}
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
                pickLang(
                  lang,
                  "تنظیمات درگاه بانکی و ارز دیجیتال با موفقیت ذخیره شد.",
                  "تم حفظ إعدادات البوابة البنكية والعملات الرقمية بنجاح.",
                  "Bank and crypto payment settings saved.",
                ),
              )
            }
          >
            <Icon name="check" size={14} />
            {pickLang(lang, "ذخیره تنظیمات پرداخت", "حفظ إعدادات الدفع", "Save Payment Settings")}
          </button>
        </div>
      </section>

      {/* 3. Pending Crypto Orders Approval Queue */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-fg">
          {pickLang(
            lang,
            `صف تأیید پرداخت‌های ارز دیجیتال (${formatLocalizedNumber(pendingCryptoCount, lang)} در انتظار)`,
            `طابور اعتماد مدفوعات العملات الرقمية (${formatLocalizedNumber(pendingCryptoCount, lang)} قيد الانتظار)`,
            `Crypto Payment Approval Queue (${formatLocalizedNumber(pendingCryptoCount, lang)} pending)`,
          )}
        </h2>
        {cfg.cryptoOrders.length === 0 ? (
          <p className="mt-3 rounded-xl bg-surface-2 p-4 text-center text-xs text-muted">
            {pickLang(
              lang,
              "هنوز تراکنش ارز دیجیتالی ثبت نشده است.",
              "لم تُسجّل أي معاملات عملات رقمية بعد.",
              "No crypto transactions submitted yet.",
            )}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="pb-2 text-start">{pickLang(lang, "کاربر", "المستخدم", "User")}</th>
                  <th className="pb-2 text-start">{pickLang(lang, "بابت", "مقابل", "Item")}</th>
                  <th className="pb-2 text-start">{pickLang(lang, "مبلغ", "المبلغ", "Amount")}</th>
                  <th className="pb-2 text-start">
                    {pickLang(lang, "شبکه / TX Hash", "الشبكة / TX Hash", "Network / TX Hash")}
                  </th>
                  <th className="pb-2 text-start">
                    {pickLang(lang, "وضعیت / اقدام", "الحالة / الإجراء", "Status / Action")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cfg.cryptoOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2.5 font-mono text-[11px]" dir="ltr">
                      {o.userEmail}
                    </td>
                    <td className="py-2.5 font-bold">
                      {o.kind === "plan"
                        ? pickLang(
                            lang,
                            `طرح ${o.plan ? localizedPlanMeta(o.plan, lang).name : ""}`,
                            `باقة ${o.plan ? localizedPlanMeta(o.plan, lang).name : ""}`,
                            `${o.plan ? localizedPlanMeta(o.plan, lang).name : ""} Plan`,
                          )
                        : pickLang(
                            lang,
                            `+${formatLocalizedNumber(o.tokens ?? 0, lang)} توکن`,
                            `+${formatLocalizedNumber(o.tokens ?? 0, lang)} رمز`,
                            `+${formatLocalizedNumber(o.tokens ?? 0, lang)} tokens`,
                          )}
                    </td>
                    <td className="py-2.5">{formatLocalizedUsd(o.amountUsd, lang)}</td>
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
                                pickLang(
                                  lang,
                                  "تراکنش تأیید و سهمیه/طرح کاربر فعال شد.",
                                  "تم اعتماد المعاملة وتفعيل باقة/حصة المستخدم.",
                                  "Transaction approved and user plan/quota activated.",
                                ),
                              )
                            }
                          >
                            {pickLang(lang, "تأیید و فعال‌سازی", "اعتماد وتفعيل", "Approve & Activate")}
                          </button>
                          <button
                            type="button"
                            className="btn-danger btn-sm !min-h-7 !px-2 !text-[11px]"
                            disabled={saving}
                            onClick={() =>
                              void submitUpdate(
                                { action: "review_crypto_order", orderId: o.id, decision: "rejected" },
                                pickLang(lang, "تراکنش رد شد.", "تم رفض المعاملة.", "Transaction rejected."),
                              )
                            }
                          >
                            {pickLang(lang, "رد", "رفض", "Reject")}
                          </button>
                        </div>
                      ) : (
                        <span className={`badge ${o.status === "approved" ? "badge-success" : "badge-danger"}`}>
                          {o.status === "approved"
                            ? pickLang(lang, "تأییدشده", "معتمد", "Approved")
                            : pickLang(lang, "ردشده", "مرفوض", "Rejected")}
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
