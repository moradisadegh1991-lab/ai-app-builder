-- P5-3: atomic pay-as-you-go wallet hold/settle/refund on AI calls beyond plan windows.
ALTER TABLE usage_reservations ADD COLUMN IF NOT EXISTS wallet_funded boolean NOT NULL DEFAULT false;
ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS wallet_funded boolean NOT NULL DEFAULT false;

-- Same signature as 0015: tries plan rolling windows + token credits first; if exhausted,
-- atomically holds `p_amount` Toman from `wallet_ledger` so pay-as-you-go users never stall.
CREATE OR REPLACE FUNCTION reserve_ai_money(
  p_id uuid, p_user uuid, p_project uuid, p_run uuid, p_tokens integer,
  p_window bigint, p_week bigint, p_amount bigint, p_limits jsonb
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  lim bigint;
  used bigint;
  pair record;
  w_balance bigint;
BEGIN
  IF p_amount IS NULL OR p_amount < 1 OR p_limits IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(19871205);
  IF p_project IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE id = p_project AND user_id = p_user) THEN RETURN false; END IF;
  IF p_run IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workflow_runs WHERE id = p_run AND user_id = p_user AND (p_project IS NULL OR project_id = p_project)) THEN RETURN false; END IF;
  IF EXISTS (
    SELECT 1 FROM usage_records u
    WHERE u.used_platform_key AND u.created_at >= now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM usage_reservations x WHERE x.id = u.reservation_id AND x.quota_exempt)
      AND (u.estimated_cost_toman IS NULL OR u.reservation_id IS NULL
           OR NOT EXISTS (SELECT 1 FROM usage_reservations x WHERE x.id = u.reservation_id AND x.reserved_toman IS NOT NULL))
  )
  OR EXISTS (
    SELECT 1 FROM usage_reservations u
    WHERE u.used_platform_key AND NOT u.quota_exempt AND u.state = 'held'
      AND u.created_at >= now() - interval '30 days' AND u.reserved_toman IS NULL
  ) THEN RETURN false; END IF;

  FOR pair IN SELECT * FROM (VALUES
    ('platform_day', 'day'), ('platform_month', 'month'), ('user_day', 'day'), ('user_month', 'month'),
    ('project_day', 'day'), ('project_month', 'month'), ('run', 'run')
  ) AS x(name, period)
  LOOP
    IF NOT (p_limits ? pair.name) OR (p_limits->>pair.name) !~ '^[0-9]{1,12}$' THEN RETURN false; END IF;
    lim := (p_limits->>pair.name)::bigint;
    SELECT coalesce(sum(reserved_toman), 0) INTO used FROM usage_reservations u
    WHERE u.used_platform_key AND NOT u.quota_exempt
      AND u.state <> 'released' AND u.reserved_toman IS NOT NULL
      AND (CASE pair.period WHEN 'day' THEN u.created_at >= now() - interval '1 day' WHEN 'month' THEN u.created_at >= now() - interval '30 days' ELSE true END)
      AND (CASE WHEN pair.name LIKE 'user_%' THEN u.user_id = p_user
                WHEN pair.name LIKE 'project_%' THEN p_project IS NOT NULL AND u.project_id = p_project
                WHEN pair.name = 'run' THEN p_run IS NOT NULL AND u.run_id = p_run ELSE true END);
    IF used + p_amount > lim THEN RETURN false; END IF;
  END LOOP;

  -- First attempt plan rolling windows + consumable token credit ledger.
  IF reserve_ai_usage(p_id, p_user, p_run, p_tokens, true, p_window, p_week) THEN
    UPDATE usage_reservations SET project_id = p_project, reserved_toman = p_amount WHERE id = p_id;
    RETURN true;
  END IF;

  -- Plan windows & token credits are exhausted: try funding directly from the user's Toman wallet.
  PERFORM id FROM users WHERE id = p_user FOR UPDATE;
  SELECT coalesce(sum(amount_toman), 0)::bigint INTO w_balance FROM wallet_ledger WHERE user_id = p_user;
  IF w_balance < p_amount THEN RETURN false; END IF;

  INSERT INTO usage_reservations(id, user_id, project_id, run_id, tokens, reserved_toman, used_platform_key, credit_funded, wallet_funded)
  VALUES (p_id, p_user, p_project, p_run, p_tokens, p_amount, true, true, true);

  INSERT INTO wallet_ledger(user_id, amount_toman, kind, reference, reservation_id, note)
  VALUES (p_user, -p_amount, 'hold', 'usage_hold:' || p_id::text, p_id, 'AI usage hold');

  RETURN true;
END;
$$;
