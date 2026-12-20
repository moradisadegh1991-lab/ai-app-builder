-- Phase 2: Workspace & Weighted Credit Engine, AI Usage Logs, and Zarinpal v4 Payment Invoices
-- Strictly additive migration: does not drop or destructively alter existing user/auth/billing tables.

CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  name text NOT NULL,
  plan_code text NOT NULL DEFAULT 'free' CHECK (plan_code IN ('free', 'starter', 'pro', 'agency')),
  plan_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workspaces_owner_idx ON workspaces(owner_user_id);

-- Supports unlimited team members per workspace.
CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS workspace_members_user_idx ON workspace_members(user_id);

-- Atomic credit wallet per workspace with CHECK constraints preventing negative balances.
CREATE TABLE IF NOT EXISTS credit_wallets (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  monthly_credits numeric(14, 4) NOT NULL DEFAULT 0 CHECK (monthly_credits >= 0),
  topup_credits numeric(14, 4) NOT NULL DEFAULT 0 CHECK (topup_credits >= 0),
  reserved_credits numeric(14, 4) NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
  reserved_monthly_credits numeric(14, 4) NOT NULL DEFAULT 0 CHECK (reserved_monthly_credits >= 0),
  reserved_topup_credits numeric(14, 4) NOT NULL DEFAULT 0 CHECK (reserved_topup_credits >= 0),
  topup_expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reserved_credits = reserved_monthly_credits + reserved_topup_credits)
);

-- Immutable double-entry credit ledger.
CREATE TABLE IF NOT EXISTS credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  delta numeric(14, 4) NOT NULL CHECK (delta <> 0),
  bucket text NOT NULL CHECK (bucket IN ('monthly', 'topup')),
  reason text NOT NULL CHECK (reason IN ('agent_turn', 'plan_renewal', 'topup_purchase', 'remix_reward', 'loop_refund')),
  reference_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credit_ledger_workspace_created_idx ON credit_ledger(workspace_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS credit_ledger_idempotency_idx ON credit_ledger(workspace_id, reference_id, bucket, reason);

CREATE OR REPLACE FUNCTION prevent_credit_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $credit_ledger_immut$
BEGIN
  RAISE EXCEPTION 'credit_ledger is immutable and cannot be updated or deleted';
END;
$credit_ledger_immut$;

DROP TRIGGER IF EXISTS credit_ledger_no_update ON credit_ledger;
CREATE TRIGGER credit_ledger_no_update
  BEFORE UPDATE OR DELETE ON credit_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_credit_ledger_mutation();

-- Exact per-request AI usage & token cache / thinking log.
CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  provider text NOT NULL,
  provider_request_id text,
  model_name text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  cache_read_tokens integer NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens integer NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  thinking_tokens integer NOT NULL DEFAULT 0 CHECK (thinking_tokens >= 0),
  actual_cost_usd numeric(14, 6) NOT NULL DEFAULT 0 CHECK (actual_cost_usd >= 0),
  credits_charged numeric(14, 4) NOT NULL DEFAULT 0 CHECK (credits_charged >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_usage_logs_workspace_created_idx ON ai_usage_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_logs_project_created_idx ON ai_usage_logs(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_logs_provider_req_idx ON ai_usage_logs(provider_request_id) WHERE provider_request_id IS NOT NULL;

-- Zarinpal v4 workspace payment invoices (strictly locked with SELECT ... FOR UPDATE on verify).
CREATE TABLE IF NOT EXISTS payment_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  plan_or_pack_code text NOT NULL CHECK (plan_or_pack_code IN ('starter', 'pro', 'agency', 'topup_100')),
  amount_toman bigint NOT NULL CHECK (amount_toman > 0),
  authority text UNIQUE,
  ref_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  hedged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS payment_invoices_workspace_created_idx ON payment_invoices(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_invoices_unhedged_paid_idx ON payment_invoices(paid_at) WHERE status = 'paid' AND hedged_at IS NULL;

-- Additive columns on projects for workspace ownership, source snapshots, remixing, custom domains, and hosting add-on.
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS files_json jsonb,
  ADD COLUMN IF NOT EXISTS files_s3_key text,
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS remixed_from_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_domain text,
  ADD COLUMN IF NOT EXISTS hosting_addon_active boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS projects_workspace_idx ON projects(workspace_id) WHERE workspace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS projects_public_idx ON projects(is_public, created_at DESC) WHERE is_public = true;
