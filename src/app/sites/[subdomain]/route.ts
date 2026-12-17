import { loadManagedSiteStatus, MANAGED_SITE_SECURITY_HEADERS } from "@/lib/managed-hosting";
import { recordPublicSitePageview } from "@/lib/project-analytics";

const NOT_FOUND_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>صفحه پیدا نشد · Idea2App AI</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f8fafc; color: #0f172a; font-family: Tahoma, system-ui, sans-serif; padding: 24px; }
      .card { max-width: 440px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 28px; text-align: center; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06); }
      h1 { margin: 0 0 10px; font-size: 20px; }
      p { margin: 0; font-size: 14px; line-height: 1.8; color: #475569; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>این ساب‌دامین هنوز منتشر نشده است</h1>
      <p>پروژهٔ مرتبط با این نشانی وجود ندارد یا انتشار آن توسط صاحب پروژه متوقف شده است.</p>
    </main>
  </body>
</html>`;

const EXPIRED_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>نیاز به تمدید استقرار · Idea2App AI</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f8fafc; color: #0f172a; font-family: Tahoma, system-ui, sans-serif; padding: 24px; }
      .card { max-width: 460px; width: 100%; background: #ffffff; border: 1px solid #fde68a; border-radius: 18px; padding: 28px; text-align: center; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06); }
      h1 { margin: 0 0 10px; font-size: 20px; color: #92400e; }
      p { margin: 0; font-size: 14px; line-height: 1.8; color: #475569; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>دورهٔ استقرار این زیردامنه به پایان رسیده است</h1>
      <p>برای فعال‌سازی مجدد وب‌سایت، صاحب پروژه می‌تواند از بخش «تحویل و استقرار» در پنل Idea2App AI دورهٔ میزبانی را تمدید کند.</p>
    </main>
  </body>
</html>`;

/** Public zero-auth renderer for projects published on `*.idea2app.ir` (and `/sites/[subdomain]`). */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ subdomain: string }> },
) {
  const { subdomain } = await ctx.params;
  const result = await loadManagedSiteStatus(subdomain);

  if (result.status === "expired") {
    return new Response(EXPIRED_HTML, {
      status: 402,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (result.status !== "live") {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }

  await recordPublicSitePageview(result.site.projectId, request);

  return new Response(result.site.html, {
    status: 200,
    headers: MANAGED_SITE_SECURITY_HEADERS,
  });
}
