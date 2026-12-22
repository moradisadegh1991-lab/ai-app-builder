import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { Attachment } from "../attachments";
import type { AppSpec } from "../spec";
import type { GeneratedFile } from "../templates/types";
import type { AgentTaskInput } from "../agents/contracts";
import { sql } from "drizzle-orm";

export const integrationProvider = pgEnum("integration_provider", [
  "github",
  "vercel",
  "neon",
  "openai",
  "anthropic",
  "gemini",
]);

export const appTemplate = pgEnum("app_template", ["capacitor", "expo", "web"]);
export const projectKind = pgEnum("project_kind", ["app", "website"]);
// none = runs only on the phone; vps = user's own or a free VPS with the deploy agent; vercel = Vercel + Neon free tiers.
export const hostingTarget = pgEnum("hosting_target", ["none", "vps", "vercel"]);
export const planId = pgEnum("plan_id", ["free", "plus", "pro", "max"]);

export const projectStatus = pgEnum("project_status", [
  "draft",
  "spec_ready",
  "spec_approved",
  "generating",
  "generated",
  "pushed",
  "failed",
]);

export const jobKind = pgEnum("job_kind", ["spec", "code", "fix", "edit"]);
export const jobStatus = pgEnum("job_status", ["running", "succeeded", "failed"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  // Set when the user signs in with, or connects, Google / GitHub (e-mail code login always works too).
  googleId: text("google_id").unique(),
  githubId: bigint("github_id", { mode: "number" }).unique(),
  githubLogin: text("github_login"),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  monthlySpendCapToman: bigint("monthly_spend_cap_toman", { mode: "number" }),
  referralCode: text("referral_code").unique(),
  referredByCode: text("referred_by_code"),
  referredAt: timestamp("referred_at", { withTimezone: true }),
  freeProductsConsumed: integer("free_products_consumed").notNull().default(0),
  trialStartedAt: timestamp("trial_started_at", { withTimezone: true }),
  trialExpiresAt: timestamp("trial_expires_at", { withTimezone: true }),
  ...timestamps,
});

// One-time login codes. Only a hash of the code is stored.
export const emailCodes = pgTable(
  "email_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("email_codes_email_idx").on(t.email, t.createdAt)],
);

export const integrations = pgTable(
  "integrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: integrationProvider("provider").notNull(),
    // AES-256-GCM envelope, never the plain token.
    encryptedSecret: text("encrypted_secret").notNull(),
    secretHint: text("secret_hint").notNull(),
    // Non-secret settings such as Vercel team id, Neon org id or OAuth scopes.
    metadata: jsonb("metadata").$type<Record<string, string>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [uniqueIndex("integrations_user_provider_idx").on(t.userId, t.provider)],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    idea: text("idea").notNull(),
    monthlySpendCapToman: bigint("monthly_spend_cap_toman", { mode: "number" }),
    // Reference images and text files the user attached to the idea (used when writing the requirements).
    attachments: jsonb("attachments").$type<Attachment[]>(),
    kind: projectKind("kind").notNull().default("app"),
    template: appTemplate("template").notNull().default("capacitor"),
    // Whether the user asked for a server/database (cloud) part.
    needsCloud: boolean("needs_cloud").notNull().default(false),
    hosting: hostingTarget("hosting").notNull().default("none"),
    // own | oracle | gcp | aws — which VPS guide to show.
    vpsProvider: text("vps_provider"),
    aiProvider: text("ai_provider").notNull(),
    status: projectStatus("status").notNull().default("draft"),
    spec: jsonb("spec").$type<AppSpec>(),
    specApprovedAt: timestamp("spec_approved_at", { withTimezone: true }),
    currentGenerationId: uuid("current_generation_id"),
    githubOwner: text("github_owner"),
    githubRepo: text("github_repo"),
    githubRepoId: bigint("github_repo_id", { mode: "number" }),
    managedBuildOwner: text("managed_build_owner"),
    managedBuildRepo: text("managed_build_repo"),
    lastCommitSha: text("last_commit_sha"),
    lastError: text("last_error"),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    filesJson: jsonb("files_json").$type<Record<string, string> | GeneratedFile[]>(),
    filesS3Key: text("files_s3_key"),
    isPublic: boolean("is_public").notNull().default(false),
    remixedFromId: uuid("remixed_from_id").references((): AnyPgColumn => projects.id, { onDelete: "set null" }),
    remixRewardGrantedAt: timestamp("remix_reward_granted_at", { withTimezone: true }),
    customDomain: text("custom_domain"),
    hostingAddonActive: boolean("hosting_addon_active").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("projects_user_idx").on(t.userId)],
);

