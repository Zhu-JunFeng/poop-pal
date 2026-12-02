#!/bin/sh
set -eu
cd /opt/tongtong/acceptance/full-01
compose() { docker compose -f compose.yml "$@"; }
compose exec -T postgres psql -XAt -U acceptance -d acceptance -c 'select count(*),md5(string_agg(row_to_json(r)::text,chr(10) order by id)) from public.record r' </dev/null > evidence/restart-before.txt
# Shared network namespaces must be recreated after the owner restarts.
# Production/development use separate service networks and do not need this sequence.
compose --profile native stop api redis
compose restart postgres
compose --profile native up -d --force-recreate redis api
for attempt in $(seq 1 30); do
  if curl --max-time 2 -fsS http://127.0.0.1:3103/health > evidence/restart-health.json; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:3103/health > evidence/restart-health.json
compose exec -T postgres psql -XAt -U acceptance -d acceptance -c 'select count(*),md5(string_agg(row_to_json(r)::text,chr(10) order by id)) from public.record r' </dev/null > evidence/restart-after.txt
cmp evidence/restart-before.txt evidence/restart-after.txt
echo 'PASS: API/PG/Redis recovered; record count and digest unchanged'
