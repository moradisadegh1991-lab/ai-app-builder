"use client";

import { useMemo } from "react";
import {
  SandpackLayout,
  SandpackPreview,
  SandpackProvider,
  type SandpackFiles,
} from "@codesandbox/sandpack-react";

export type LivePreviewInputFiles =
  | Record<string, string>
  | ReadonlyArray<{ path: string; content: string }>;

export interface LivePreviewProps {
  files: LivePreviewInputFiles;
  bundlerUrl?: string;
  height?: string;
  className?: string;
  showRefreshButton?: boolean;
  showOpenInCodeSandbox?: boolean;
}

export const DEFAULT_SANDPACK_BUNDLER_URL = "https://bundler.idea2app.ir";

export const SANDPACK_EXTERNAL_RESOURCES: string[] = [
  "https://cdn.tailwindcss.com",
  "https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css",
];

const DEFAULT_RTL_INDEX_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>پیش‌نمایش زنده</title>
    <style>
      body { font-family: "Vazirmatn", Tahoma, system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

function toSandpackPath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, "/").replace(/^\.?\//, "");
  return `/${cleaned}`;
}

export function buildSandpackFiles(input: LivePreviewInputFiles): SandpackFiles {
  const entries = Array.isArray(input)
    ? input.map((f) => [f.path, f.content] as const)
    : Object.entries(input);

  const mapped: SandpackFiles = {};
  for (const [rawPath, content] of entries) {
    if (!rawPath || typeof content !== "string") continue;
    const spPath = toSandpackPath(rawPath);
    mapped[spPath] = content;
  }

  if (!mapped["/index.html"]) {
    mapped["/index.html"] = DEFAULT_RTL_INDEX_HTML;
  }

  return mapped;
}

export function resolveSandpackBundlerUrl(explicitUrl?: string): string {
  const raw =
    explicitUrl?.trim() ||
    process.env.NEXT_PUBLIC_SANDPACK_BUNDLER_URL?.trim() ||
    DEFAULT_SANDPACK_BUNDLER_URL;
  return raw.replace(/\/+$/, "");
}

/**
 * Self-hosted browser-side live preview powered by @codesandbox/sandpack-react.
 * Runs completely in the user's browser against bundler.idea2app.ir (zero server-side dev containers).
 */
export function LivePreview({
  files,
  bundlerUrl,
  height = "42rem",
  className = "",
  showRefreshButton = true,
  showOpenInCodeSandbox = false,
}: LivePreviewProps) {
  const sandpackFiles = useMemo(() => buildSandpackFiles(files), [files]);
  const resolvedBundlerUrl = useMemo(() => resolveSandpackBundlerUrl(bundlerUrl), [bundlerUrl]);

  return (
    <div dir="rtl" className={`w-full overflow-hidden rounded-xl border border-line bg-white ${className}`}>
      <SandpackProvider
        template="vite-react-ts"
        files={sandpackFiles}
        options={{
          bundlerURL: resolvedBundlerUrl,
          externalResources: SANDPACK_EXTERNAL_RESOURCES,
          recompileMode: "delayed",
          recompileDelay: 400,
        }}
      >
        <SandpackLayout style={{ border: "none", borderRadius: 0 }}>
          <SandpackPreview
            showRefreshButton={showRefreshButton}
            showOpenInCodeSandbox={showOpenInCodeSandbox}
            showNavigator={false}
            style={{ height, width: "100%" }}
          />
        </SandpackLayout>
      </SandpackProvider>
    </div>
  );
}
