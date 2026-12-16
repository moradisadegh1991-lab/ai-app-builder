/**
 * Repairs safe JSON encoding glitches emitted by LLMs while preserving exact generated source bytes:
 *  - Unescaped JS regex escapes (e.g. \w, \s, \d) inside JSON strings
 *  - Literal control characters / unescaped newlines inside JSON strings
 *  - Trailing commas before `}` or `]` outside strings
 * Never invents missing keys, quotes, commas, or truncated content.
 */
function repairEncodedJson(raw: string): string {
  let inside = false;
  let repaired = "";
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]!;
    if (char === '"') {
      inside = !inside;
      repaired += char;
      continue;
    }
    if (inside && char === "\\") {
      const next = raw[i + 1];
      const valid =
        next && ('"\\/bfnrt'.includes(next) || (next === "u" && /^[0-9a-fA-F]{4}$/.test(raw.slice(i + 2, i + 6))));
      if (valid) {
        repaired += char + next;
        i++;
      } else {
        repaired += "\\\\";
      }
      continue;
    }
    if (inside && char.charCodeAt(0) < 32) {
      repaired += JSON.stringify(char).slice(1, -1);
      continue;
    }
    if (!inside && char === ",") {
      let j = i + 1;
      while (j < raw.length && /\s/.test(raw[j]!)) j++;
      if (raw[j] === "}" || raw[j] === "]") {
        // Drop harmless trailing comma before closing bracket/brace
        continue;
      }
    }
    repaired += char;
  }
  return repaired;
}

function parseEncodedJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (original) {
    const repaired = repairEncodedJson(raw);
    if (repaired === raw) throw original;
    return JSON.parse(repaired);
  }
}

/**
 * Strips a single outer markdown code fence (```json ... ```) without being fooled
 * by triple backticks that appear inside generated source strings.
 */
function stripOuterFence(text: string): string | null {
  const open = text.match(/^```(?:json)?\s*\r?\n/i);
  if (!open) return null;
  const closeIndex = text.lastIndexOf("```");
  if (closeIndex <= open[0].length) return null;
  const trailing = text.slice(closeIndex + 3).trim();
  if (trailing.length > 0) return null;
  return text.slice(open[0].length, closeIndex).trim();
}

/**
 * Strips `<think>...</think>` and `<thinking>...</thinking>` reasoning blocks
 * before JSON extraction, including an unclosed leading think block when a `{` follows.
 */
function stripThinkingBlocks(raw: string): string {
  let cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "");
  if (/^\s*<think(?:ing)?>/i.test(cleaned)) {
    const braceIdx = cleaned.indexOf("{");
    if (braceIdx !== -1) cleaned = cleaned.slice(braceIdx);
  }
  return cleaned;
}

/**
 * Extracts balanced top-level `{...}` blocks from arbitrary prose, returning the
 * last block that parses cleanly as JSON.
 */
function extractBalancedJsonObject(text: string): unknown | undefined {
  const candidates: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && start !== -1) {
          candidates.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  for (let i = candidates.length - 1; i >= 0; i--) {
    try {
      return parseEncodedJson(candidates[i]!);
    } catch {
      // try earlier candidate
    }
  }
  return undefined;
}

/**
 * Extracts the JSON object from a model response. Models sometimes wrap JSON
 * in markdown fences, reasoning `<think>` tags, or add a sentence before/after it.
 */
export function extractJsonObject(raw: string): unknown {
  const trimmed = stripThinkingBlocks(raw.replace(/^\uFEFF/, "")).trim();
  try {
    return parseEncodedJson(trimmed);
  } catch {
    // fall through to lenient extraction
  }

  const unfenced = stripOuterFence(trimmed);
  if (unfenced) {
    try {
      return parseEncodedJson(unfenced);
    } catch {
      // fall through
    }
  }

  // Extract outermost JSON object boundaries (safe even when code inside JSON strings contains ``` fences).
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return parseEncodedJson(trimmed.slice(start, end + 1));
    } catch {
      const balanced = extractBalancedJsonObject(trimmed);
      if (balanced !== undefined) return balanced;
      throw new Error("پاسخ مدل هوش مصنوعی JSON معتبر نبود.");
    }
  }
  throw new Error("پاسخ مدل هوش مصنوعی JSON معتبر نبود.");
}

export interface SalvagedCodeOutput {
  files: { path: string; content: string }[];
  libraries: string[];
  truncatedPath?: string;
}

/**
 * Deterministically salvages every 100%-complete file entry `{ path, content }`
 * from a truncated JSON code-generation response (e.g. after CompletionTruncatedError).
 * Never invents or closes incomplete code — any unfinished trailing object is discarded
 * and its path (if already emitted) is reported in `truncatedPath` for targeted continuation.
 */
export function salvageCompletedFilesFromTruncatedJson(raw: string): SalvagedCodeOutput {
  const text = raw.replace(/^\uFEFF/, "");
  const filesKeyMatch = /"files"\s*:\s*\[/.exec(text);
  if (!filesKeyMatch) {
    return { files: [], libraries: [] };
  }

  const files: { path: string; content: string }[] = [];
  const libraries: string[] = [];

  // Optional libraries array if it appeared intact before truncation
  const libsMatch = /"libraries"\s*:\s*\[([^\]]*)\]/.exec(text);
  if (libsMatch?.[1]) {
    try {
      const parsedLibs = parseEncodedJson(`[${libsMatch[1]}]`);
      if (Array.isArray(parsedLibs)) {
        for (const item of parsedLibs) {
          if (typeof item === "string" && item.trim()) libraries.push(item.trim());
        }
      }
    } catch {
      // Ignore partial libraries array
    }
  }

  const arrayStart = filesKeyMatch.index + filesKeyMatch[0].length;
  let i = arrayStart;
  let insideString = false;
  let escaped = false;
  let objDepth = 0;
  let objStart = -1;

  for (; i < text.length; i++) {
    const ch = text[i]!;
    if (insideString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        insideString = false;
      }
      continue;
    }

    if (ch === '"') {
      insideString = true;
      continue;
    }

    if (ch === "{") {
      if (objDepth === 0) objStart = i;
      objDepth++;
      continue;
    }

    if (ch === "}") {
      if (objDepth > 0) {
        objDepth--;
        if (objDepth === 0 && objStart !== -1) {
          const slice = text.slice(objStart, i + 1);
          try {
            const parsed = parseEncodedJson(slice) as Record<string, unknown>;
            const rawPath = parsed.path ?? parsed.filePath ?? parsed.file_path ?? parsed.filename;
            const rawContent = parsed.content ?? parsed.code ?? parsed.source;
            if (typeof rawPath === "string" && rawPath.trim().length > 0 && typeof rawContent === "string") {
              files.push({ path: rawPath.trim(), content: rawContent });
            }
          } catch {
            // Skip malformed entry without inventing code
          }
          objStart = -1;
        }
      }
      continue;
    }

    if (ch === "]" && objDepth === 0) {
      // Reached end of files array cleanly
      break;
    }
  }

  let truncatedPath: string | undefined;
  if (objDepth > 0 && objStart !== -1) {
    const tail = text.slice(objStart, Math.min(text.length, objStart + 400));
    const pathMatch = /"(?:path|filePath|file_path|filename)"\s*:\s*"([^"]+)"/.exec(tail);
    if (pathMatch?.[1]) truncatedPath = pathMatch[1].trim();
  }

  return { files, libraries, ...(truncatedPath ? { truncatedPath } : {}) };
}
