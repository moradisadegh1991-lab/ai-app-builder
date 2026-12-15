-- P5-5: user- and project-level monthly spend caps (Toman) with safe enforcement and 50/80/100% alerts.
ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_spend_cap_toman bigint;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_monthly_spend_cap_check;
ALTER TABLE users ADD CONSTRAINT users_monthly_spend_cap_check
  CHECK (monthly_spend_cap_toman IS NULL OR monthly_spend_cap_toman >= 10000);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS monthly_spend_cap_toman bigint;
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_monthly_spend_cap_check;
ALTER TABLE projects ADD CONSTRAINT projects_monthly_spend_cap_check
  CHECK (monthly_spend_cap_toman IS NULL OR monthly_spend_cap_toman >= 10000);
