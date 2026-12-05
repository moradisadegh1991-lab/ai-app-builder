import { loadLiveSiteByCustomDomain } from "@/lib/custom-domains";
import { MANAGED_SITE_SECURITY_HEADERS } from "@/lib/managed-hosting";
import { recordPublicSitePageview } from "@/lib/project-analytics";

const NOT_FOUND_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>دامنه متصل نشده است · Idea2App AI</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f8fafc; color: #0f172a; font-family: Tahoma, system-ui, sans-serif; padding: 24px; }
      .card { max-width: 440px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 28px; text-align: center; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06); }
      h1 { margin: 0 0 10px; font-size: 20px; }
      p { margin: 0; font-size: 14px; line-height: 1.8; color: #475569; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>این دامنه هنوز به سایت فعالی متصل نشده است</h1>
      <p>مالکیت DNS این دامنه هنوز تأیید نشده یا انتشار پروژه توسط صاحب سایت متوقف شده است.</p>
    </main>
  </body>
</html>`;

/** Public zero-auth renderer for verified custom `.ir` / `.com` domains rewritten by `src/proxy.ts`. */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ domain: string }> },
) {
  const { domain } = await ctx.params;
  const resolved = await loadLiveSiteByCustomDomain(domain);

  if (!resolved) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }

  await recordPublicSitePageview(resolved.site.projectId, request, resolved.customDomain.domain);

  return new Response(resolved.site.html, {
    status: 200,
    headers: MANAGED_SITE_SECURITY_HEADERS,
  });
}
