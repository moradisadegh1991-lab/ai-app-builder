import type { GeneratedFile } from "./templates/types";

export type DiffFileStatus = "added" | "modified" | "removed";

export interface DiffLine {
  type: "context" | "add" | "del";
  content: string;
  oldLine?: number;
  newLine?: number;
}

export interface DiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: DiffLine[];
}

export interface FileDiffEntry {
  path: string;
  status: DiffFileStatus;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  truncated?: boolean;
}

export interface ProjectDiffSummary {
  totalChangedFiles: number;
  addedFiles: number;
  modifiedFiles: number;
  removedFiles: number;
  unchangedFiles: number;
  totalAdditions: number;
  totalDeletions: number;
}

export interface ProjectDiffResult {
  summary: ProjectDiffSummary;
  files: FileDiffEntry[];
}

interface RawOp {
  type: "context" | "add" | "del";
  content: string;
  oldLine?: number;
  newLine?: number;
}

const MAX_LCS_CELLS = 250_000;
const DEFAULT_CONTEXT_LINES = 3;
const DEFAULT_MAX_HUNK_LINES = 240;

function splitLines(content: string): string[] {
  if (!content) return [];
  const normalized = content.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  // Drop single trailing empty line so trailing newline differences don't show phantom lines.
  if (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

/**
 * Computes line-level operations between two line arrays using prefix/suffix trimming
 * plus an exact LCS dynamic-programming matrix (with a safe fallback for very large edits).
 */
function diffLineOps(beforeLines: string[], afterLines: string[]): RawOp[] {
  let prefix = 0;
  const minLen = Math.min(beforeLines.length, afterLines.length);
  while (prefix < minLen && beforeLines[prefix] === afterLines[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < beforeLines.length - prefix &&
    suffix < afterLines.length - prefix &&
    beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const ops: RawOp[] = [];
  for (let i = 0; i < prefix; i++) {
    ops.push({ type: "context", content: beforeLines[i]!, oldLine: i + 1, newLine: i + 1 });
  }

  const midA = beforeLines.slice(prefix, beforeLines.length - suffix);
  const midB = afterLines.slice(prefix, afterLines.length - suffix);
  const m = midA.length;
  const n = midB.length;

  if (m === 0) {
    for (let j = 0; j < n; j++) {
      ops.push({ type: "add", content: midB[j]!, newLine: prefix + j + 1 });
    }
  } else if (n === 0) {
    for (let i = 0; i < m; i++) {
      ops.push({ type: "del", content: midA[i]!, oldLine: prefix + i + 1 });
    }
  } else if (m * n <= MAX_LCS_CELLS) {
    // Classic bottom-up LCS table using flat Int32Array for low memory overhead.
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);
    for (let i = m - 1; i >= 0; i--) {
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      const lineA = midA[i];
      for (let j = n - 1; j >= 0; j--) {
        if (lineA === midB[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1]! + 1;
        } else {
          const down = dp[nextRowOffset + j]!;
          const right = dp[rowOffset + j + 1]!;
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({
          type: "context",
          content: midA[i]!,
          oldLine: prefix + i + 1,
          newLine: prefix + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + j + 1]!) {
        ops.push({ type: "del", content: midA[i]!, oldLine: prefix + i + 1 });
        i += 1;
      } else {
        ops.push({ type: "add", content: midB[j]!, newLine: prefix + j + 1 });
        j += 1;
      }
    }
    while (i < m) {
      ops.push({ type: "del", content: midA[i]!, oldLine: prefix + i + 1 });
      i += 1;
    }
    while (j < n) {
      ops.push({ type: "add", content: midB[j]!, newLine: prefix + j + 1 });
      j += 1;
    }
  } else {
    // Graceful bounded fallback for huge rewritten sections: show deletions followed by additions.
    for (let i = 0; i < m; i++) {
      ops.push({ type: "del", content: midA[i]!, oldLine: prefix + i + 1 });
    }
    for (let j = 0; j < n; j++) {
      ops.push({ type: "add", content: midB[j]!, newLine: prefix + j + 1 });
    }
  }

  const oldSuffixStart = beforeLines.length - suffix;
  const newSuffixStart = afterLines.length - suffix;
  for (let k = 0; k < suffix; k++) {
    ops.push({
      type: "context",
      content: beforeLines[oldSuffixStart + k]!,
      oldLine: oldSuffixStart + k + 1,
      newLine: newSuffixStart + k + 1,
    });
  }

  return ops;
}

function buildUnifiedHunks(
  ops: RawOp[],
  contextLines = DEFAULT_CONTEXT_LINES,
  maxLines = DEFAULT_MAX_HUNK_LINES,
): { hunks: DiffHunk[]; truncated: boolean } {
  const changeIndices: number[] = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i]!.type !== "context") changeIndices.push(i);
  }
  if (changeIndices.length === 0) return { hunks: [], truncated: false };

  // Merge nearby change ranges into unified hunks
  const ranges: [number, number][] = [];
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      ranges.push([start, end]);
    }
  }

  const hunks: DiffHunk[] = [];
  let emitted = 0;
  let truncated = false;

  for (const [start, end] of ranges) {
    const slice = ops.slice(start, end + 1);
    if (emitted >= maxLines) {
      truncated = true;
      break;
    }
    const remaining = maxLines - emitted;
    const lines = slice.length > remaining ? slice.slice(0, remaining) : slice;
    if (slice.length > remaining) truncated = true;
    emitted += lines.length;

    const firstOld = lines.find((l) => l.oldLine !== undefined)?.oldLine ?? 1;
    const firstNew = lines.find((l) => l.newLine !== undefined)?.newLine ?? 1;
    const oldCount = lines.filter((l) => l.type !== "add").length;
    const newCount = lines.filter((l) => l.type !== "del").length;

    hunks.push({
      oldStart: firstOld,
      oldCount,
      newStart: firstNew,
      newCount,
      lines,
    });
  }

  return { hunks, truncated };
}

