#!/usr/bin/env bash
# Sourced by deploy-ideaapp-live.sh from the pinned release. The caller supplies pg().
apply_live_finance_migration() {
  local release_dir=$1 before_hash=$2 finance_hash=$3
  [[ "$before_hash" =~ ^[0-9a-f]{64}$ && "$finance_hash" =~ ^[0-9a-f]{64}$ ]] || return 1
  {
    cat <<'SQL'
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT pg_advisory_xact_lock(19871204);
SELECT (
  (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1795000000050 AND hash=:'before_hash')=1
  AND (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1795000000050)=1
  AND NOT EXISTS (
    SELECT 1 FROM drizzle.__drizzle_migrations
    WHERE created_at>1795000000060 OR (created_at=1795000000060 AND hash<>:'finance_hash')
  )
  AND (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1795000000060)<=1
) AS lineage_ok,
NOT EXISTS(SELECT 1 FROM drizzle.__drizzle_migrations WHERE created_at=1795000000060) AS pending
\gset
\if :lineage_ok
\else
DO $guard$ BEGIN RAISE EXCEPTION 'Unexpected migration lineage for the finance release'; END $guard$;
\endif

SET LOCAL ROLE ideaapp_live_owner;
SET LOCAL search_path = public, pg_catalog;
\if :pending
SQL
    cat "$release_dir/drizzle/0020_finance_center.sql"
    cat <<'SQL'
\endif
GRANT SELECT, INSERT ON public.finance_tariffs, public.finance_expenses, public.finance_receipts,
  public.finance_arvan_confirmations TO ideaapp_live_app;
GRANT SELECT, INSERT, UPDATE ON public.finance_quotes, public.finance_arvan_coverage TO ideaapp_live_app;
GRANT SELECT ON public.finance_billable_orders TO ideaapp_live_app;
GRANT USAGE ON SEQUENCE public.finance_tariffs_revision_seq TO ideaapp_live_app;
GRANT EXECUTE ON FUNCTION public.finance_record_receipt(text,uuid,bigint,date,uuid),
  public.finance_confirm_arvan(text,text,text,uuid,date,text,bigint,text,uuid),
  public.finance_record_fulfillment() TO ideaapp_live_app;
RESET ROLE;
\if :pending
INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES (:'finance_hash',1795000000060);
\endif
COMMIT;
SQL
  } | pg -v "before_hash=$before_hash" -v "finance_hash=$finance_hash"
}
