import { ZodError } from "zod";
import { HttpError } from "../http";

export function financeJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
}

/** Financial inputs, SQL errors, and provider credentials never enter the response or logs. */
export async function financeRoute(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpError) return financeJson({ error: error.message }, error.status);
    if (error instanceof ZodError) return financeJson({ error: "مقدار یا قالب یکی از فیلدها نامعتبر است." }, 400);
    return financeJson({ error: "مرکز مالی نتوانست درخواست را تکمیل کند." }, 500);
  }
}
