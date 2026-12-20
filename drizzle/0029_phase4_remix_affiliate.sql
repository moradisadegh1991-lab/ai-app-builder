-- Phase 4: Viral Remix Engine & 20% 12-Month Micro-Influencer Affiliate System
-- Strictly additive migration: no destructive changes to existing tables.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS referred_by_code text,
  ADD COLUMN IF NOT EXISTS referred_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_uidx
  ON users(referral_code)
  WHERE referral_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS users_referred_by_code_idx
  ON users(referred_by_code)
  WHERE referred_by_code IS NOT NULL;

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS referred_by_code text,
  ADD COLUMN IF NOT EXISTS referred_at timestamptz;

CREATE INDEX IF NOT EXISTS workspaces_referred_by_code_idx
  ON workspaces(referred_by_code)
  WHERE referred_by_code IS NOT NULL;

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS remix_reward_granted_at timestamptz;

CREATE TABLE IF NOT EXISTS affiliate_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL UNIQUE REFERENCES payment_invoices(id) ON DELETE CASCADE,
  commission_toman bigint NOT NULL CHECK (commission_toman > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE INDEX IF NOT EXISTS affiliate_commissions_user_created_idx
  ON affiliate_commissions(affiliate_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS affiliate_commissions_workspace_idx
  ON affiliate_commissions(referred_workspace_id);
