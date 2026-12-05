import { NextResponse, type NextRequest } from "next/server";
import { extractSubdomainFromHost } from "./lib/managed-hosting-domain";

/**
 * Next.js 16 Proxy for Managed Subdomain Hosting (`*.idea2app.ir`):
 * Rewrites incoming requests on `<subdomain>.idea2app.ir` to the internal public
 * site renderer `/sites/<subdomain>` so published projects serve immediately over HTTPS.
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const subdomain = extractSubdomainFromHost(host);
  if (!subdomain) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  // Avoid double-rewriting if already targeting /sites/<subdomain>
  if (url.pathname === `/sites/${subdomain}`) {
    return NextResponse.next();
  }

  url.pathname = `/sites/${subdomain}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
