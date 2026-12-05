/**
 * Pure, runtime-agnostic subdomain normalization, validation, and host-matching utilities
 * for Managed Instant Subdomain Publishing (`*.idea2app.ir`).
 * Safe to import from `src/proxy.ts`, client components, and server routes.
 */

export const DEFAULT_MANAGED_DOMAIN = "idea2app.ir";

export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "api",
  "app",
  "admin",
  "auth",
  "login",
  "dashboard",
  "billing",
  "support",
  "docs",
  "status",
  "mail",
  "smtp",
  "imap",
  "ftp",
  "cdn",
  "static",
  "assets",
  "media",
  "dev",
  "staging",
  "preview",
  "sites",
  "domain",
  "showcase",
  "idea2app",
  "root",
  "localhost",
  "ns1",
  "ns2",
]);

const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/;

export function managedHostingDomain(): string {
  const raw = (process.env.NEXT_PUBLIC_MANAGED_DOMAIN ?? process.env.MANAGED_HOSTING_DOMAIN ?? DEFAULT_MANAGED_DOMAIN)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^\.+|\.+$/g, "");
  return raw || DEFAULT_MANAGED_DOMAIN;
}

/** Sanitizes a candidate slug or user input into a valid DNS label format (3–40 chars). */
export function normalizeSubdomain(input: string): string {
  return input
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export function validateSubdomain(raw: string): { ok: true; subdomain: string } | { ok: false; error: string } {
  const subdomain = normalizeSubdomain(raw);
  if (subdomain.length < 3) {
    return { ok: false, error: "نام ساب‌دامین باید حداقل ۳ کاراکتر انگلیسی (حروف یا عدد) باشد." };
  }
  if (subdomain.length > 40 || !SUBDOMAIN_PATTERN.test(subdomain)) {
    return {
      ok: false,
      error: "نام ساب‌دامین فقط می‌تواند شامل حروف کوچک انگلیسی، عدد و خط تیره (-) باشد و با خط تیره شروع یا تمام نشود.",
    };
  }
  if (RESERVED_SUBDOMAINS.has(subdomain)) {
    return { ok: false, error: `نام «${subdomain}» رزرو شده است؛ نام دیگری انتخاب کنید.` };
  }
  return { ok: true, subdomain };
}

/** Builds the canonical HTTPS subdomain URL (`https://<subdomain>.idea2app.ir`) and always-available path URL (`/sites/<subdomain>`). */
export function managedPublishUrls(subdomain: string, domain = managedHostingDomain()) {
  return {
    url: `https://${subdomain}.${domain}`,
    previewPath: `/sites/${subdomain}`,
    domain,
  };
}

/**
 * Extracts a published project subdomain from an incoming HTTP `Host` header when it matches
 * `<subdomain>.<MANAGED_HOSTING_DOMAIN>` and is not a reserved platform hostname.
 */
export function extractSubdomainFromHost(hostHeader: string | null | undefined, baseDomain = managedHostingDomain()): string | null {
  if (!hostHeader) return null;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  const suffix = `.${baseDomain.toLowerCase()}`;
  if (!host.endsWith(suffix)) return null;

  const candidate = host.slice(0, -suffix.length);
  // Single-level subdomain only (no nested dots) and never reserved platform hosts.
  if (!candidate || candidate.includes(".")) return null;
  const check = validateSubdomain(candidate);
  return check.ok ? check.subdomain : null;
}
