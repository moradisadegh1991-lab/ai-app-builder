import { chromium } from "playwright-core";

// Docker: separate container. Vercel Sandbox: separate Linux user with private
// files. Generated code cannot write this runner or its stdout report.
const journeys = JSON.parse(process.env.JOURNEYS ?? "[]");
// .app is HSTS-preloaded in Chromium. A reserved .test hostname keeps the isolated
// HTTP preview from being silently upgraded to HTTPS.
const baseUrl = (process.env.SANDBOX_BASE_URL ?? "http://preview.test:4173").replace(/\/$/, "");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", `--unsafely-treat-insecure-origin-as-secure=${baseUrl}`],
});
const checks = [];
const screenshots = [];
async function clickJourneyTarget(page, step) {
  let targets = page.getByRole(step.role, { name: step.name, exact: true }).filter({ visible: true });
  let fuzzy = false;
  if (!step.exact && (await targets.count()) === 0) {
    // Allow icons, badges or punctuation around the core label (e.g. "+ افزودن" matching "افزودن").
    targets = page.getByRole(step.role, { name: step.name, exact: false }).filter({ visible: true });
    fuzzy = true;
  }
  await targets.first().waitFor({ state: "visible" });
  if (step.role === "link" && (await targets.count()) > 1) {
    const destinations = await targets.evaluateAll((elements) => elements.map((element) => element.href));
    // A navigation link and a hero link may intentionally share a destination.
    // Keep Playwright's strict failure for genuinely different destinations.
    if (destinations[0] && destinations.every((href) => href === destinations[0])) {
      await targets.first().click();
      return;
    }
  }
  if (fuzzy && step.role !== "link" && (await targets.count()) > 1) {
    await targets.first().click();
    return;
  }
  await targets.click();
}
async function fillJourneyField(page, step) {
  const exactLabel = page.getByLabel(step.label, { exact: true }).filter({ visible: true });
  if ((await exactLabel.count()) > 0) {
    await exactLabel.first().fill(step.value);
    return;
  }
  const partialLabel = page.getByLabel(step.label, { exact: false }).filter({ visible: true });
  if ((await partialLabel.count()) > 0) {
    await partialLabel.first().fill(step.value);
    return;
  }
  await page.getByPlaceholder(step.label, { exact: false }).filter({ visible: true }).first().fill(step.value);
}
try {
  for (const [name, width, height] of [
    ["desktop", 1440, 960],
    ["mobile", 390, 844],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      return url.startsWith(`${baseUrl}/`) || /^(data:|blob:)/.test(url) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 500)));
    await page.goto(baseUrl, {
      waitUntil: "networkidle",
      timeout: 30000,
    });
    await page.locator("#root > *").first().waitFor();
    checks.push({
      name: `render-${name}`,
      status: "passed",
      detail: "App mounted in a real browser",
    });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2);
    checks.push({
      name: `layout-${name}`,
      status: overflow ? "failed" : "passed",
      detail: overflow ? "Horizontal overflow" : "No horizontal overflow",
    });
    screenshots.push({
      name,
      mime: "image/png",
      data: (await page.screenshot({ fullPage: false, animations: "disabled" })).toString("base64"),
    });
    for (const journey of journeys) {
      try {
        await page.goto(baseUrl, { waitUntil: "networkidle" });
        for (const step of journey.steps) {
          if (step.action === "click") await clickJourneyTarget(page, step);
          else if (step.action === "fill") await fillJourneyField(page, step);
          else if (step.action === "expectHeading")
            await page.getByRole("heading", { name: step.name, exact: true }).filter({ visible: true }).first().waitFor({ state: "visible" });
          else if (step.action === "expectText")
            await page.getByText(step.text, { exact: false }).filter({ visible: true }).first().waitFor({ state: "visible" });
        }
        checks.push({
          name: `${name}: ${journey.name}`,
          status: "passed",
          detail: "All journey steps passed",
        });
      } catch (e) {
        checks.push({
          name: `${name}: ${journey.name}`,
          status: "failed",
          detail: String(e).slice(0, 1000),
        });
      }
    }
    checks.push({
      name: `runtime-${name}`,
      status: errors.length ? "failed" : "passed",
      detail: errors.join("\n") || "No uncaught browser exceptions",
    });
    await context.close();
  }
} catch (e) {
  checks.push({
    name: "browser",
    status: "failed",
    detail: String(e).slice(0, 1500),
  });
} finally {
  await browser.close();
}
process.stdout.write(JSON.stringify({ checks, screenshots }));
