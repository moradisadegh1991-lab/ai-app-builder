ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "managed_build_owner" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "managed_build_repo" text;
--> statement-breakpoint
ALTER TABLE "build_jobs" ADD COLUMN IF NOT EXISTS "generation_id" uuid REFERENCES "generation_jobs"("id") ON DELETE SET NULL;
ALTER TABLE "build_jobs" ADD COLUMN IF NOT EXISTS "provider" text NOT NULL DEFAULT 'github';
ALTER TABLE "build_jobs" ADD COLUMN IF NOT EXISTS "builder_owner" text;
ALTER TABLE "build_jobs" ADD COLUMN IF NOT EXISTS "builder_repo" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "managed_apk_admissions" (
  "id" uuid PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "plan_id" text NOT NULL,
  "build_job_id" uuid REFERENCES "build_jobs"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "managed_apk_admissions_user_created_idx"
  ON "managed_apk_admissions" ("user_id", "created_at");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION admit_managed_apk_build(
  p_id uuid,
  p_user uuid,
  p_project uuid,
  p_plan text,
  p_limit integer
)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE used bigint;
BEGIN
  IF p_limit IS NULL OR p_limit < 0 THEN RETURN false; END IF;
  PERFORM id FROM users WHERE id = p_user FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM projects WHERE id = p_project AND user_id = p_user) THEN
    RETURN false;
  END IF;
  SELECT count(*) INTO used
  FROM managed_apk_admissions
  WHERE user_id = p_user
    AND created_at >= now() - interval '30 days';
  IF used >= p_limit THEN RETURN false; END IF;
  INSERT INTO managed_apk_admissions (id, user_id, project_id, plan_id)
  VALUES (p_id, p_user, p_project, p_plan);
  RETURN true;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION admit_free_build(p_id uuid, p_user uuid, p_project uuid, p_trigger text, p_limit integer)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE used bigint;
BEGIN
  IF p_limit IS NULL OR p_limit < 0 OR p_trigger NOT IN ('push','dispatch') THEN RETURN false; END IF;
  PERFORM id FROM users WHERE id = p_user FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM projects WHERE id = p_project AND user_id = p_user) THEN RETURN false; END IF;
  SELECT (SELECT count(*) FROM build_admissions WHERE user_id = p_user AND created_at >= now() - interval '30 days') +
         (SELECT count(*) FROM build_jobs b JOIN projects p ON p.id = b.project_id
          WHERE p.user_id = p_user AND p.template <> 'web' AND b.provider <> 'managed'
            AND b.created_at >= now() - interval '30 days'
            AND NOT EXISTS (SELECT 1 FROM build_admissions a WHERE a.build_job_id = b.id)) INTO used;
  IF used >= p_limit THEN RETURN false; END IF;
  INSERT INTO build_admissions(id, user_id, project_id, trigger) VALUES(p_id, p_user, p_project, p_trigger);
  RETURN true;
END;
$$;
