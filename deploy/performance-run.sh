#!/bin/sh
# Server-only, named disposable database. Existing development data is never selected.
set -eu
run=${1:?run name}; image=${2:?image}; mode=${3:-capacity}
redis_db=${4:-4}
case "$redis_db" in 4|5|6|7|8|9) ;; *) echo 'Use a dedicated performance Redis database 4-9'; exit 2;; esac
case "$run" in *[!a-z0-9_]*) exit 2;; esac
cd /opt/tongtong/performance/20261112
mkdir -p "evidence/$run"
export ACCEPTANCE_EVIDENCE_DIR=/opt/tongtong/performance/20261112/evidence
docker compose -p tongtong-performance -f source/deploy/docker-compose.full-acceptance.yml up -d postgres redis
warm=30; seconds=300; writes=20
if [ "$mode" = diagnostic ]; then warm=10; seconds=20; writes=5; fi
gate=/evidence/capacity-ready
if [ "$mode" = diagnostic ]; then gate=; fi
docker run --name "tongtong-perf-$run" --network container:tongtong-performance-postgres-1 --memory 768m \
 -e APP_ENV=local -e WX_MOCK=true -e WX_APPID=wx1a2269f86744bbdf \
 -e JWT_SECRET=performance-isolated-never-production \
 -e "DATABASE_URL=postgresql://acceptance:acceptance_only@127.0.0.1:5432/perf_$run?schema=performance_run&connection_limit=12" \
 -e "REDIS_URL=redis://127.0.0.1:6379/$redis_db" -e PERFORMANCE_DIAGNOSTICS=true \
 -e "PERFORMANCE_OUTPUT=/evidence/$run" -e "PERF_WARMUP_SECONDS=$warm" -e "PERF_SECONDS=$seconds" -e "PERF_WRITE_QPS=$writes" \
 -e "PERF_READY_FILE=$gate" -v "$PWD/source/scripts/full-performance.cjs:/app/scripts/full-performance.cjs:ro" \
 -v "$PWD/evidence:/evidence" "$image" sh -ec 'pnpm db:deploy && pnpm db:seed && node scripts/full-performance.cjs' > "evidence/$run/runner.log" 2>&1 &
runner=$!
while kill -0 "$runner" 2>/dev/null; do
 {
  date -u '+%Y-%m-%dT%H:%M:%SZ'
  free -m
  docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}'
  docker exec tongtong-performance-postgres-1 psql -U acceptance -d acceptance -Atc "SELECT datname,state,wait_event_type,wait_event,count(*),max(extract(epoch from clock_timestamp()-xact_start)) FROM pg_stat_activity WHERE datname LIKE 'perf_%' GROUP BY 1,2,3,4;"
 } >> "evidence/$run/resources.log" 2>&1
 if [ "$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)" -lt 153600 ] || ! curl --max-time 3 -fsS http://127.0.0.1:3101/health >/dev/null; then
  echo 'Existing-service/resource guard STOP' >> "evidence/$run/resources.log"
  touch "evidence/$run/STOP"
 fi
 sleep 2
done
wait "$runner"
