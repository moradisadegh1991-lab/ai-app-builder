CREATE TABLE IF NOT EXISTS "managed_publishes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL UNIQUE REFERENCES "projects"("id") ON DELETE CASCADE,
  "generation_id" uuid NOT NULL REFERENCES "generation_jobs"("id") ON DELETE CASCADE,
  "subdomain" text NOT NULL UNIQUE,
  "status" text NOT NULL DEFAULT 'live',
  "html" text NOT NULL,
  "bundled_bytes" integer NOT NULL DEFAULT 0,
  "views_count" integer NOT NULL DEFAULT 0,
  "published_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "managed_publishes_subdomain_idx" ON "managed_publishes" ("subdomain");
