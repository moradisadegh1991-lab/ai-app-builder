CREATE TABLE IF NOT EXISTS "custom_domains" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "domain" text NOT NULL UNIQUE,
  "status" text NOT NULL DEFAULT 'pending',
  "verification_token" text NOT NULL,
  "verified_at" timestamp with time zone,
  "last_checked_at" timestamp with time zone,
  "last_error" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "custom_domains_project_idx" ON "custom_domains" ("project_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_analytics_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "event_type" text NOT NULL,
  "path" text NOT NULL DEFAULT '/',
  "host" text,
  "label" text,
  "amount_toman" bigint,
  "visitor_hash" text,
  "referrer" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "project_analytics_project_created_idx"
  ON "project_analytics_events" ("project_id", "created_at");
CREATE INDEX IF NOT EXISTS "project_analytics_project_type_idx"
  ON "project_analytics_events" ("project_id", "event_type", "created_at");
