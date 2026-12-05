import { managedHostingDomain } from "./managed-hosting-domain";

/**
 * Pure, runtime-agnostic custom domain validation, normalization, DNS record generation,
 * and incoming host extraction utilities. Safe to import from `src/proxy.ts`, client components,
 * and server routes.
 */

export const MAX_CUSTOM_DOMAINS_PER_PROJECT = 3;
export const TXT_VERIFY_PREFIX = "_idea2app";

const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_PATTERN = /^[a-z]{2,24}$/;
const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

const FORBIDDEN_TLDS = new Set(["localhost", "local", "internal", "localdomain", "invalid", "test", "example", "lan", "home"]);

export function normalizeCustomDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "");
}

function appUrlHost(appUrl?: string): string | null {
  const value = (appUrl ?? process.env.APP_URL ?? "").trim();
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function validateCustomDomain(
  raw: string,
  baseDomain = managedHostingDomain(),
): { ok: true; domain: string; isApex: boolean } | { ok: false; error: string } {
  const domain = normalizeCustomDomain(raw);
  if (!domain) {
    return { ok: false, error: "لطفاً نام دامنه را وارد کنید (مثلاً myshop.ir یا www.mybrand.com)." };
  }
  if (domain.length > 253) {
    return { ok: false, error: "طول نام دامنه بیش از حد مجاز است." };
  }
  if (IPV4_PATTERN.test(domain) || domain.includes(":") || domain === "localhost") {
    return { ok: false, error: "به‌جای آدرس IP یا localhost، نام دامنه معتبر وارد کنید (مثلاً brand.ir)." };
  }

  const labels = domain.split(".");
  if (labels.length < 2) {
    return { ok: false, error: "دامنه باید دارای پسوند معتبر باشد (مثلاً .ir یا .com)." };
  }

  const tld = labels[labels.length - 1]!;
  if (!TLD_PATTERN.test(tld) || FORBIDDEN_TLDS.has(tld)) {
    return { ok: false, error: `پسوند «.${tld}» برای اتصال دامنهٔ عمومی معتبر نیست.` };
  }

  for (const label of labels) {
    if (!LABEL_PATTERN.test(label)) {
      return {
        ok: false,
        error: "دامنه فقط می‌تواند شامل حروف انگلیسی، عدد، نقطه و خط تیره باشد و با خط تیره شروع یا تمام نشود.",
      };
    }
  }

  const normalizedBase = baseDomain.toLowerCase();
  if (domain === normalizedBase || domain.endsWith(`.${normalizedBase}`)) {
    return {
      ok: false,
      error: `برای ساب‌دامین‌های *.${normalizedBase} از بخش «انتشار فوری ساب‌دامین» استفاده کنید؛ اینجا دامنهٔ اختصاصی خودتان را وارد نمایید.`,
    };
  }

  const platformHost = appUrlHost();
  if (platformHost && domain === platformHost) {
    return { ok: false, error: "امکان اتصال دامنهٔ اصلی پلتفرم به‌عنوان دامنهٔ پروژه وجود ندارد." };
  }

  // Two-label domains (e.g. myshop.ir, brand.com) or common 2nd-level Iranian/country TLDs (co.ir, ac.ir, com.tr) are apex domains.
  const secondLevel = labels.length >= 3 ? `${labels[labels.length - 2]}.${tld}` : "";
  const isCountrySecondLevel = new Set(["co.ir", "ac.ir", "id.ir", "org.ir", "net.ir", "sch.ir", "co.uk", "com.tr"]).has(secondLevel);
  const isApex = labels.length === 2 || (labels.length === 3 && isCountrySecondLevel);

  return { ok: true, domain, isApex };
}

/**
 * Extracts a candidate external custom domain from an incoming HTTP `Host` header.
 * Returns null for localhost, IP addresses, platform hosts (`APP_URL`, `*.vercel.app`, `idea2app.ir` and its subdomains).
 */
export function extractCustomDomainFromHost(
  hostHeader: string | null | undefined,
  options: { baseDomain?: string; appUrl?: string } = {},
): string | null {
  if (!hostHeader) return null;
  const host = normalizeCustomDomain(hostHeader);
  if (!host || IPV4_PATTERN.test(host) || host.includes(":") || host === "localhost") return null;

  const base = (options.baseDomain ?? managedHostingDomain()).toLowerCase();
  if (host === base || host.endsWith(`.${base}`)) return null;
  if (host.endsWith(".vercel.app")) return null;

  const platformHost = appUrlHost(options.appUrl);
  if (platformHost && (host === platformHost || host === `www.${platformHost}`)) return null;

  const check = validateCustomDomain(host, base);
  return check.ok ? check.domain : null;
}

export interface DnsRecordInstruction {
  type: "TXT" | "CNAME" | "A";
  host: string;
  value: string;
  required: boolean;
  purpose: string;
}

/** Builds clear DNS setup instructions for `.ir` and `.com` registrars / DNS panels (ArvanCloud, Cloudflare, etc.). */
export function dnsInstructionsForDomain(
  domain: string,
  verificationToken: string,
  options: {
    subdomain?: string | null;
    cnameTarget?: string;
    serverIp?: string | null;
    baseDomain?: string;
  } = {},
): DnsRecordInstruction[] {
  const baseDomain = options.baseDomain ?? managedHostingDomain();
  const check = validateCustomDomain(domain, baseDomain);
  const isApex = check.ok ? check.isApex : domain.split(".").length === 2;
  const cnameTarget =
    options.cnameTarget?.trim() ||
    (options.subdomain ? `${options.subdomain}.${baseDomain}` : baseDomain);

  const records: DnsRecordInstruction[] = [
    {
      type: "TXT",
      host: `${TXT_VERIFY_PREFIX}.${domain}`,
      value: verificationToken,
      required: true,
      purpose: "تأیید مالکیت دامنه (الزامی)",
    },
  ];

  if (isApex && options.serverIp?.trim()) {
    records.push({
      type: "A",
      host: "@",
      value: options.serverIp.trim(),
      required: true,
      purpose: "هدایت دامنهٔ ریشه به سرور میزبانی پلتفرم",
    });
  } else {
    records.push({
      type: "CNAME",
      host: isApex ? "@" : domain.split(".")[0]!,
      value: cnameTarget,
      required: true,
      purpose: isApex
        ? "هدایت دامنه (در پنل آروان‌کلود یا کلودفلر به‌صورت CNAME Flattening / ALIAS ثبت شود)"
        : "هدایت ساب‌دامین به میزبانی مدیریت‌شدهٔ پروژه",
    });
  }

  return records;
}
