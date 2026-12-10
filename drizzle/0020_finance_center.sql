ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS step_key text;
ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS provider_request_id text;
ALTER TABLE usage_reservations ADD COLUMN IF NOT EXISTS attempt_meta jsonb;
CREATE INDEX IF NOT EXISTS usage_records_arvan_request_idx ON usage_records (gateway, provider_request_id, created_at, id) WHERE provider = 'arvan' AND provider_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS usage_records_finance_date_idx ON usage_records (created_at);
CREATE INDEX IF NOT EXISTS usage_reservations_finance_date_idx ON usage_reservations (created_at);
--> statement-breakpoint
-- All financial amounts in these tables are integer Iranian rials (IRR).
CREATE TABLE finance_tariffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  reference text NOT NULL UNIQUE,
  service text NOT NULL CHECK (service IN ('build','publish','hosting','sms','custom')),
  cadence text NOT NULL CHECK (cadence IN ('once','monthly')),
  title text NOT NULL,
  details text NOT NULL,
  min_cost_rial bigint NOT NULL CHECK (min_cost_rial >= 0),
  max_cost_rial bigint NOT NULL CHECK (max_cost_rial >= min_cost_rial),
  min_rial bigint NOT NULL CHECK (min_rial >= 0),
  max_rial bigint NOT NULL CHECK (max_rial >= min_rial),
  margin_bps integer NOT NULL CHECK (margin_bps BETWEEN 0 AND 9999),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (service, cadence, revision)
);
CREATE TABLE finance_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('vps','domain','backup','database','tool','development','support')),
  title text NOT NULL,
  amount_rial bigint NOT NULL CHECK (amount_rial > 0),
  cadence text NOT NULL CHECK (cadence IN ('once','monthly')),
  start_on date NOT NULL,
  end_on date CHECK (end_on IS NULL OR (cadence = 'monthly' AND end_on >= start_on)),
  support_minutes integer CHECK (support_minutes IS NULL OR (category = 'support' AND support_minutes > 0)),
  allocation text NOT NULL CHECK (allocation IN ('direct','monthly_active_projects','unallocated')),
  CHECK (allocation = 'direct' OR project_id IS NULL),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE finance_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  project_id uuid NOT NULL,
  project_name text NOT NULL,
  owner_id uuid NOT NULL,
  tariff_id uuid NOT NULL REFERENCES finance_tariffs(id) ON DELETE RESTRICT,
  tariff_revision bigint NOT NULL,
  currency text NOT NULL DEFAULT 'IRR' CHECK (currency = 'IRR'),
  service text NOT NULL CHECK (service = 'build'),
  scope jsonb NOT NULL,
  project_spec jsonb NOT NULL,
  project_template text NOT NULL,
  min_rial bigint NOT NULL CHECK (min_rial >= 0),
  max_rial bigint NOT NULL CHECK (max_rial >= min_rial),
  agreed_rial bigint NOT NULL CHECK (agreed_rial > 0 AND agreed_rial BETWEEN min_rial AND max_rial),
  monthly_rial bigint NOT NULL DEFAULT 0 CHECK (monthly_rial = 0),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  fulfilled_at timestamptz,
  fulfilled_run_id uuid,
  CHECK ((fulfilled_at IS NULL) = (fulfilled_run_id IS NULL)),
  CHECK (fulfilled_at IS NULL OR accepted_at IS NOT NULL),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, project_id, owner_id)
);
ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS finance_quote_id uuid;
ALTER TABLE workflow_runs ADD CONSTRAINT workflow_finance_owner_fk
  FOREIGN KEY (finance_quote_id, project_id, user_id) REFERENCES finance_quotes(id, project_id, owner_id) ON DELETE CASCADE;
CREATE UNIQUE INDEX workflow_finance_once_idx ON workflow_runs(finance_quote_id) WHERE finance_quote_id IS NOT NULL;
CREATE INDEX finance_quotes_project_idx ON finance_quotes(project_id, created_at);
-- Record a durable sale in the same transaction that finishes the existing code run.
-- The quote keeps its original owner/project identifiers even if a project is later deleted.
CREATE FUNCTION finance_record_fulfillment() RETURNS trigger LANGUAGE plpgsql AS $finance$
BEGIN
  IF NEW.finished_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM generation_jobs j
    WHERE j.id=NEW.id AND j.project_id=NEW.project_id AND j.status='succeeded' AND j.kind='code'
      AND jsonb_typeof(j.files)='array' AND j.files <> '[]'::jsonb
  ) THEN
    UPDATE finance_quotes SET fulfilled_at=NEW.finished_at, fulfilled_run_id=NEW.id
    WHERE id=NEW.finance_quote_id AND accepted_at IS NOT NULL AND fulfilled_at IS NULL;
  END IF;
  RETURN NEW;
