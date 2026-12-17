-- Platform overhaul: DB-backed settings (payment gateways + hosting prices), support tickets, and paid managed subdomain hosting subscriptions.

CREATE TABLE IF NOT EXISTS platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  encrypted_secret text,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  email text NOT NULL DEFAULT '',
  stage text NOT NULL DEFAULT 'general',
  language text NOT NULL DEFAULT 'fa',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  reply text,
  replied_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON support_tickets(status, created_at DESC);

CREATE TABLE IF NOT EXISTS project_hosting_subscriptions (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  cycle text NOT NULL CHECK (cycle IN ('monthly', 'quarterly', 'semiannual', 'annual')),
  expires_at timestamptz NOT NULL,
  paid_toman bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE managed_publishes ADD COLUMN IF NOT EXISTS hosting_cycle text;
ALTER TABLE managed_publishes DROP CONSTRAINT IF EXISTS managed_publishes_hosting_cycle_check;
ALTER TABLE managed_publishes ADD CONSTRAINT managed_publishes_hosting_cycle_check
  CHECK (hosting_cycle IS NULL OR hosting_cycle IN ('monthly', 'quarterly', 'semiannual', 'annual'));
ALTER TABLE managed_publishes ADD COLUMN IF NOT EXISTS hosting_expires_at timestamptz;
ALTER TABLE managed_publishes ADD COLUMN IF NOT EXISTS hosting_paid_toman integer NOT NULL DEFAULT 0;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS hosting_cycle text;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_hosting_cycle_check;
ALTER TABLE payments ADD CONSTRAINT payments_hosting_cycle_check
  CHECK (hosting_cycle IS NULL OR hosting_cycle IN ('monthly', 'quarterly', 'semiannual', 'annual'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_kind_check;
ALTER TABLE payments ADD CONSTRAINT payments_kind_check
  CHECK (kind IN ('plan', 'topup', 'wallet', 'hosting'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_kind_shape_check;
ALTER TABLE payments ADD CONSTRAINT payments_kind_shape_check CHECK (
  (kind = 'plan' AND plan IS NOT NULL)
  OR (kind = 'topup' AND (tokens > 0 OR status = 'paid'))
  OR (kind = 'wallet' AND (coalesce(amount_toman, 0) > 0 OR (currency = 'IRT' AND amount > 0)))
  OR (kind = 'hosting' AND project_id IS NOT NULL AND hosting_cycle IN ('monthly', 'quarterly', 'semiannual', 'annual'))
);

CREATE OR REPLACE FUNCTION complete_payment(p_id uuid, p_receipt text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  payment payments%ROWTYPE;
  deposit_toman bigint;
  hosting_days integer;
  next_expiry timestamptz;
  paid_amount bigint;
BEGIN
  SELECT * INTO payment FROM payments WHERE id = p_id FOR UPDATE;
  IF payment.id IS NULL OR payment.status <> 'pending' THEN RETURN; END IF;
  PERFORM id FROM users WHERE id = payment.user_id FOR UPDATE;

  IF payment.kind = 'wallet' THEN
    deposit_toman := CASE
      WHEN payment.currency = 'IRT' THEN payment.amount::bigint
      ELSE COALESCE(payment.amount_toman, 0)
    END;
    IF deposit_toman > 0 THEN
      INSERT INTO wallet_ledger(user_id, amount_toman, kind, reference, payment_id, note)
        VALUES(payment.user_id, deposit_toman, 'deposit', 'payment:' || payment.id::text, payment.id, payment.provider)
        ON CONFLICT (reference) DO NOTHING;
    END IF;
  ELSIF payment.kind = 'hosting' AND payment.project_id IS NOT NULL THEN
    hosting_days := CASE payment.hosting_cycle
      WHEN 'monthly' THEN 30
      WHEN 'quarterly' THEN 90
      WHEN 'semiannual' THEN 180
      WHEN 'annual' THEN 365
      ELSE 30
    END;
    paid_amount := CASE
      WHEN payment.currency = 'IRT' THEN payment.amount::bigint
      ELSE COALESCE(payment.amount_toman, 0)
    END;
    INSERT INTO project_hosting_subscriptions(project_id, cycle, expires_at, paid_toman, updated_at)
      VALUES(
        payment.project_id,
        COALESCE(payment.hosting_cycle, 'monthly'),
        now() + make_interval(days => hosting_days),
        GREATEST(0, paid_amount),
        now()
      )
      ON CONFLICT (project_id) DO UPDATE SET
        cycle = EXCLUDED.cycle,
        expires_at = GREATEST(project_hosting_subscriptions.expires_at, now()) + make_interval(days => hosting_days),
        paid_toman = project_hosting_subscriptions.paid_toman + GREATEST(0, paid_amount),
        updated_at = now()
      RETURNING expires_at INTO next_expiry;
    UPDATE managed_publishes
      SET hosting_cycle = COALESCE(payment.hosting_cycle, 'monthly'),
          hosting_expires_at = next_expiry,
          hosting_paid_toman = COALESCE(hosting_paid_toman, 0) + GREATEST(0, paid_amount::integer),
          updated_at = now()
      WHERE project_id = payment.project_id;
  ELSIF payment.kind = 'topup' THEN
    INSERT INTO token_credit_ledger(user_id, tokens, kind, reference, note)
      VALUES(payment.user_id, payment.tokens, 'purchase', 'payment:' || payment.id::text, payment.provider)
      ON CONFLICT (reference) DO NOTHING;
  ELSE
    INSERT INTO subscriptions(user_id, plan, current_period_end)
      VALUES(payment.user_id, payment.plan, now() + interval '30 days')
      ON CONFLICT (user_id) DO UPDATE SET
        plan = EXCLUDED.plan,
        current_period_end = CASE
          WHEN subscriptions.plan = EXCLUDED.plan AND subscriptions.current_period_end > now()
            THEN subscriptions.current_period_end + interval '30 days'
          ELSE now() + interval '30 days'
        END,
        updated_at = now();
  END IF;

  UPDATE payments
  SET status = 'paid',
      receipt = COALESCE(p_receipt, receipt),
      paid_at = COALESCE(paid_at, now()),
      updated_at = now()
  WHERE id = p_id;
END;
$$;
