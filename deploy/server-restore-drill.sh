#!/bin/sh
# Restore into a NEW database only. Never restore over the application database.
set -eu
umask 077
cd /opt/tongtong/current
compose() { docker compose --env-file /opt/tongtong/shared/images.env -f deploy/docker-compose.server.yml "$@"; }
restore_db="tongtong_drill_$(date -u +%s)_$$"
evidence=$(mktemp -d /opt/tongtong/backups/drill.XXXXXX)
created=false
cleanup() {
  if [ "$created" = true ]; then compose exec -T postgres dropdb -U tongtong "$restore_db"; fi
}
trap cleanup EXIT
compose exec -T postgres pg_dump -U tongtong -d tongtong --format=custom --no-owner --no-acl > "$evidence/source.dump"
cat > "$evidence/digest.sql" <<'SQL'
SELECT format('SELECT %L, count(*), md5(coalesce(string_agg(row_to_json(t)::text, E''\n'' ORDER BY row_to_json(t)::text), '''')) FROM public.%I t;', tablename, tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SQL
compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U tongtong -d tongtong < "$evidence/digest.sql" > "$evidence/before.txt"
compose exec -T postgres createdb -U tongtong "$restore_db"
created=true
compose exec -T postgres pg_restore -U tongtong --exit-on-error --no-owner --no-acl -d "$restore_db" < "$evidence/source.dump"
compose exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U tongtong -d "$restore_db" < "$evidence/digest.sql" > "$evidence/after.txt"
cmp "$evidence/before.txt" "$evidence/after.txt"
test -s "$evidence/after.txt"
sha256sum "$evidence/source.dump" > "$evidence/source.dump.sha256"
echo "Restore drill passed: $(wc -l < "$evidence/after.txt") tables; evidence: $evidence"
