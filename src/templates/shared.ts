export function buildTemplateBaseFiles(opts: {
  slug: string;
  titleFa: string;
  descriptionFa: string;
}): Record<string, string> {
  const pkg = {
    name: `idea2app-${opts.slug}`,
    private: true,
    version: "1.0.0",
    type: "module",
    scripts: {
      dev: "vite",
      build: "tsc --noEmit && vite build",
      preview: "vite preview",
    },
    dependencies: {
      react: "^19.0.0",
      "react-dom": "^19.0.0",
    },
    devDependencies: {
      "@types/react": "^19.0.0",
      "@types/react-dom": "^19.0.0",
      typescript: "^5.7.2",
      vite: "^6.0.0",
    },
  };

  const tsconfig = {
    compilerOptions: {
      target: "ES2022",
      useDefineForClassFields: true,
      lib: ["ES2022", "DOM", "DOM.Iterable"],
      module: "ESNext",
      skipLibCheck: true,
      moduleResolution: "bundler",
      allowImportingTsExtensions: true,
      isolatedModules: true,
      moduleDetection: "force",
      noEmit: true,
      jsx: "react-jsx",
      strict: true,
    },
    include: ["src"],
  };

  return {
    "package.json": `${JSON.stringify(pkg, null, 2)}\n`,
    "tsconfig.json": `${JSON.stringify(tsconfig, null, 2)}\n`,
    "vite.config.ts": `import { defineConfig } from "vite";

export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
});
`,
    "index.html": `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${opts.descriptionFa}" />
    <title>${opts.titleFa}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap"
      rel="stylesheet"
    />
    <script src="https://cdn.tailwindcss.com"></script>
  </head>
  <body class="bg-slate-950 text-slate-100 antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    "src/index.css": `:root {
  font-family: "Vazirmatn", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  direction: rtl;
}

html,
body {
  margin: 0;
  padding: 0;
  min-height: 100%;
  font-family: "Vazirmatn", system-ui, sans-serif;
}
`,
    "src/utils/persian.ts": `const FA_NUMBERS = new Intl.NumberFormat("fa-IR");

export function formatToman(amount: number): string {
  return \`\${FA_NUMBERS.format(Math.max(0, Math.round(amount)))} تومان\`;
}

export function formatPersianNumber(value: number): string {
  return FA_NUMBERS.format(value);
}

export function formatShamsiDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function formatShamsiWeekday(date: Date): string {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(date);
}

export function upcomingShamsiDays(count = 7): Array<{ iso: string; label: string; weekday: string }> {
  const days: Array<{ iso: string; label: string; weekday: string }> = [];
  const base = new Date();
  for (let i = 0; i < count; i += 1) {
    const next = new Date(base.getTime() + i * 24 * 60 * 60 * 1000);
    days.push({
      iso: next.toISOString().slice(0, 10),
      label: formatShamsiDate(next),
      weekday: formatShamsiWeekday(next),
    });
  }
  return days;
}

export function isValidIranMobile(input: string): boolean {
  const digits = input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/\\D/g, "");
  return /^09\\d{9}$/.test(digits);
}
`,
    "src/main.tsx": `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
`,
  };
}
