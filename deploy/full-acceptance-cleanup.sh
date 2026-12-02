#!/bin/sh
# Disposable resources from the 2026-11-12 full acceptance run only.
# Never select production/development containers or volumes by a broad prefix.
set -eu
cd /opt/tongtong/acceptance/full-01
mkdir -p evidence
docker ps -a --format '{{.Names}}|{{.Status}}' > evidence/cleanup-before.txt
for name in tongtong-full-core-final tongtong-full-core-retest tongtong-full-final-checks tongtong-full-perf-03 tongtong-full-perf-02 tongtong-full-perf; do
  if docker container inspect "$name" >/dev/null 2>&1; then docker rm -f "$name"; fi
done
docker compose -p tongtong-full-acceptance -f compose.yml --profile native down --volumes
docker ps -a --format '{{.Names}}|{{.Status}}' > evidence/cleanup-after.txt
curl --max-time 10 -fsS http://127.0.0.1:3101/health > evidence/development-final-health.json
docker inspect --format '{{.Image}}|{{.State.Health.Status}}' tongtong-development-api-1 > evidence/development-final-image.txt
docker exec tongtong-development-postgres-1 psql -v ON_ERROR_STOP=1 -U tongtong_demo -d tongtong_demo -Atc 'SELECT count(*) FROM "user"; SELECT count(*) FROM "record";' > evidence/development-final-counts.txt
date -u '+%Y-%m-%dT%H:%M:%SZ' > evidence/cleanup-completed-at.txt
echo 'Removed only isolated acceptance containers/volumes; development and production preserved.'