END
$finance$;
CREATE TRIGGER finance_record_fulfillment
  AFTER UPDATE OF status ON workflow_runs FOR EACH ROW
  WHEN (NEW.finance_quote_id IS NOT NULL AND NEW.status='succeeded' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION finance_record_fulfillment();
CREATE VIEW finance_billable_orders AS
  SELECT id, project_id, agreed_rial, fulfilled_at AS finished_at
  FROM finance_quotes WHERE fulfilled_at IS NOT NULL;
CREATE TABLE finance_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  quote_id uuid NOT NULL REFERENCES finance_quotes(id) ON DELETE CASCADE,
  amount_rial bigint NOT NULL CHECK (amount_rial > 0),
  received_on date NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX finance_receipts_quote_idx ON finance_receipts(quote_id);
CREATE FUNCTION finance_record_receipt(p_reference text,p_quote uuid,p_amount bigint,p_on date,p_actor uuid)
RETURNS uuid LANGUAGE plpgsql AS $finance$
DECLARE
  approved_amount bigint;
  receipt_id uuid;
BEGIN
  -- Same-order receipts serialize here. The following SELECT sees earlier committed receipts.
  PERFORM 1 FROM finance_quotes WHERE id=p_quote FOR UPDATE;
  SELECT b.agreed_rial INTO approved_amount FROM finance_billable_orders b
    WHERE b.id=p_quote
      AND p_on BETWEEN (b.finished_at at time zone 'Asia/Tehran')::date AND (now() at time zone 'Asia/Tehran')::date;
  IF approved_amount IS NULL OR p_amount <= 0 OR
      p_amount + (SELECT coalesce(sum(amount_rial),0) FROM finance_receipts WHERE quote_id=p_quote) > approved_amount THEN
    RETURN NULL;
  END IF;
  INSERT INTO finance_receipts(reference,quote_id,amount_rial,received_on,created_by)
    VALUES(p_reference,p_quote,p_amount,p_on,p_actor)
    ON CONFLICT(reference) DO NOTHING RETURNING id INTO receipt_id;
  RETURN receipt_id;
END
$finance$;
--> statement-breakpoint
CREATE TABLE finance_arvan_coverage (
  usage_day date NOT NULL,
  model text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('request','day_model')),
  PRIMARY KEY (usage_day, model),
  UNIQUE (usage_day, model, mode)
);
CREATE TABLE finance_arvan_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL,
  line_key text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('request','day_model')),
  -- Audit pointer survives ledger retention or deletion of a user account.
  usage_id uuid UNIQUE,
  usage_day date NOT NULL,
  model text NOT NULL,
  amount_rial bigint NOT NULL CHECK (amount_rial >= 0),
  entered_unit text NOT NULL CHECK (entered_unit IN ('IRR','TOMAN')),
  CHECK ((mode = 'request') = (usage_id IS NOT NULL)),
  FOREIGN KEY (usage_day, model, mode) REFERENCES finance_arvan_coverage(usage_day, model, mode),
  UNIQUE (reference, line_key),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX finance_arvan_single_day_model_idx ON finance_arvan_confirmations(usage_day, model) WHERE mode = 'day_model';
--> statement-breakpoint
-- Roll back a newly acquired coverage bucket when a duplicate document is rejected.
CREATE FUNCTION finance_confirm_arvan(p_reference text,p_line text,p_mode text,p_usage uuid,p_day date,p_model text,p_amount bigint,p_unit text,p_actor uuid)
RETURNS uuid LANGUAGE plpgsql AS $finance$
DECLARE
  confirmed_id uuid;
BEGIN
  INSERT INTO finance_arvan_coverage(usage_day,model,mode) VALUES(p_day,p_model,p_mode)
    ON CONFLICT(usage_day,model) DO UPDATE SET mode=excluded.mode WHERE finance_arvan_coverage.mode=excluded.mode;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  INSERT INTO finance_arvan_confirmations(reference,line_key,mode,usage_id,usage_day,model,amount_rial,entered_unit,created_by)
    VALUES(p_reference,p_line,p_mode,p_usage,p_day,p_model,p_amount,p_unit,p_actor)
    RETURNING id INTO confirmed_id;
  RETURN confirmed_id;
EXCEPTION WHEN unique_violation THEN
  RETURN NULL;
END
$finance$;