export const generationJobs = pgTable(
  "generation_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: jobKind("kind").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    status: jobStatus("status").notNull().default("running"),
    // Full rendered repository snapshot (template + AI files).
    files: jsonb("files").$type<GeneratedFile[]>(),
    // The AI-owned subset and requested libraries, needed to re-render on fixes.
    aiFiles: jsonb("ai_files").$type<GeneratedFile[]>(),
    libraries: jsonb("libraries").$type<string[]>(),
    warnings: jsonb("warnings").$type<string[]>(),
    notes: text("notes"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("generation_jobs_project_idx").on(t.projectId)],
);

export const buildJobs = pgTable(
  "build_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    generationId: uuid("generation_id").references(() => generationJobs.id, { onDelete: "set null" }),
    // github = user's personal GitHub Actions; managed = platform-managed cloud APK builder.
    provider: text("provider").notNull().default("github"),
    builderOwner: text("builder_owner"),
    builderRepo: text("builder_repo"),
    commitSha: text("commit_sha").notNull(),
    trigger: text("trigger").notNull().default("push"),
    runId: bigint("run_id", { mode: "number" }),
    runNumber: integer("run_number"),
    runUrl: text("run_url"),
    // GitHub run status: queued | in_progress | completed (plus "waiting" before the run appears).
    status: text("status").notNull().default("waiting"),
    conclusion: text("conclusion"),
    artifactId: bigint("artifact_id", { mode: "number" }),
    releaseAssetId: bigint("release_asset_id", { mode: "number" }),
    apkName: text("apk_name"),
    apkSizeBytes: integer("apk_size_bytes"),
    failureLog: text("failure_log"),
    errorCategory: text("error_category").$type<"infra_error" | "code_error">(),
    ...timestamps,
  },
  (t) => [index("build_jobs_project_idx").on(t.projectId)],
);

export const visualProjects = pgTable("visual_projects", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  document: jsonb("document").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const buildAdmissions = pgTable(
  "build_admissions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    trigger: text("trigger").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    buildJobId: uuid("build_job_id").references(() => buildJobs.id, { onDelete: "set null" }),
  },
  (t) => [index("build_admissions_user_created_idx").on(t.userId, t.createdAt)],
);

export const managedApkAdmissions = pgTable(
  "managed_apk_admissions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    planId: text("plan_id").notNull(),
    buildJobId: uuid("build_job_id").references(() => buildJobs.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("managed_apk_admissions_user_created_idx").on(t.userId, t.createdAt)],
);

export const deployments = pgTable(
  "deployments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    neonProjectId: text("neon_project_id"),
    encryptedDatabaseUrl: text("encrypted_database_url"),
    vercelProjectId: text("vercel_project_id"),
    vercelDeploymentId: text("vercel_deployment_id"),
    url: text("url"),
    // provisioning | deploying | ready | failed
    status: text("status").notNull().default("provisioning"),
    error: text("error"),

    // Unique owner token for the active provisioning worker.
    provisioningToken: text("provisioning_token"),

    // The provisioning claim expires unless the owner renews it.
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [uniqueIndex("deployments_project_idx").on(t.projectId)],
);

