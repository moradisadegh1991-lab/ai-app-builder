import http from "node:http";
import { once } from "node:events";
import { build } from "esbuild";
import { Hono } from "hono";
import { PGlite } from "@electric-sql/pglite";
import { CLASS_API, CLASS_BACKEND, CLASS_SCHEMA, CLASS_UI } from "../tests/fixtures/class-capacity-demo.ts";
import assert from "node:assert/strict";

const db = new PGlite();
await db.exec(CLASS_SCHEMA);
const sql = Object.assign(
  (parts: TemplateStringsArray, ...values: unknown[]) => {
    const statement = parts.reduce((text, part, index) => text + (index ? "$" + index : "") + part, "");
    return db.query(statement, values).then(result => result.rows);
  },
  {},
);
const compiled = await build({
  stdin: { contents: CLASS_API, loader: "ts", resolveDir: process.cwd() },
  bundle: true, write: false, format: "esm", platform: "node",
  plugins: [{
    name: "private-db-adapter",
    setup(builder) {
      builder.onResolve({ filter: /^\.\/(base|db|enrollment)$/ }, args => ({ path: args.path, namespace: "demo" }));
      builder.onLoad({ filter: /.*/, namespace: "demo" }, args => ({
        contents: args.path === "./base" ? 'export const createApi = globalThis.__classPreview.createApi;'
          : args.path === "./db" ? 'export const sql = globalThis.__classPreview.sql;'
          : CLASS_BACKEND, loader: "ts",
      }));
    },
  }],
});
globalThis.__classPreview = { createApi: () => new Hono().basePath("/api"), sql };
const { app } = await import("data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].text).toString("base64"));
delete globalThis.__classPreview;

const ui = await build({
  stdin: { contents: 'import React from "react"; import { createRoot } from "react-dom/client"; import App from "./App"; createRoot(document.getElementById("app")).render(React.createElement(App));',
    loader: "tsx", resolveDir: process.cwd() },
  bundle: true, write: false, format: "iife", platform: "browser", jsx: "automatic", minify: true,
  plugins: [{
    name: "sample-origin-api",
    setup(builder) {
      builder.onResolve({ filter: /^\.\/(App|lib\/api)$/ }, args => ({ path: args.path, namespace: "demo" }));
      builder.onLoad({ filter: /.*/, namespace: "demo" }, args => ({
        contents: args.path === "./App" ? CLASS_UI
          : 'export const API_AVAILABLE = true; export async function apiFetch(path, init) { const result = await fetch(path, init); if (!result.ok) throw new Error(String(result.status)); return result.json(); }',
        loader: "tsx", resolveDir: process.cwd(),
      }));
    },
  }],
});
const html = `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ثبت‌نام آزمایشی کلاس</title><style>
*{box-sizing:border-box}body{margin:0;background:#f0f5ff;color:#152446;font:17px/1.65 system-ui,sans-serif}
main{width:min(92%,560px);background:white;border:1px solid #dfe7fa;border-radius:20px;box-shadow:0 12px 35px #0e245014}
h1{font-size:clamp(1.7rem,6vw,2.4rem);line-height:1.28;margin:.25em 0}main>p:first-child{color:#2549b8;font-weight:700}
form{display:grid;gap:14px}label{display:grid;gap:4px}input{width:100%;font:inherit;padding:.6em;border:1px solid #aebfe4;border-radius:8px}button{font:inherit;font-weight:700;background:#2549b8;color:white;border:0;border-radius:8px;padding:.7em}
[role=status]{min-height:1.5em;color:#183582;font-weight:700}
</style><body><div id="app"></div><script src="/app.js"></script></body></html>`;
const server = http.createServer(async (req, res) => {
  const path = req.url ?? "/";
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && path === "/") {
    res.setHeader("Content-Type", "text/html; charset=utf-8"); return res.end(html);
  }
  if (req.method === "GET" && path === "/app.js") {
    res.setHeader("Content-Type", "text/javascript; charset=utf-8"); return res.end(ui.outputFiles[0].text);
  }
  if (!path.startsWith("/api/classes")) { res.statusCode = 404; return res.end("Not found"); }
  try {
    let body;
    if (req.method === "POST") {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) { res.statusCode = 413; return res.end("Request too large"); }
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks).toString("utf8");
    }
    const result = await app.fetch(new Request("http://127.0.0.1" + path, { method: req.method, headers: req.headers, body }));
    res.statusCode = result.status;
    for (const [k,v] of result.headers) res.setHeader(k,v);
    res.end(await result.text());
  } catch {
    res.statusCode = 500; res.end("Preview error");
  }
});
const selftest = process.argv.includes("--selftest");
server.listen(selftest ? 0 : Number(process.env.PORT ?? 4315), "127.0.0.1");
await once(server, "listening");
const port = (server.address() as { port: number }).port;
const origin = "http://127.0.0.1:" + port;
if (selftest) {
  try {
    assert.match(await (await fetch(origin)).text(), /ثبت‌نام آزمایشی کلاس/);
    const response = await fetch(origin + "/app.js");
    assert.equal(response.status, 200);
    assert.ok((await response.text()).length > 1000);
    const [a,b] = await Promise.all(["09000000001", "09000000002"].map(contact =>
      fetch(origin + "/api/classes/1/enroll", {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({name:"آزمایشی",contact})})));
    assert.deepEqual([a.status,b.status].sort(), [201,409]);
    const classes = await (await fetch(origin + "/api/classes")).json();
    assert.equal(classes[0].remaining, 0);
    console.log("HTTP test passed: page + browser JS, statuses 201/409, remaining=0");
  } finally { server.close(); await db.close(); }
} else {
  console.log(origin);
}