function filePriority(filePath: string): number {
  if (filePath === "src/App.tsx" || filePath === "App.tsx") return 0;
  if (filePath.startsWith("src/")) return 1;
  if (filePath.startsWith("server/") || filePath === "db/schema.sql") return 2;
  return 3;
}

/**
 * Computes a complete file- and line-level diff summary between two generated project snapshots.
 * Prioritizes user-facing source files first and bounds huge hunk payloads for snappy UI rendering.
 */
export function computeProjectDiff(
  beforeFiles: readonly GeneratedFile[],
  afterFiles: readonly GeneratedFile[],
  options: { contextLines?: number; maxHunkLines?: number } = {},
): ProjectDiffResult {
  const contextLines = options.contextLines ?? DEFAULT_CONTEXT_LINES;
  const maxHunkLines = options.maxHunkLines ?? DEFAULT_MAX_HUNK_LINES;

  const beforeMap = new Map(beforeFiles.map((f) => [f.path, f.content]));
  const afterMap = new Map(afterFiles.map((f) => [f.path, f.content]));
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort((a, b) => {
    const pa = filePriority(a);
    const pb = filePriority(b);
    return pa !== pb ? pa - pb : a.localeCompare(b);
  });

  const entries: FileDiffEntry[] = [];
  let addedFiles = 0;
  let modifiedFiles = 0;
  let removedFiles = 0;
  let unchangedFiles = 0;
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const filePath of allPaths) {
    const before = beforeMap.get(filePath);
    const after = afterMap.get(filePath);

    if (before === undefined && after !== undefined) {
      addedFiles += 1;
      const lines = splitLines(after);
      const additions = lines.length;
      totalAdditions += additions;
      const capped = lines.slice(0, maxHunkLines);
      entries.push({
        path: filePath,
        status: "added",
        additions,
        deletions: 0,
        truncated: lines.length > maxHunkLines,
        hunks: capped.length
          ? [
              {
                oldStart: 0,
                oldCount: 0,
                newStart: 1,
                newCount: capped.length,
                lines: capped.map((content, idx) => ({
                  type: "add",
                  content,
                  newLine: idx + 1,
                })),
              },
            ]
          : [],
      });
      continue;
    }

    if (before !== undefined && after === undefined) {
      removedFiles += 1;
      const lines = splitLines(before);
      const deletions = lines.length;
      totalDeletions += deletions;
      const capped = lines.slice(0, maxHunkLines);
      entries.push({
        path: filePath,
        status: "removed",
        additions: 0,
        deletions,
        truncated: lines.length > maxHunkLines,
        hunks: capped.length
          ? [
              {
                oldStart: 1,
                oldCount: capped.length,
                newStart: 0,
                newCount: 0,
                lines: capped.map((content, idx) => ({
                  type: "del",
                  content,
                  oldLine: idx + 1,
                })),
              },
            ]
          : [],
      });
      continue;
    }

    if (before === after) {
      unchangedFiles += 1;
      continue;
    }

    modifiedFiles += 1;
    const ops = diffLineOps(splitLines(before!), splitLines(after!));
    let additions = 0;
    let deletions = 0;
    for (const op of ops) {
      if (op.type === "add") additions += 1;
      else if (op.type === "del") deletions += 1;
    }
    totalAdditions += additions;
    totalDeletions += deletions;
    const { hunks, truncated } = buildUnifiedHunks(ops, contextLines, maxHunkLines);
    entries.push({
      path: filePath,
      status: "modified",
      additions,
      deletions,
      hunks,
      ...(truncated ? { truncated: true } : {}),
    });
  }

  return {
    summary: {
      totalChangedFiles: entries.length,
      addedFiles,
      modifiedFiles,
      removedFiles,
      unchangedFiles,
      totalAdditions,
      totalDeletions,
    },
    files: entries,
  };
}
