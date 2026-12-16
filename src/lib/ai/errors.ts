import { HttpError } from "../http";
import type { CompletionResult } from "./types";

/** Inference was billed, but the response must never be parsed as complete JSON. */
export class CompletionTruncatedError extends Error {
  constructor(public readonly completion: CompletionResult) {
    super("پاسخ مدل به سقف خروجی رسید و کامل نشد؛ ارزیابی نهایی هنوز انجام نشده است.");
    this.name = "CompletionTruncatedError";
  }
}

export type AiProviderErrorReason = "rate_limit" | "credit" | "gateway_error" | "provider_error" | "transport_error";

export interface AiProviderErrorOptions {
  gatewayKind?: string;
  retryAfterMs?: number;
  reason?: AiProviderErrorReason;
  requestId?: string;
  causeCode?: string;
  preConnect?: boolean;
}

/** Structured upstream AI provider/gateway error kept distinct from internal platform quotas. */
export class AiProviderError extends HttpError {
  public readonly gatewayKind?: string;
  public readonly retryAfterMs?: number;
  public readonly reason: AiProviderErrorReason;
  public readonly requestId?: string;
  public readonly causeCode?: string;
  public readonly preConnect?: boolean;

  constructor(status: number, message: string, options: AiProviderErrorOptions = {}) {
    super(status, message);
    this.name = "AiProviderError";
    this.gatewayKind = options.gatewayKind;
    this.retryAfterMs = options.retryAfterMs;
    this.reason = options.reason ?? "provider_error";
    this.requestId = options.requestId;
    this.causeCode = options.causeCode;
    this.preConnect = options.preConnect;
  }
}

/** Parses an HTTP Retry-After header (seconds or HTTP-date) into milliseconds. */
export function parseRetryAfterMs(header: string | null | undefined, nowMs = Date.now()): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
    return undefined;
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, timestamp - nowMs);
  }
  return undefined;
}