export const vpsAgents = pgTable(
  "vps_agents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Hash of the one-time token used by the installer to register.
    registrationTokenHash: text("registration_token_hash"),
    registrationExpiresAt: timestamp("registration_expires_at", {
      withTimezone: true,
    }),
    // Hash of the long-lived secret the agent uses for status reports.
    secretHash: text("secret_hash"),
    // pending | online | deploying | error
    status: text("status").notNull().default("pending"),
    hostname: text("hostname"),
    ip: text("ip"),
    url: text("url"),
    deployKeyId: bigint("deploy_key_id", { mode: "number" }),
    deployedCommit: text("deployed_commit"),
    lastMessage: text("last_message"),
    lastLog: text("last_log"),
    lastReportAt: timestamp("last_report_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("vps_agents_project_idx").on(t.projectId)],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: planId("plan").notNull(),
    currentPeriodEnd: timestamp("current_period_end", {
      withTimezone: true,
    }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("subscriptions_user_idx").on(t.userId)],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Set for kind="plan"; null for token packs. */
    plan: planId("plan"),
    /** plan = 30-day subscription; topup = consumable token pack; wallet = Toman wallet deposit; hosting = project subdomain hosting. */
    kind: text("kind").$type<"plan" | "topup" | "wallet" | "hosting">().notNull().default("plan"),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    hostingCycle: text("hosting_cycle").$type<"monthly" | "quarterly" | "semiannual" | "annual">(),
    tokens: bigint("tokens", { mode: "number" }),
    // zarinpal | stripe | crypto
    provider: text("provider").notNull(),
    /** Crypto network (USDT-TRC20 | TON | BTC). */
    network: text("network"),
    /** Toman equivalent shown to the payer (crypto orders). */
    amountToman: bigint("amount_toman", { mode: "number" }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    amount: integer("amount").notNull(),
    // IRT (toman) | usd (cents)
    currency: text("currency").notNull(),
    // Zarinpal authority, Stripe checkout session id, or normalized crypto TX hash.
    reference: text("reference"),
    // Zarinpal ref_id or Stripe payment intent id, after verification.
    receipt: text("receipt"),
    // pending | paid | failed
    status: text("status").notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("payments_user_idx").on(t.userId), uniqueIndex("payments_reference_idx").on(t.provider, t.reference)],
);

export const usageRecords = pgTable(
  "usage_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    purpose: text("purpose").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cachedInputTokens: integer("cached_input_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    thinkingTokens: integer("thinking_tokens").notNull().default(0),
    usedPlatformKey: boolean("used_platform_key").notNull(),
    creditFunded: boolean("credit_funded").notNull().default(false),
    walletFunded: boolean("wallet_funded").notNull().default(false),
    reservationId: uuid("reservation_id"),
    runId: uuid("run_id").references(() => workflowRuns.id, { onDelete: "set null" }),
    agentRole: text("agent_role"),
    stepKey: text("step_key"),
    providerRequestId: text("provider_request_id"),
    gateway: text("gateway"),
    estimatedCostToman: bigint("estimated_cost_toman", { mode: "number" }),
    reconciledCostUsdMicros: bigint("reconciled_cost_usd_micros", { mode: "number" }),
    reconciledCostToman: bigint("reconciled_cost_toman", { mode: "number" }),
    reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
    tariffSnapshot: jsonb("tariff_snapshot").$type<{ inputTomanPerMillion: number; outputTomanPerMillion: number; updatedAt: string; source: string }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("usage_records_user_created_idx").on(t.userId, t.createdAt), uniqueIndex("usage_records_reservation_idx").on(t.reservationId)],
);

/** Fixed-window request counters for rate limiting (works across serverless instances). */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
  count: integer("count").notNull().default(0),
});

