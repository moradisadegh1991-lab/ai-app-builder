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
 * Extracts the JSON object from a model response. Models sometimes wrap JSON
 * in markdown fences or add a sentence before/after it even in JSON mode.
 */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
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
    return parseEncodedJson(trimmed.slice(start, end + 1));
  }
  throw new Error("پاسخ مدل هوش مصنوعی JSON معتبر نبود.");
}
