#!/bin/sh
set -u
node apps/api/dist/src/main.js >/evidence/backend/core-retest-api.log 2>&1 &
api_pid=$!
trap 'kill "$api_pid" 2>/dev/null || true' EXIT
node -e 'async function wait(){for(let n=0;n<60;n++){try{if((await fetch("http://127.0.0.1:"+process.env.PORT+"/health")).ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}process.exit(1)}wait()' || exit 1
pnpm test:integration >/evidence/backend/integration-retest.log 2>&1
result=$?
printf 'integration-retest\t%s\n' "$result" >>/evidence/backend/status.tsv
exit "$result"
