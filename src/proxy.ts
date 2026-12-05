import { NextResponse, type NextRequest } from "next/server";
import { extractCustomDomainFromHost } from "./lib/custom-domains-shared";
import { extractSubdomainFromHost } from "./lib/managed-hosting-domain";

/**
 * Next.js 16 Proxy for Managed Subdomain Hosting (`*.idea2app.ir`) and
 * Verified Custom Domains (`.ir` / `.com`):
 * 1. Incoming `<subdomain>.idea2app.ir` -> rewrites to `/sites/<subdomain>`.
 * 2. Incoming external custom domain -> rewrites to `/sites/_domain/<domain>`.
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const subdomain = extractSubdomainFromHost(host);
  if (subdomain) {
    const url = request.nextUrl.clone();
    if (url.pathname === `/sites/${subdomain}`) {
      return NextResponse.next();
    }
    url.pathname = `/sites/${subdomain}`;
    return NextResponse.rewrite(url);
  }

  const customDomain = extractCustomDomainFromHost(host);
  if (customDomain) {
    const url = request.nextUrl.clone();
    if (url.pathname === `/sites/domain/${customDomain}`) {
      return NextResponse.next();
    }
    url.pathname = `/sites/domain/${customDomain}`;
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