export const workflowRuns = pgTable(
  "workflow_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    input: jsonb("input").$type<AgentTaskInput>().notNull(),
    status: text("status").notNull().default("queued"),
    previousStatus: projectStatus("previous_status").notNull(),
    baseGenerationId: uuid("base_generation_id"),
    ownerToken: uuid("owner_token"),
    financeQuoteId: uuid("finance_quote_id"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    maxTokens: integer("max_tokens").notNull().default(250000),
    error: text("error"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("workflow_runs_active_project_idx")
      .on(t.projectId)
      .where(sql`${t.status} in ('queued', 'running')`),
    uniqueIndex("workflow_finance_once_idx").on(t.financeQuoteId).where(sql`${t.financeQuoteId} is not null`),
    index("workflow_runs_queue_idx").on(t.status, t.createdAt),
    index("workflow_runs_project_idx").on(t.projectId, t.createdAt),
  ],
);
export const agentTasks = pgTable(
  "agent_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    role: text("role").notNull(),
    status: text("status").notNull().default("running"),
    inputHash: text("input_hash").notNull(),
    output: jsonb("output").$type<unknown>(),
    provider: text("provider"),
    model: text("model"),
    error: text("error"),
    ...timestamps,
  },
  (t) => [uniqueIndex("agent_tasks_run_key_idx").on(t.runId, t.key)],
);
export const evaluations = pgTable(
  "evaluations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    status: text("status").notNull(),
    report: jsonb("report").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("evaluations_run_round_idx").on(t.runId, t.round)],
);
export const usageReservations = pgTable(
  "usage_reservations",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    runId: uuid("run_id").references(() => workflowRuns.id, {
      onDelete: "set null",
    }),
    tokens: integer("tokens").notNull(),
    attemptMeta: jsonb("attempt_meta").$type<{ step?: string; role?: string; model: string; requestId?: string; httpStatus?: number }>(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    reservedToman: bigint("reserved_toman", { mode: "number" }),
    state: text("state").notNull().default("held"),
    usedPlatformKey: boolean("used_platform_key").notNull(),
    /** Admitted beyond the plan windows and debited from the token credit ledger. */
    creditFunded: boolean("credit_funded").notNull().default(false),
    /** Admitted beyond plan windows & token credits and debited from the Toman wallet ledger. */
    walletFunded: boolean("wallet_funded").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("usage_reservations_user_idx").on(t.userId, t.createdAt)],
);

/**
 * Append-only token credit ledger (purchases, grants, consumption). The balance is the sum
 * of `tokens`; `reference` makes every payment, grant, and reservation effect idempotent.
 */
export const tokenCreditLedger = pgTable(
  "token_credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokens: bigint("tokens", { mode: "number" }).notNull(),
    kind: text("kind").$type<"purchase" | "grant" | "legacy_bonus" | "consume" | "settle" | "refund">().notNull(),
    reference: text("reference").notNull().unique(),
    reservationId: uuid("reservation_id"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("token_credit_ledger_user_idx").on(t.userId, t.createdAt)],
);

export const walletLedger = pgTable(
  "wallet_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    amountToman: bigint("amount_toman", { mode: "number" }).notNull(),
    kind: text("kind").$type<"deposit" | "grant" | "hold" | "settle" | "refund" | "adjust">().notNull(),
    reference: text("reference").notNull().unique(),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    reservationId: uuid("reservation_id"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("wallet_ledger_user_idx").on(t.userId, t.createdAt)],
);

export const managedPublishes = pgTable(
  "managed_publishes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    generationId: uuid("generation_id")
      .notNull()
      .references(() => generationJobs.id, { onDelete: "cascade" }),
    subdomain: text("subdomain").notNull().unique(),
    // live | unpublished
    status: text("status").notNull().default("live"),
    html: text("html").notNull(),
    bundledBytes: integer("bundled_bytes").notNull().default(0),
    viewsCount: integer("views_count").notNull().default(0),
    hostingCycle: text("hosting_cycle").$type<"monthly" | "quarterly" | "semiannual" | "annual">(),
    hostingExpiresAt: timestamp("hosting_expires_at", { withTimezone: true }),
    hostingPaidToman: integer("hosting_paid_toman").notNull().default(0),
    showcaseEnabled: boolean("showcase_enabled").notNull().default(false),
    showcaseCategory: text("showcase_category").notNull().default("business"),
    showcaseTagline: text("showcase_tagline"),
    remixCount: integer("remix_count").notNull().default(0),
    showcasePublishedAt: timestamp("showcase_published_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("managed_publishes_project_idx").on(t.projectId),
    index("managed_publishes_subdomain_idx").on(t.subdomain),
  ],
);

