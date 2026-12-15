-- P5-1: purchased and granted tokens are a consumable balance in an append-only ledger.
-- Before this migration a top-up permanently raised every rolling 5-hour and 7-day limit.
-- Credit-funded usage is excluded from rolling plan windows so it is never charged twice.
ALTER TABLE usage_reservations ADD COLUMN IF NOT EXISTS credit_funded boolean NOT NULL DEFAULT false;
ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS credit_funded boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS token_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Positive entries add balance; negative entries consume it. The balance is the sum.
  tokens bigint NOT NULL CHECK (tokens <> 0),
  kind text NOT NULL CHECK (kind IN ('purchase','grant','legacy_bonus','consume','settle','refund')),
  -- Idempotency key: a payment, grant, or reservation is applied at most once.
  reference text NOT NULL UNIQUE,
  reservation_id uuid,
  note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind IN ('purchase','grant','legacy_bonus') AND tokens > 0) OR kind IN ('consume','settle','refund'))
);
CREATE INDEX IF NOT EXISTS token_credit_ledger_user_idx ON token_credit_ledger(user_id, created_at);
--> statement-breakpoint
-- Same signature as 0007; reserve_ai_money keeps calling this function unchanged.
-- When a platform-key call would exceed the plan's rolling windows, it is admitted only if
-- the user's credit balance covers the whole reservation, which is debited atomically.
CREATE OR REPLACE FUNCTION reserve_ai_usage(p_id uuid, p_user uuid, p_run uuid, p_tokens integer,
  p_platform boolean, p_window bigint, p_week bigint) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE used_window bigint; used_week bigint; run_limit integer; run_used bigint;
  balance bigint; funded boolean := false;
BEGIN
  IF p_tokens < 1 THEN RAISE EXCEPTION 'Invalid token reservation'; END IF;
  -- The user row lock serializes window checks and credit debits for the same user.
  PERFORM id FROM users WHERE id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_run IS NOT NULL THEN
    SELECT max_tokens INTO run_limit FROM workflow_runs WHERE id=p_run AND user_id=p_user AND status='running';
    IF run_limit IS NULL THEN RETURN false; END IF;
    SELECT coalesce(sum(tokens),0) INTO run_used FROM usage_reservations WHERE run_id=p_run AND state<>'released';
    IF run_used+p_tokens>run_limit THEN RETURN false; END IF;
  END IF;
  IF p_platform THEN
    SELECT coalesce(sum(input_tokens+output_tokens),0) INTO used_window FROM usage_records
      WHERE user_id=p_user AND used_platform_key AND NOT credit_funded AND created_at>=now()-interval '5 hours';
    SELECT used_window+coalesce(sum(tokens),0) INTO used_window FROM usage_reservations
      WHERE user_id=p_user AND used_platform_key AND NOT credit_funded AND state='held' AND created_at>=now()-interval '5 hours';
    SELECT coalesce(sum(input_tokens+output_tokens),0) INTO used_week FROM usage_records
      WHERE user_id=p_user AND used_platform_key AND NOT credit_funded AND created_at>=now()-interval '7 days';
    SELECT used_week+coalesce(sum(tokens),0) INTO used_week FROM usage_reservations
      WHERE user_id=p_user AND used_platform_key AND NOT credit_funded AND state='held' AND created_at>=now()-interval '7 days';
    IF used_window+p_tokens>p_window OR used_week+p_tokens>p_week THEN
      SELECT coalesce(sum(tokens),0) INTO balance FROM token_credit_ledger WHERE user_id=p_user;
      IF balance < p_tokens THEN RETURN false; END IF;
      funded := true;
    END IF;
  END IF;
  INSERT INTO usage_reservations(id,user_id,run_id,tokens,used_platform_key,credit_funded)
    VALUES(p_id,p_user,p_run,p_tokens,p_platform,funded);
  IF funded THEN
    INSERT INTO token_credit_ledger(user_id,tokens,kind,reference,reservation_id)
      VALUES(p_user,-p_tokens,'consume','consume:'||p_id::text,p_id);
  END IF;
  RETURN true;
END;
$$;
