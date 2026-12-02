#!/bin/sh
# Run only in the dedicated disposable acceptance Compose project.
set -u
mkdir -p /evidence/backend
failed=0
step() {
  name="$1"; shift
  "$@" >"/evidence/backend/$name.log" 2>&1
  result=$?
  printf '%s\t%s\n' "$name" "$result" >> /evidence/backend/status.tsv
  if [ "$result" != 0 ]; then failed=1; fi
}
step migrate pnpm db:deploy
step runtime node scripts/verify-runtime.mjs
step lint pnpm lint
step unit pnpm test
step build pnpm build
step seed pnpm db:seed
node apps/api/dist/src/main.js >/evidence/backend/api.log 2>&1 &
api_pid=$!
trap 'kill "$api_pid" 2>/dev/null || true' EXIT
step readiness node -e 'async function wait(){for(let n=0;n<60;n++){try{if((await fetch("http://127.0.0.1:"+(process.env.PORT||3100)+"/health")).ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error("API timeout")}wait().catch(e=>{console.error(e);process.exit(1)})'
step integration pnpm test:integration
step extras pnpm test:extras
step teams pnpm test:teams
for suite in settlement management competitions hall couples notifications moderation risk rewards predictions collection personal_reports membership payments tasks record_lock sharing boss payment_flow cards; do
  step "$suite" node scripts/isolated.mjs "$suite"
done
step migrate-repeat pnpm db:deploy
step seed-repeat pnpm db:seed
printf '%s\n' "$failed" >/evidence/backend/exit-code
exit "$failed"
