ALTER TABLE "managed_publishes" ADD COLUMN IF NOT EXISTS "showcase_enabled" boolean NOT NULL DEFAULT false;
ALTER TABLE "managed_publishes" ADD COLUMN IF NOT EXISTS "showcase_category" text NOT NULL DEFAULT 'business';
ALTER TABLE "managed_publishes" ADD COLUMN IF NOT EXISTS "showcase_tagline" text;
ALTER TABLE "managed_publishes" ADD COLUMN IF NOT EXISTS "remix_count" integer NOT NULL DEFAULT 0;
ALTER TABLE "managed_publishes" ADD COLUMN IF NOT EXISTS "showcase_published_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "managed_publishes_showcase_idx"
  ON "managed_publishes" ("showcase_enabled", "status", "remix_count" DESC, "views_count" DESC)
  WHERE "showcase_enabled" = true AND "status" = 'live';
