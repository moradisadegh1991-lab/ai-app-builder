#!/usr/bin/env bash
# Restore a production archive into a disposable local database and verify the
# legacy quota reconciliation there. Never connects to the live app database.
set -Eeuo pipefail
umask 077

dump=${1:?Usage: verify-legacy-quota-reconcile.sh /absolute/path/to/backup.dump}
app=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
migration="$app/drizzle/0015_legacy_quota_reconcile.sql"
[[ $(id -u) == 0 && "$dump" == /* && -s "$dump" && -f "$migration" ]] || {
  echo 'Run as root with an absolute, readable backup path and the staged migration.' >&2
  exit 1
}
pg_restore --list "$dump" >/dev/null
db_bytes=$(runuser -u postgres -- psql -X -Atqc "select pg_database_size('idea2app')")
data_dir=$(runuser -u postgres -- psql -X -Atqc 'show data_directory')
free_bytes=$(df -B1 --output=avail "$data_dir" | tail -n 1 | tr -d ' ')
[[ "$db_bytes" =~ ^[0-9]+$ && "$free_bytes" =~ ^[0-9]+$ ]] || {
  echo 'Could not verify free space for the restored copy.' >&2
  exit 1
}
if (( free_bytes < db_bytes * 2 + 536870912 )); then
  echo 'Insufficient free space for a disposable restored copy; use another PostgreSQL volume.' >&2
  exit 1
fi
probe="ideaapp_quota_probe_$$"
cleanup() { runuser -u postgres -- dropdb --if-exists --force "$probe" >/dev/null 2>&1 || true; }
trap cleanup EXIT
runuser -u postgres -- createdb --template=template0 "$probe"
# Root opens the private archive; pg_restore receives it on stdin as postgres.
runuser -u postgres -- pg_restore --format=custom --no-owner --no-acl --dbname="$probe" < "$dump"
psql_probe() { runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d "$probe" "$@"; }
latest=$(psql_probe -Atqc 'select max(created_at) from drizzle.__drizzle_migrations')
[[ "$latest" == 1795000000009 ]] || { echo "Unexpected restored migration head: $latest" >&2; exit 1; }
before=$(psql_probe -Atqc "select string_agg(hash || ':' || created_at, ',' order by id) from drizzle.__drizzle_migrations")
hash=$(sha256sum "$migration")
hash=${hash%% *}
psql_probe --single-transaction \
  -c 'select pg_advisory_xact_lock(19871204)' \
  -f - \
  -c "insert into drizzle.__drizzle_migrations(hash,created_at) values ('$hash',1795000000010)" \
  < "$migration" >/dev/null
after=$(psql_probe -Atqc "select string_agg(hash || ':' || created_at, ',' order by id) from drizzle.__drizzle_migrations where created_at<1795000000010")
[[ "$before" == "$after" ]] || { echo 'Historical migration ledger changed.' >&2; exit 1; }
recorded=$(psql_probe -Atqc "select count(*) from drizzle.__drizzle_migrations where created_at=1795000000010 and hash='$hash'")
[[ "$recorded" == 1 ]] || { echo 'New migration ledger entry missing.' >&2; exit 1; }
psql_probe -Atqc "select 1 from information_schema.columns where table_schema='public' and table_name='usage_reservations' and column_name='quota_exempt'" | grep -qx 1
psql_probe -Atqc "select to_regprocedure('public.reserve_ai_usage_exempt(uuid,uuid,uuid,uuid,integer,boolean,bigint)') is not null and to_regprocedure('public.reserve_ai_money(uuid,uuid,uuid,uuid,integer,bigint,bigint,bigint,jsonb)') is not null" | grep -qx t
remaining=$(psql_probe -Atqc "select count(*) from usage_reservations r join users u on u.id=r.user_id where lower(u.email)='moradisadegh1991@gmail.com' and r.used_platform_key and not r.quota_exempt")
[[ "$remaining" == 0 ]] || { echo "Developer reservations not reconciled: $remaining" >&2; exit 1; }
psql_probe >/dev/null <<'SQL'
BEGIN;
DO $verify$
DECLARE developer uuid; allowed boolean; legacy_id uuid := gen_random_uuid();
        legacy_result text; legacy_flag boolean;
BEGIN
  SELECT id INTO developer FROM users WHERE lower(email)='moradisadegh1991@gmail.com' LIMIT 1;
  IF developer IS NULL THEN
    INSERT INTO users(email) VALUES ('moradisadegh1991@gmail.com') RETURNING id INTO developer;
  END IF;
  SELECT reserve_ai_usage_exempt(gen_random_uuid(),developer,NULL,NULL,100,true,1000) INTO allowed;
  IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'developer reservation rejected'; END IF;
  -- The installed pre-upgrade app must still be able to reserve after a code rollback.
  SELECT admit_ai_request(legacy_id,developer,NULL,NULL,100,100000,100000,100,
    '{}'::jsonb,'quota-probe','architect',true) INTO legacy_result;
  SELECT quota_exempt INTO legacy_flag FROM usage_reservations WHERE id=legacy_id;
  IF legacy_result IS DISTINCT FROM 'allowed' OR legacy_flag IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'legacy developer reservation is not rollback compatible';
  END IF;
END;
$verify$;
ROLLBACK;
SQL
echo 'Restored-copy check passed: legacy ledger preserved, column present, both reservation paths admitted, rollback path marked exempt.'
