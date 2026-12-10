import { z } from "zod";
import { normalizeFinanceDigits } from "./money";

export const financialServices = {
  build: "ساخت کد", publish: "انتشار", hosting: "میزبانی", sms: "پیامک", custom: "خدمات سفارشی",
} as const;
export const expenseCategories = {
  vps: "VPS", domain: "دامنه", backup: "بکاپ", database: "دیتابیس", tool: "ابزار",
  development: "توسعه", support: "پشتیبانی",
} as const;

export const financeId = z.uuid();
export const financeDate = z.iso.date();
const reference = z.string().trim().min(1).max(100).transform(value => value.normalize("NFKC").toLowerCase());
const title = z.string().trim().min(1).max(120);
const details = z.string().trim().min(1).max(1600);
const amount = z.string().trim().transform(normalizeFinanceDigits).pipe(z.string().regex(/^\d{1,13}$/));
const positiveAmount = amount.refine(value => BigInt(value) > 0n);
const cadence = z.enum(["once", "monthly"]);

export const financeCommand = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("tariff"), reference, service: z.enum(Object.keys(financialServices) as [keyof typeof financialServices]),
    cadence, title, details, minCostToman: amount, maxCostToman: amount, marginBps: z.number().int().min(0).max(9999),
  }),
  z.object({
    action: z.literal("expense"), reference, category: z.enum(Object.keys(expenseCategories) as [keyof typeof expenseCategories]),
    title, amountToman: positiveAmount, cadence, startOn: financeDate, endOn: financeDate.optional(),
    allocation: z.enum(["direct", "monthly_active_projects", "unallocated"]),
    projectId: financeId.optional(), supportMinutes: z.number().int().positive().max(100_000).optional(),
  }),
  z.object({
    action: z.literal("quote"), reference, projectId: financeId, tariffId: financeId, scope: details,
    optional: z.string().trim().max(1600).default(""), reason: details, agreementToman: positiveAmount,
    validDays: z.number().int().min(1).max(90),
  }),
  z.object({
    action: z.literal("receipt"), reference, quoteId: financeId, amountToman: positiveAmount, receivedOn: financeDate,
  }),
  z.object({
    action: z.literal("confirm"), reference, lineKey: reference, unit: z.enum(["IRR", "TOMAN"]), amount,
    usageId: financeId.optional(), usageDay: financeDate.optional(), model: z.string().trim().regex(/^[A-Za-z0-9._/-]{1,120}$/).optional(),
  }),
]);

export type FinanceCommand = z.infer<typeof financeCommand>;

export interface ClientQuote {
  id: string;
  reference: string;
  tariffRevision: string;
  currency: "IRR";
  title: string;
  included: string;
  optional: string;
  reason: string;
  minimumRial: string;
  maximumRial: string;
  agreedRial: string;
  monthlyRial: string;
  expiresAt: string;
  acceptedAt: string | null;
  scopeCurrent: boolean;
  runId: string | null;
  runStatus: string | null;
  billedRial: string | null;
  receivedRial: string;
}