export const customDomains = pgTable(
  "custom_domains",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    domain: text("domain").notNull().unique(),
    // pending | verified | failed
    status: text("status").notNull().default("pending"),
    verificationToken: text("verification_token").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastError: text("last_error"),
    ...timestamps,
  },
  (t) => [
    index("custom_domains_project_idx").on(t.projectId),
    uniqueIndex("custom_domains_domain_idx").on(t.domain),
  ],
);

export const projectAnalyticsEvents = pgTable(
  "project_analytics_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // pageview | form_submit | order | cta_click
    eventType: text("event_type").notNull(),
    path: text("path").notNull().default("/"),
    host: text("host"),
    label: text("label"),
    amountToman: bigint("amount_toman", { mode: "number" }),
    visitorHash: text("visitor_hash"),
    referrer: text("referrer"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("project_analytics_project_created_idx").on(t.projectId, t.createdAt),
    index("project_analytics_project_type_idx").on(t.projectId, t.eventType, t.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type GenerationJob = typeof generationJobs.$inferSelect;
export type BuildJob = typeof buildJobs.$inferSelect;
export type Deployment = typeof deployments.$inferSelect;
export type ManagedPublish = typeof managedPublishes.$inferSelect;
export type CustomDomain = typeof customDomains.$inferSelect;
export type ProjectAnalyticsEvent = typeof projectAnalyticsEvents.$inferSelect;
export type IntegrationProvider = (typeof integrationProvider.enumValues)[number];
export type AppTemplate = (typeof appTemplate.enumValues)[number];
export type ProjectKind = (typeof projectKind.enumValues)[number];
export type HostingTarget = (typeof hostingTarget.enumValues)[number];
export type PlanId = (typeof planId.enumValues)[number];
export type VpsAgent = typeof vpsAgents.$inferSelect;
export type WorkflowRun = typeof workflowRuns.$inferSelect;

// Monetary tariffs are explicitly confirmed by an administrator, per gateway and model.
export const aiTariffs = pgTable("ai_tariffs", {
  key: text("key").primaryKey(),
  price: jsonb("price").$type<{ inputTomanPerMillion: number; outputTomanPerMillion: number; updatedAt: string }>().notNull(),
  updatedBy: uuid("updated_by").notNull().references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull().default({}),
  encryptedSecret: text("encrypted_secret"),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    email: text("email").notNull().default(""),
    stage: text("stage").notNull().default("general"),
    language: text("language").notNull().default("fa"),
    message: text("message").notNull(),
    status: text("status").$type<"open" | "answered" | "closed">().notNull().default("open"),
    reply: text("reply"),
    repliedBy: uuid("replied_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("support_tickets_user_idx").on(t.userId, t.createdAt),
    index("support_tickets_status_idx").on(t.status, t.createdAt),
  ],
);

export const projectHostingSubscriptions = pgTable("project_hosting_subscriptions", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  cycle: text("cycle").$type<"monthly" | "quarterly" | "semiannual" | "annual">().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  paidToman: bigint("paid_toman", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Phase 2: Workspace & Weighted Credit Engine, AI Usage Logs, and Zarinpal v4 Payment Invoices
export type WorkspacePlanCode = "free" | "starter" | "pro" | "agency";
export type CreditBucket = "monthly" | "topup";
export type CreditLedgerReason = "agent_turn" | "plan_renewal" | "topup_purchase" | "remix_reward" | "loop_refund";
export type WorkspaceBillingCode = "starter" | "pro" | "agency" | "topup_100";
export type PaymentInvoiceStatus = "pending" | "paid" | "failed";

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    planCode: text("plan_code").$type<WorkspacePlanCode>().notNull().default("free"),
    planExpiresAt: timestamp("plan_expires_at", { withTimezone: true }),
    referredByCode: text("referred_by_code"),
    referredAt: timestamp("referred_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("workspaces_owner_idx").on(t.ownerUserId)],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "admin" | "member">().notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("workspace_members_user_idx").on(t.userId)],
);

export const creditWallets = pgTable("credit_wallets", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  monthlyCredits: numeric("monthly_credits", { precision: 14, scale: 4 }).notNull().default("0"),
  topupCredits: numeric("topup_credits", { precision: 14, scale: 4 }).notNull().default("0"),
  reservedCredits: numeric("reserved_credits", { precision: 14, scale: 4 }).notNull().default("0"),
  reservedMonthlyCredits: numeric("reserved_monthly_credits", { precision: 14, scale: 4 }).notNull().default("0"),
  reservedTopupCredits: numeric("reserved_topup_credits", { precision: 14, scale: 4 }).notNull().default("0"),
  topupExpiresAt: timestamp("topup_expires_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    delta: numeric("delta", { precision: 14, scale: 4 }).notNull(),
    bucket: text("bucket").$type<CreditBucket>().notNull(),
    reason: text("reason").$type<CreditLedgerReason>().notNull(),
    referenceId: text("reference_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("credit_ledger_workspace_created_idx").on(t.workspaceId, t.createdAt),
    uniqueIndex("credit_ledger_idempotency_idx").on(t.workspaceId, t.referenceId, t.bucket, t.reason),
  ],
);

export const aiUsageLogs = pgTable(
  "ai_usage_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    provider: text("provider").notNull(),
    providerRequestId: text("provider_request_id"),
    modelName: text("model_name").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    thinkingTokens: integer("thinking_tokens").notNull().default(0),
    actualCostUsd: numeric("actual_cost_usd", { precision: 14, scale: 6 }).notNull().default("0"),
    creditsCharged: numeric("credits_charged", { precision: 14, scale: 4 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_usage_logs_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("ai_usage_logs_project_created_idx").on(t.projectId, t.createdAt),
  ],
);

export const paymentInvoices = pgTable(
  "payment_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    planOrPackCode: text("plan_or_pack_code").$type<WorkspaceBillingCode>().notNull(),
    amountToman: bigint("amount_toman", { mode: "number" }).notNull(),
    fxRateTomanPerUsd: integer("fx_rate_toman_per_usd"),
    fxMarginPercent: numeric("fx_margin_percent", { precision: 5, scale: 2 }).notNull().default("0"),
    amountUsdt: numeric("amount_usdt", { precision: 14, scale: 4 }),
    authority: text("authority").unique(),
    refId: text("ref_id"),
    status: text("status").$type<PaymentInvoiceStatus>().notNull().default("pending"),
    hedgedAt: timestamp("hedged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [index("payment_invoices_workspace_created_idx").on(t.workspaceId, t.createdAt)],
);

export type AffiliateCommissionStatus = "pending" | "approved" | "paid" | "cancelled";

export const affiliateCommissions = pgTable(
  "affiliate_commissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    affiliateUserId: uuid("affiliate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    referredWorkspaceId: uuid("referred_workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .unique()
      .references(() => paymentInvoices.id, { onDelete: "cascade" }),
    commissionToman: bigint("commission_toman", { mode: "number" }).notNull(),
    status: text("status").$type<AffiliateCommissionStatus>().notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [
    index("affiliate_commissions_user_created_idx").on(t.affiliateUserId, t.createdAt),
    index("affiliate_commissions_workspace_idx").on(t.referredWorkspaceId),
  ],
);

export type Workspace = typeof workspaces.$inferSelect;
export type CreditWallet = typeof creditWallets.$inferSelect;
export type CreditLedgerEntry = typeof creditLedger.$inferSelect;
export type AiUsageLog = typeof aiUsageLogs.$inferSelect;
export type PaymentInvoice = typeof paymentInvoices.$inferSelect;
export type AffiliateCommission = typeof affiliateCommissions.$inferSelect;
