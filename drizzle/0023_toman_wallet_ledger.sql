-- P5-2b: append-only Toman wallet ledger for pay-as-you-go balance and online/crypto deposits.
CREATE TABLE IF NOT EXISTS wallet_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Positive entries deposit/grant/refund; negative entries hold/consume. Balance is SUM(amount_toman).
  amount_toman bigint NOT NULL CHECK (amount_toman <> 0),
  kind text NOT NULL CHECK (kind IN ('deposit','grant','hold','settle','refund','adjust')),
  -- Idempotency key so a payment, admin grant, or usage settlement is applied at most once.
  reference text NOT NULL UNIQUE,
  payment_id uuid REFERENCES payments(id) ON DELETE SET NULL,
  reservation_id uuid,
  note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind IN ('deposit','grant') AND amount_toman > 0) OR kind IN ('hold','settle','refund','adjust'))
);
CREATE INDEX IF NOT EXISTS wallet_ledger_user_idx ON wallet_ledger(user_id, created_at);

-- Allow payments.kind = 'wallet' for Zarinpal & crypto wallet top-ups.
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_kind_check;
ALTER TABLE payments ADD CONSTRAINT payments_kind_check CHECK (kind IN ('plan','topup','wallet'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_kind_shape_check;
ALTER TABLE payments ADD CONSTRAINT payments_kind_shape_check CHECK (
  (kind = 'plan' AND plan IS NOT NULL)
  OR (kind = 'topup' AND (tokens > 0 OR status = 'paid'))
  OR (kind = 'wallet' AND (coalesce(amount_toman, 0) > 0 OR (currency = 'IRT' AND amount > 0)))
);

-- Extend complete_payment so kind='wallet' credits wallet_ledger atomically and idempotently.
CREATE OR REPLACE FUNCTION complete_payment(p_id uuid, p_receipt text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  payment payments%ROWTYPE;
  deposit_toman bigint;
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
      updated_at = now()
  WHERE id = p_id;
END;
$$;
