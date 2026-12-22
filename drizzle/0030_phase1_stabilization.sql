-- Phase 1 Stabilization & Redesign:
-- 1. Free Trial (1 product OR 7 days) persistent counters on users (survives project deletion).
-- 2. Locked FX exchange rate, margin, and USDT amount on payment_invoices.
-- 3. Infrastructure vs. Code error classification on build_jobs.
-- Strictly additive migration.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS free_products_consumed integer NOT NULL DEFAULT 0 CHECK (free_products_consumed >= 0),
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_expires_at timestamptz;

ALTER TABLE payment_invoices
  ADD COLUMN IF NOT EXISTS fx_rate_toman_per_usd integer CHECK (fx_rate_toman_per_usd IS NULL OR fx_rate_toman_per_usd > 0),
  ADD COLUMN IF NOT EXISTS fx_margin_percent numeric(5, 2) NOT NULL DEFAULT 0 CHECK (fx_margin_percent >= 0),
  ADD COLUMN IF NOT EXISTS amount_usdt numeric(14, 4) CHECK (amount_usdt IS NULL OR amount_usdt > 0);

ALTER TABLE build_jobs
  ADD COLUMN IF NOT EXISTS error_category text CHECK (error_category IS NULL OR error_category IN ('infra_error', 'code_error'));
