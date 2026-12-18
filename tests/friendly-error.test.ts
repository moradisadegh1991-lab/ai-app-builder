import { afterEach, describe, expect, it, vi } from "vitest";
import { friendlyError } from "../src/components/friendly-error";
import { api } from "../src/components/api";

afterEach(() => vi.unstubAllGlobals());

describe("user-facing errors", () => {
  it("offers the correct next step for credit and session issues", () => {
    expect(friendlyError('AI provider error 402: {"secret":"raw"}')).toContain("اعتبار");
    expect(friendlyError("401 Unauthorized")).toContain("وارد حساب");
  });
  it("separates Arvan and upstream gateway 429s from internal quota exhaustion", () => {
    const arvan429 = friendlyError("محدودیت نرخ درخواست سرویس هوش مصنوعی پلتفرم فعال شده است.");
    expect(arvan429).toContain("سرویس هوشمند پلتفرم");
    expect(arvan429).toContain("خارج از سهمیهٔ داخلی");

    const upstream429 = friendlyError("AI provider error 429: rate limit exceeded");
    expect(upstream429).toContain("بالادست");
    expect(upstream429).toContain("خارج از سهمیهٔ داخلی");

    const arvanCredit = friendlyError("اعتبار درگاه هوش مصنوعی آروان کافی نیست.");
    expect(arvanCredit).toContain("اعتبار سرویس هوشمند پلتفرم");

    const invalidModel = friendlyError("AI provider error 404: model not found");
    expect(invalidModel).toContain("مدل هوش مصنوعی انتخاب‌شده");
    expect(invalidModel).toContain("خارج از سهمیهٔ داخلی");

    const internalQuota = friendlyError("بودجهٔ باقی‌مانده کافی نیست یا مصرف قبلی نیاز به بررسی دارد.");
    expect(internalQuota).toContain("سهمیهٔ داخلی");

    const arvan502 = friendlyError("سرویس هوش مصنوعی پلتفرم با خطای موقت HTTP 502 پاسخ داد. شناسهٔ درخواست: req-502");
    expect(arvan502).toContain("سرویس هوشمند پلتفرم");
    expect(arvan502).toContain("خارج از سهمیهٔ داخلی");
    expect(arvan502).not.toMatch(/<html|nginx/i);

    const raw502 = friendlyError("AI provider error 502: <html><title>502 Bad Gateway</title><body>nginx</body></html>");
    expect(raw502).toContain("خارج از سهمیهٔ داخلی");
    expect(raw502).not.toMatch(/<html|nginx/i);
  });
  it("distinguishes upstream unavailability, timeouts, truncated output and invalid frontend code", () => {
    expect(friendlyError("AI provider error 424: hidden body")).toContain("سرویس هوشمند پلتفرم موقتاً");
    expect(friendlyError("TimeoutError: The operation was aborted due to timeout")).toContain("مهلت مقرر");
    expect(friendlyError("CompletionTruncatedError: پاسخ مدل به سقف خروجی رسید")).toContain("سقف خروجی");
    const invalid = friendlyError("اعتبارسنجی فرانت‌اند ناموفق بود: private/path.ts");
    expect(invalid).toContain("TypeScript");
    expect(invalid).not.toContain("private/path.ts");
  });
  it("translates workflow and setup errors into plain non-technical guidance", () => {
    expect(friendlyError("حساب GitHub متصل نیست.")).toContain("GitHub");
    expect(friendlyError("پس از دو دور اصلاح، بررسی کیفیت هنوز موفق نیست")).toContain("چند قدم کوچک‌تر");
    expect(friendlyError("ابتدا نیازمندی‌ها را تأیید کنید.")).toContain("نقشهٔ اولیه");
    expect(friendlyError("ایده را کمی کامل‌تر توضیح دهید.")).toBe("ایده را کمی کامل‌تر توضیح دهید.");
    expect(friendlyError("طرح «رایگان» حداکثر ۲ پروژه دارد.")).toBe("طرح «رایگان» حداکثر ۲ پروژه دارد.");
  });
  it("does not expose raw stack traces or model output", () => {
    expect(friendlyError("Error: package.json internal token SECRET")).not.toMatch(/package|SECRET|Error/);
  });
  it("converts provider and network failures into safe user-facing messages", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "AI provider error 402: private details" }), { status: 402 })));
    await expect(api("/test")).rejects.toThrow("اعتبار سرویس هوش مصنوعی");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("secret internal network exception")));
    await expect(api("/test")).rejects.not.toThrow("secret internal");
  });
});
