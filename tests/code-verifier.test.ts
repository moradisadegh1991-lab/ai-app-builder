import { describe, expect, it } from "vitest";
import { appSpecSchema } from "@/lib/spec";
import { templateLockedPaths } from "@/lib/templates";
import { autoHealGeneratedCode, healAndVerifyProject, repairMissingFrontendClosingBrace } from "@/lib/agents/verifier";

const offlineSpec = appSpecSchema.parse({
  appName: "دفترچه هزینه",
  summary: "مدیریت هزینه‌های روزانه",
  language: "fa",
  screens: [{ name: "خانه", purpose: "نمایش هزینه‌ها", elements: ["ثبت هزینه"] }],
  features: ["ثبت هزینه", "گزارش ماهانه"],
  dataModel: [{ entity: "Expense", fields: [{ name: "title", type: "string" }, { name: "amount", type: "number" }] }],
  needsBackend: false,
  primaryColor: "#087a63",
});

const fullstackSpec = appSpecSchema.parse({
  ...offlineSpec,
  needsBackend: true,
});

describe("deterministic auto-healer and TypeScript compiler verifier", () => {
  it.each([
    "const options = { theme: 'dark'",
    "export default function App() { return <main>حکم</div>;",
    "export default function App() { if (ready) { return <main>حکم</main>;",
  ])("rejects ambiguous or incomplete frontend source unchanged", (content) => {
    const file = { path: "src/App.tsx", content };
    expect(repairMissingFrontendClosingBrace(file)).toBe(file);
  });

  it("auto-heals @/ aliases, missing allowed libraries, BrowserRouter, and misplaced App.tsx", () => {
    const locked = new Set(templateLockedPaths("capacitor", "expenses", offlineSpec, []));
    const result = healAndVerifyProject({
      template: "capacitor",
      slug: "expenses",
      spec: offlineSpec,
      aiFiles: [
        {
          path: "App.tsx",
          content: `import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Home } from "lucide-react";
import { formatToman } from "@/lib/fa";
import Card from "@/components/Card";
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<div><Home /><Card label={formatToman(12000)} /></div>} />
      </Routes>
    </BrowserRouter>
  );
}`,
        },
        {
          path: "src/components/Card.tsx",
          content: `export default function Card({ label }: { label: string }) { return <span>{label}</span>; }`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("passed");
    expect(result.libraries).toEqual(expect.arrayContaining(["react-router-dom", "lucide-react"]));
    const appFile = result.aiFiles.find((f) => f.path === "src/App.tsx");
    expect(appFile).toBeDefined();
    expect(appFile!.content).toContain("HashRouter");
    expect(appFile!.content).not.toContain("BrowserRouter");
    expect(appFile!.content).toContain("./lib/fa");
    expect(appFile!.content).toContain("./components/Card");
    expect(appFile!.content).not.toContain("@/");
    const pkg = JSON.parse(result.rendered!.files.find((f) => f.path === "package.json")!.content);
    expect(pkg.dependencies["lucide-react"]).toBeDefined();
    expect(pkg.dependencies["react-router-dom"]).toBeDefined();
  });

  it("auto-heals double /api prefix in server/app.ts, non-idempotent DDL, and missing db/schema.sql", () => {
    const locked = new Set(templateLockedPaths("web", "shop", fullstackSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "shop",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `import { apiFetch } from "./lib/api";
export default function App() {
  void apiFetch("/api/expenses");
  return <main>فروشگاه</main>;
}`,
        },
        {
          path: "server/app.ts",
          content: `import { createApi } from "./base";
import { sql } from "./db";
import { z } from "zod";
export const app = createApi();
const schema = z.object({ title: z.string() });
app.get("/api/expenses", async (c) => c.json(await sql\`SELECT * FROM expense\`));
app.post("/api/expenses", async (c) => {
  const body = schema.parse(await c.req.json());
  return c.json(body, 201);
});`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("passed");
    expect(result.libraries).toContain("zod");
    const serverFile = result.aiFiles.find((f) => f.path === "server/app.ts")!;
    expect(serverFile.content).toContain('app.get("/expenses"');
    expect(serverFile.content).toContain('app.post("/expenses"');
    expect(serverFile.content).not.toContain('"/api/expenses"');
    const sqlFile = result.aiFiles.find((f) => f.path === "db/schema.sql")!;
    expect(sqlFile.content).toContain("CREATE TABLE IF NOT EXISTS expense");
  });

  it("adds IF NOT EXISTS to bare CREATE TABLE and CREATE INDEX statements in db/schema.sql", () => {
    const healed = autoHealGeneratedCode({
      template: "web",
      spec: fullstackSpec,
      aiFiles: [
        { path: "src/App.tsx", content: "export default function App() { return null; }" },
        { path: "server/app.ts", content: "export const app = {};" },
        { path: "db/schema.sql", content: "CREATE TABLE items (id serial primary key);\nCREATE UNIQUE INDEX idx_items ON items(id);" },
      ],
      libraries: [],
      lockedPaths: new Set(),
    });
    const ddl = healed.aiFiles.find((f) => f.path === "db/schema.sql")!.content;
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS items");
    expect(ddl).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_items");
  });

  it("catches real TypeScript/JSX syntax errors with exact line info", () => {
    const locked = new Set(templateLockedPaths("web", "broken", offlineSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "broken",
      spec: offlineSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `export default function App() {\n  return <div><span>broken</div>;\n}`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("failed");
    expect(result.issues.some((i) => i.category === "syntax" && i.file === "src/App.tsx")).toBe(true);
    expect(result.verification.checks.find((c) => c.name === "typecheck")?.status).toBe("failed");
  });

  it("catches missing relative imports and disallowed external packages", () => {
    const locked = new Set(templateLockedPaths("web", "bad-imports", offlineSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "bad-imports",
      spec: offlineSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `import axios from "axios";
import Ghost from "./components/Ghost";
export default function App() { void axios; return <Ghost />; }`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("failed");
    expect(result.issues.some((i) => i.category === "packages" && i.message.includes("axios"))).toBe(true);
    expect(result.issues.some((i) => i.category === "imports" && i.message.includes("./components/Ghost"))).toBe(true);
  });

  it("catches missing default export in App.tsx and missing app export in server/app.ts", () => {
    const locked = new Set(templateLockedPaths("web", "no-exports", fullstackSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "no-exports",
      spec: fullstackSpec,
      aiFiles: [
        { path: "src/App.tsx", content: "export function App() { return <div />; }" },
        { path: "server/app.ts", content: "const server = {}; export default server;" },
        { path: "db/schema.sql", content: "CREATE TABLE IF NOT EXISTS t (id int);" },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("failed");
    expect(result.issues.some((i) => i.category === "entry" && i.file === "src/App.tsx")).toBe(true);
    expect(result.issues.some((i) => i.category === "backend" && i.file === "server/app.ts")).toBe(true);
  });

  it("catches frontend-backend API path mismatches", () => {
    const locked = new Set(templateLockedPaths("web", "mismatch", fullstackSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "mismatch",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `import { apiFetch } from "./lib/api";
export default function App() {
  void apiFetch("/api/invoices");
  return <main>فاکتور</main>;
}`,
        },
        {
          path: "server/app.ts",
          content: `import { createApi } from "./base";
export const app = createApi();
app.get("/orders", (c) => c.json([]));`,
        },
        { path: "db/schema.sql", content: "CREATE TABLE IF NOT EXISTS orders (id serial primary key);" },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("failed");
    expect(result.verification.checks.find((c) => c.name === "api-alignment")?.status).toBe("failed");
  });

  it("rescues Expo src/App.tsx by creating root App.tsx re-export and blocks CSS imports", () => {
    const locked = new Set(templateLockedPaths("expo", "native", offlineSpec, []));
    const clean = healAndVerifyProject({
      template: "expo",
      slug: "native",
      spec: offlineSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `import { View, Text } from "react-native";\nexport default function App() { return <View><Text>سلام</Text></View>; }`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });
    expect(clean.verification.status).toBe("passed");
    expect(clean.aiFiles.some((f) => f.path === "App.tsx")).toBe(true);

    const withCss = healAndVerifyProject({
      template: "expo",
      slug: "native-css",
      spec: offlineSpec,
      aiFiles: [
        { path: "App.tsx", content: `import "./styles.css";\nexport default function App() { return null; }` },
        { path: "src/styles.css", content: "body {}" },
      ],
      libraries: [],
      lockedPaths: locked,
    });
    expect(withCss.verification.status).toBe("failed");
    expect(withCss.issues.some((i) => i.category === "template")).toBe(true);
  });

  it("blocks unsafe sql.unsafe, eval/new Function, and hardcoded secrets in generated code", () => {
    const locked = new Set(templateLockedPaths("web", "sec", fullstackSpec, []));
    const unsafe = healAndVerifyProject({
      template: "web",
      slug: "sec",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `const k = "ghp_1234567890abcdefghij123456";\nexport default function App() { const fn = new Function("return 1"); return <div>{String(fn())}{k}</div>; }`,
        },
        {
          path: "server/app.ts",
          content: `import { createApi } from "./base";\nimport { sql } from "./db";\nexport const app = createApi();\napp.get("/x", async (c) => c.json(await sql.unsafe("SELECT 1")));`,
        },
        { path: "db/schema.sql", content: "CREATE TABLE IF NOT EXISTS x (id int);" },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(unsafe.verification.status).toBe("failed");
    expect(unsafe.verification.checks.find((c) => c.name === "security-scan")?.status).toBe("failed");
    expect(unsafe.issues.filter((i) => i.category === "security").length).toBeGreaterThanOrEqual(3);
  });

  it("auto-heals .ts/.tsx relative import extensions and missing React namespace import without invoking debugger", () => {
    const locked = new Set(templateLockedPaths("web", "heal-demo", offlineSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "heal-demo",
      spec: offlineSpec,
      aiFiles: [
        {
          path: "src/types.ts",
          content: `export interface Note { id: string; title: string; }`,
        },
        {
          path: "src/App.tsx",
          content: `import type { Note } from "./types.ts";\nexport default function App() {\n  const onSubmit = (e: React.FormEvent) => { e.preventDefault(); };\n  const item: Note = { id: "1", title: "تست" };\n  return <form onSubmit={onSubmit}><h1>{item.title}</h1></form>;\n}`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("passed");
    const healedApp = result.aiFiles.find((f) => f.path === "src/App.tsx")?.content ?? "";
    expect(healedApp).toContain(`from "./types"`);
    expect(healedApp).not.toContain(`from "./types.ts"`);
    expect(healedApp).toContain(`import React from "react";`);
  });

  it("blocks frontend-backend response-body contract mismatches (!data.success, data.message vs error, missing error code) and passes once aligned", () => {
    const locked = new Set(templateLockedPaths("web", "class-reg", fullstackSpec, []));
    const serverWithoutCode = `import { createApi } from "./base";
export const app = createApi();
app.post("/registrations", async (c) => {
  const full = false;
  if (full) return c.json({ error: "ظرفیت کارگاه تکمیل شده است." }, 409);
  return c.json({ registration: { id: "1" }, remainingCapacity: 0 }, 201);
});`;

    // Case 1: Real mismatch observed in run bc8c9c09 (!data.success and data.message)
    const mismatched = healAndVerifyProject({
      template: "web",
      slug: "class-reg",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `export default function App() {
  async function submit() {
    const response = await fetch("/api/registrations", { method: "POST", body: JSON.stringify({ fullName: "A", phone: "09000000001" }) });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || "خطا");
    }
    return data.registration;
  }
  return <button onClick={() => void submit()}>ثبت‌نام</button>;
}`,
        },
        { path: "server/app.ts", content: serverWithoutCode },
        { path: "db/schema.sql", content: "CREATE TABLE IF NOT EXISTS registrations (id serial primary key);" },
      ],
      libraries: [],
      lockedPaths: locked,
      checkResponseContracts: true,
    });

    expect(mismatched.verification.status).toBe("failed");
    expect(mismatched.verification.checks.find((c) => c.name === "api-alignment")?.status).toBe("failed");
    expect(mismatched.issues.some((i) => i.message.includes("success"))).toBe(true);
    expect(mismatched.issues.some((i) => i.message.includes("message"))).toBe(true);

    // Case 2: Frontend expects data.code === "CLASS_FULL" on 409, but server only returns { error }
    const missingErrorCode = healAndVerifyProject({
      template: "web",
      slug: "class-reg",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `export default function App() {
  async function submit() {
    const response = await fetch("/api/registrations", { method: "POST", body: JSON.stringify({ fullName: "A", phone: "09000000001" }) });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 409 && data.code === "CLASS_FULL") throw new Error("ظرفیت تکمیل شد");
      throw new Error(data.error || "خطا");
    }
    return data.registration;
  }
  return <button onClick={() => void submit()}>ثبت‌نام</button>;
}`,
        },
        { path: "server/app.ts", content: serverWithoutCode },
        { path: "db/schema.sql", content: "CREATE TABLE IF NOT EXISTS registrations (id serial primary key);" },
      ],
      libraries: [],
      lockedPaths: locked,
      checkResponseContracts: true,
    });

    expect(missingErrorCode.verification.status).toBe("failed");
    expect(missingErrorCode.verification.checks.find((c) => c.name === "api-alignment")?.status).toBe("failed");
    expect(missingErrorCode.issues.some((i) => i.message.includes("code"))).toBe(true);

    // Case 3: Aligned server & frontend contract passes api-alignment cleanly
    const aligned = healAndVerifyProject({
      template: "web",
      slug: "class-reg",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `export default function App() {
  async function submit() {
    const response = await fetch("/api/registrations", { method: "POST", body: JSON.stringify({ fullName: "A", phone: "09000000001" }) });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 409 && data.code === "CLASS_FULL") throw new Error("ظرفیت کارگاه تکمیل شده است.");
      throw new Error(data.error || "خطا");
    }
    return data.registration;
  }
  return <button onClick={() => void submit()}>ثبت‌نام</button>;
}`,
        },
        {
          path: "server/app.ts",
          content: `import { createApi } from "./base";
export const app = createApi();
app.post("/registrations", async (c) => {
  const full = false;
  if (full) return c.json({ code: "CLASS_FULL", error: "ظرفیت کارگاه تکمیل شده است." }, 409);
  return c.json({ registration: { id: "1" }, remainingCapacity: 0 }, 201);
});`,
        },
        { path: "db/schema.sql", content: "CREATE TABLE IF NOT EXISTS registrations (id serial primary key);" },
      ],
      libraries: [],
      lockedPaths: locked,
      checkResponseContracts: true,
    });

    expect(aligned.verification.status).toBe("passed");
    expect(aligned.verification.checks.find((c) => c.name === "api-alignment")?.status).toBe("passed");
  });
});
