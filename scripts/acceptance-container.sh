set -eu
test "$(node -p 'process.versions.node.split(".")[0]')" = 22
node scripts/verify-runtime.mjs
pnpm lint
pnpm test
pnpm build
pnpm db:deploy
pnpm db:seed
node apps/api/dist/src/main.js > /evidence/api.log 2>&1 &
acceptance_api_pid=$!
trap 'kill "$acceptance_api_pid" 2>/dev/null || true' EXIT
node -e 'async function wait(){for(let attempt=0;attempt<60;attempt++){try{if((await fetch("http://127.0.0.1:3100/health")).ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,1000));}throw Error("API readiness timed out");}wait().catch(error=>{console.error(error.message);process.exit(1);});'
pnpm test:integration
pnpm test:extras
for suite in settlement management competitions hall couples notifications moderation risk rewards predictions collection personal_reports membership payments tasks record_lock sharing boss payment_flow cards; do
  node scripts/isolated.mjs "$suite"
done
node -e 'require("node:fs").writeFileSync("/evidence/result.json",JSON.stringify({passed:true,completedAt:new Date().toISOString(),scope:"Isolated Node22 PostgreSQL16 Redis7; local WeChat adapter; no real payment or device verification"},null,2))'
