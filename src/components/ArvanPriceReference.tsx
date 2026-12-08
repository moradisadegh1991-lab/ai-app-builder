import { arvanReference, arvanRoleRecommendations, estimateReferencePrice } from "@/lib/ai/arvan-reference";
import { agentRoleLabel, formatLocalizedNumber, formatLocalizedToman, pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";

const ARVAN_ROLE_KEY_MAP: Record<string, string> = {
  "معمار محصول": "architect",
  "طراح UI/UX": "designer",
  "توسعه‌دهنده رابط کاربری": "frontend",
  "توسعه‌دهنده سرور": "backend",
  "ارزیاب کیفیت": "reviewer",
  "متخصص رفع خطا": "debugger",
};

export async function ArvanPriceReference() {
  const lang = await getServerLanguage();

  return (
    <section className="panel mt-6 p-6" aria-labelledby="arvan-prices-title">
      <h2 id="arvan-prices-title" className="text-lg font-bold">
        {pickLang(
          lang,
          "مدل‌ها و قیمت مرجع آروان",
          "النماذج والأسعار المرجعية لـ Arvan",
          "Arvan Reference Models & Pricing",
        )}
      </h2>
      <p className="mt-2 text-sm leading-7 text-muted">
        {pickLang(
          lang,
          `فهرست عمومی در تاریخ ${arvanReference.retrievedAt} دریافت شده است؛ تعرفه‌ها ممکن است تغییر کنند. نام‌های جدول نمایشی‌اند؛ دو شناسه اعلام‌شده شما پیش‌فرض اولیه در حالت آروان هستند. فقط Gemini در درگاه شما آزمایش شده و کیفیت نقش‌ها هنوز باید بررسی شود. اعداد تومان برای هر یک میلیون توکن‌اند.`,
          `تم جلب القائمة العامة بتاريخ ${arvanReference.retrievedAt}؛ وقد تتغير الأسعار. الأسماء في الجدول للعرض فقط، والمعرّفان المحددان هما الإعداد الافتراضي الأولي لوضع Arvan. تم اختبار Gemini فقط عبر بوابتك وينبغي مراجعة جودة كل دور. الأرقام بالتومان لكل مليون رمز.`,
          `Public catalog retrieved on ${arvanReference.retrievedAt}; rates may change. Table names are display labels; your two configured IDs serve as initial Arvan defaults. Only Gemini has been tested on this gateway so role quality should still be evaluated. Figures are in Toman per 1M tokens.`,
        )}
      </p>
      <h3 className="mt-5 font-bold">
        {pickLang(lang, "پیشنهاد اولیه برای هر نقش", "التوصية الأولية لكل دور", "Initial Role Recommendations")}
      </h3>
      <p className="mt-1 text-sm text-muted">
        {pickLang(
          lang,
          "مثال هر مرحله: ۱۰ هزار توکن ورودی و ۳ هزار خروجی، بدون تصویر، گاردریل، تلاش مجدد یا مالیات.",
          "مثال لكل مرحلة: ١٠ آلاف رمز إدخال و٣ آلاف رمز إخراج، دون صور أو فحوصات أو إعادة محاولة أو ضريبة.",
          "Sample step: 10K input tokens and 3K output tokens, excluding images, guardrails, retries, or tax.",
        )}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead>
            <tr>
              <th className="p-2 text-start">{pickLang(lang, "نقش", "الدور", "Role")}</th>
              <th className="p-2 text-start">
                {pickLang(lang, "مدل پیشنهادی", "النموذج المقترح", "Recommended Model")}
              </th>
              <th className="p-2 text-start">
                {pickLang(lang, "هزینه مثال", "التكلفة التقديرية", "Sample Cost")}
              </th>
            </tr>
          </thead>
          <tbody>
            {arvanRoleRecommendations.map((item) => {
              const roleKey = ARVAN_ROLE_KEY_MAP[item.role];
              const roleDisplay = roleKey ? agentRoleLabel(roleKey, lang) : item.role;
              const amount = estimateReferencePrice(item.model, 10000, 3000);
              return (
                <tr key={item.role} className="border-t border-line">
                  <td className="p-2">{roleDisplay}</td>
                  <td className="p-2" dir="ltr">
                    {item.model}
                  </td>
                  <td className="p-2">
                    {amount === null
                      ? pickLang(lang, "نامشخص", "غير محدد", "Unknown")
                      : formatLocalizedToman(amount, lang)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details className="mt-5">
        <summary className="cursor-pointer font-bold">
          {pickLang(
            lang,
            `نمایش فهرست ${formatLocalizedNumber(arvanReference.models.length, lang)} مدل متنی`,
            `عرض قائمة ${formatLocalizedNumber(arvanReference.models.length, lang)} نموذجاً نصياً`,
            `Show list of ${formatLocalizedNumber(arvanReference.models.length, lang)} text models`,
          )}
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead>
              <tr>
                <th className="p-2 text-start">{pickLang(lang, "مدل", "النموذج", "Model")}</th>
                <th className="p-2 text-start">{pickLang(lang, "ورودی", "الإدخال", "Input")}</th>
                <th className="p-2 text-start">{pickLang(lang, "خروجی", "الإخراج", "Output")}</th>
              </tr>
            </thead>
            <tbody>
              {arvanReference.models.map((item) => (
                <tr key={item.name} className="border-t border-line">
                  <td className="p-2" dir="ltr">
                    {item.name}
                  </td>
                  <td className="p-2">{formatLocalizedNumber(item.inputTomanPerMillion, lang)}</td>
                  <td className="p-2">{formatLocalizedNumber(item.outputTomanPerMillion, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <a
        className="mt-4 inline-block text-primary"
        href={arvanReference.source}
        target="_blank"
        rel="noopener noreferrer"
      >
        {pickLang(lang, "بررسی آخرین قیمت‌های آروان", "مراجعة أحدث أسعار Arvan", "View latest Arvan pricing")}
      </a>
    </section>
  );
}
