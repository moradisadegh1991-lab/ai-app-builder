-- Developer quota-exempt reservation that still records platform-key usage and
-- estimated cost, while verifying user, project, and active workflow ownership.
CREATE OR REPLACE FUNCTION reserve_ai_usage_exempt(
  p_id uuid,
  p_user uuid,
  p_project uuid,
  p_run uuid,
  p_tokens integer,
  p_platform boolean,
  p_amount bigint DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  IF p_tokens < 1 THEN RAISE EXCEPTION 'Invalid token reservation'; END IF;
  IF p_amount IS NOT NULL AND p_amount < 0 THEN RAISE EXCEPTION 'Invalid toman reservation'; END IF;
  PERFORM id FROM users WHERE id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_project IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE id=p_project AND user_id=p_user) THEN
    RETURN false;
  END IF;
  IF p_run IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM workflow_runs
    WHERE id=p_run AND user_id=p_user AND status='running'
      AND (p_project IS NULL OR project_id=p_project)
  ) THEN
    RETURN false;
  END IF;
  INSERT INTO usage_reservations(id, user_id, project_id, run_id, tokens, used_platform_key, reserved_toman)
    VALUES(p_id, p_user, p_project, p_run, p_tokens, p_platform, p_amount);
  RETURN true;
END;
$$;
