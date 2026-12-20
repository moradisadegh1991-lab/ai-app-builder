-- Phase 1: LiteLLM AI Gateway exact token caching & AvalAI transaction reconciliation columns
ALTER TABLE usage_records
  ADD COLUMN IF NOT EXISTS cached_input_tokens integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cache_write_tokens integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS thinking_tokens integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reconciled_cost_usd_micros bigint,
  ADD COLUMN IF NOT EXISTS reconciled_cost_toman bigint,
  ADD COLUMN IF NOT EXISTS reconciled_at timestamptz;

CREATE INDEX IF NOT EXISTS usage_records_pending_reconcile_idx
  ON usage_records (created_at)
  WHERE gateway = 'litellm' AND provider_request_id IS NOT NULL AND reconciled_at IS NULL;
