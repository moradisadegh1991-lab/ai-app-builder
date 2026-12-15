-- P5-2a: one payments ledger for bank-gateway and crypto purchases of plans and token packs.
-- Crypto orders previously lived in a JSON config file (not transactional, capped, lost on restart).
ALTER TABLE payments ALTER COLUMN plan DROP NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'plan';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS tokens bigint;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS network text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS amount_toman bigint;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
-- Historic crypto token-pack rows were stored with plan='free'; they were already credited.
UPDATE payments SET kind='topup' WHERE provider='crypto' AND plan='free' AND kind='plan';
ALTER TABLE payments ADD CONSTRAINT payments_kind_check CHECK (kind IN ('plan','topup'));
ALTER TABLE payments ADD CONSTRAINT payments_kind_shape_check CHECK (
  (kind='plan' AND plan IS NOT NULL) OR (kind='topup' AND (tokens > 0 OR status='paid'))
);
CREATE INDEX IF NOT EXISTS payments_pending_crypto_idx ON payments(created_at) WHERE provider='crypto' AND status='pending';
--> statement-breakpoint
-- Marks a pending payment paid exactly once, then grants its plan or credits its token pack.
CREATE OR REPLACE FUNCTION complete_payment(p_id uuid, p_receipt text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE payment payments%ROWTYPE;
BEGIN
  SELECT * INTO payment FROM payments WHERE id=p_id FOR UPDATE;
  IF payment.id IS NULL OR payment.status<>'pending' THEN RETURN; END IF;
  PERFORM id FROM users WHERE id=payment.user_id FOR UPDATE;
  IF payment.kind='topup' THEN
    INSERT INTO token_credit_ledger(user_id,tokens,kind,reference,note)
      VALUES(payment.user_id,payment.tokens,'purchase','payment:'||payment.id::text,payment.provider)
      ON CONFLICT (reference) DO NOTHING;
  ELSE
    INSERT INTO subscriptions(user_id,plan,current_period_end)
      VALUES(payment.user_id,payment.plan,now()+interval '30 days')
      ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan,
        current_period_end=(CASE WHEN subscriptions.plan=excluded.plan AND subscriptions.current_period_end>now()
          THEN subscriptions.current_period_end ELSE now() END)+interval '30 days',updated_at=now();
  END IF;
  UPDATE payments SET status='paid',receipt=coalesce(p_receipt,receipt),paid_at=now(),updated_at=now() WHERE id=p_id;
END;
$$;
