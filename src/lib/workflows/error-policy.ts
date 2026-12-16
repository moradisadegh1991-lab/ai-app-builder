import { HttpError } from "../http";
import { AiProviderError } from "../ai/errors";
import type { AgentTaskInput } from "../agents/contracts";

function envFlagEnabled(value: string | undefined): boolean {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

export function isResilientRecoveryEnabled(): boolean {
  return envFlagEnabled(process.env.AI_RESILIENT_RECOVERY);
}

const HARD_STOP_MESSAGE_RE =
  /سقف مصرف|موجودی کیف پول|سهمیهٔ طرح|سهمیهٔ رایگان|سقف هزینه|بودجهٔ باقی‌مانده|تماس پایه لازم است|budget exhausted|AI provider error 40[13]|\b401\b|\bunauthorized\b|نسخه پروژه|طرح تأییدشده تغییر کرده|نیازمندی‌های تأییدشده پیدا نشد|مالکیت اجرای وظیفه منقضی|Workflow lease lost|سقف اصلاح خودکار پر شده|خطای فعالی برای اصلاح وجود ندارد/i;

/**
 * Identifies terminal failures where retrying would violate user budget/quota/spend-cap
 * ceilings, use invalid user credentials, violate project state preconditions, or fight
 * an explicit cancellation. Everything else (network drops, gateway 5xx/timeout, model
 * unavailable, malformed JSON, stage validation, truncation) is recoverable.
 */
export function isUserLimitOrHardStopError(error: unknown): boolean {
  if (error instanceof AiProviderError) {
    if (error.status === 402 || error.reason === "credit" || error.status === 401 || error.status === 403) {
      return true;
    }
    if (
      error.reason === "transport_error" ||
      error.reason === "gateway_error" ||
      error.reason === "rate_limit" ||
      [404, 424, 429, 502, 503, 504].includes(error.status)
    ) {
      return false;
    }
  }
  if (error instanceof HttpError) {
    if ([400, 401, 402, 403, 404, 409, 429].includes(error.status)) {
      return true;
    }
  }
  if (error instanceof Error && error.name === "AbortError") {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  return HARD_STOP_MESSAGE_RE.test(message);
}

export function isRecoverableWorkflowError(
  error: unknown,
  run: { input: AgentTaskInput },
): boolean {
  if (!isResilientRecoveryEnabled()) return false;
  if (envFlagEnabled(process.env.AI_DISABLE_AUTO_RETRY)) return false;
  if (run.input.runOverrides?.disableAutoRetry) return false;
  if (run.input.runOverrides?.maxGatewayCalls !== undefined) return false;
  return !isUserLimitOrHardStopError(error);
}
