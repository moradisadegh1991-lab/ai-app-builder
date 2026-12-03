/** Heuristic planning range for the lean spec-driven code engine (not a tokenizer, provider quote, or cap). */
export function estimateTokens({ kind, textLength, screens, needsBackend, attachments }: {
  kind: "spec" | "code"; textLength: number; screens: number; needsBackend: boolean; attachments: number;
}) {
  const length = Number.isFinite(textLength) ? Math.max(0, Math.floor(textLength)) : 0;
  const pages = Number.isFinite(screens) ? Math.min(8, Math.max(1, Math.floor(screens))) : 1;
  const files = Number.isFinite(attachments) ? Math.min(20, Math.max(0, Math.floor(attachments))) : 0;
  const attachmentAllowance = files * 2048;
  if (kind === "spec") return { input: [2000, 8000 + length + files * 4096], output: [1000, 8000] } as const;
  const backend = needsBackend ? 1 : 0;
  return {
    input: [4000 + pages * 900 + backend * 5000, 18000 + pages * 2500 + length + attachmentAllowance + backend * 18000],
    output: [4000 + pages * 800 + backend * 3500, 18000 + pages * 2200 + backend * 14000],
  } as const;
}
