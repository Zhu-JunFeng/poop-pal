#!/bin/sh
# This script deliberately cannot operate on the development/production projects.
set -eu
cd /opt/tongtong/acceptance/full-01
compose() { docker compose -f compose.yml "$@"; }
source_db=${RESTORE_SOURCE_DB:-acceptance}
case "$source_db" in acceptance|acceptance_perf02|acceptance_final) ;; *) echo 'Not an acceptance database'; exit 1;; esac
mkdir -p evidence/restore
test "$(compose exec -T postgres psql -XAt -U acceptance -d "$source_db" -c 'SELECT current_database()' </dev/null)" = "$source_db"
# The API must be stopped while comparing a consistent source and restored digest.
if [ "$source_db" = acceptance ]; then compose --profile native stop api; fi
compose exec -T postgres pg_dump -U acceptance -d "$source_db" --format=custom --no-owner --no-acl > evidence/restore/source.dump
cat > evidence/restore/digest.sql <<'SQL'
SELECT format('SELECT %L, count(*), md5(coalesce(string_agg(row_to_json(t)::text, E''\n'' ORDER BY row_to_json(t)::text), '''')) FROM %I.%I t;', schemaname||'.'||tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY schemaname,tablename
\gexec
SQL
compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U acceptance -d "$source_db" < evidence/restore/digest.sql > evidence/restore/before.txt
restore_db="acceptance_restore_$(date +%s)"
compose exec -T postgres createdb -U acceptance "$restore_db" </dev/null
trap 'compose exec -T postgres dropdb -U acceptance "$restore_db" </dev/null' EXIT
compose exec -T postgres pg_restore -U acceptance --exit-on-error --no-owner --no-acl -d "$restore_db" < evidence/restore/source.dump
compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U acceptance -d "$restore_db" < evidence/restore/digest.sql > evidence/restore/after.txt
cmp evidence/restore/before.txt evidence/restore/after.txt
sha256sum evidence/restore/source.dump > evidence/restore/source.dump.sha256
printf 'PASS: populated backup and restore, %s tables\n' "$(wc -l < evidence/restore/after.txt)" > evidence/restore/result.txt
if [ "${RESTORE_ONLY:-false}" = true ]; then exit 0; fi
sh /opt/tongtong/acceptance/full-01/full-acceptance-restart.sh
