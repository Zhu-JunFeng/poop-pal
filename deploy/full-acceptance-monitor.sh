#!/bin/sh
set -u
cd "${ACCEPTANCE_RUN_DIR:-/opt/tongtong/acceptance/full-01}"
mkdir -p evidence/performance
failures=0
while [ ! -f evidence/performance/result.json ]; do
  date -u '+%Y-%m-%dT%H:%M:%SZ'
  free -m
  docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.PIDs}}'
  available=$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)
  if [ "$available" -lt 153600 ] || ! curl --max-time 3 -fsS http://127.0.0.1:3101/health >/dev/null; then failures=$((failures+1)); else failures=0; fi
  if [ "$failures" -ge 3 ]; then
    echo 'Resource/development-health guard requested STOP'
    touch evidence/performance/STOP
    exit 1
  fi
  sleep 5
done
