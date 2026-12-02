import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base=process.env.TEST_API_BASE||'http://127.0.0.1:3107/api/v1';
if(!base.startsWith('http://127.0.0.1:'))throw Error('Local test only');
async function call(path,token,body){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'Idempotency-Key':randomUUID()},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};}
const a=(await call('/auth/login',null,{code:'local:diary-'+randomUUID().slice(0,8)})).data;
const b=(await call('/auth/login',null,{code:'local:diary-'+randomUUID().slice(0,8)})).data;
assert.ok(a.token&&b.token);
const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const midnight=new Date(today+'T00:00:00+08:00');
for(const ts of [new Date(+midnight+60000),new Date(+midnight+120000)]){const r=await call('/records/backfill',a.token,{shape:1,ts:ts.toISOString(),durationS:0});assert.equal(r.code,0,JSON.stringify(r));}
assert.equal((await call('/records/backfill',a.token,{shape:2,ts:new Date(+midnight-3600000).toISOString()})).code,0);
const daily=await call('/records?date='+today+'&limit=1',a.token);assert.equal(daily.data.count,2);assert.equal(daily.data.items.length,1);assert.equal(daily.data.items[0].durationS,0);
const next=await call('/records?date='+today+'&limit=1&cursor='+daily.data.nextCursor,a.token);assert.equal(next.data.items.length,1);assert.notEqual(next.data.items[0].id,daily.data.items[0].id);assert.equal(next.data.nextCursor,null);
const month=await call('/records/calendar?month='+today.slice(0,7),a.token);assert.equal(month.data.days.find(d=>d.date===today).count,2);
const other=await call('/records/calendar?month='+today.slice(0,7),b.token);assert.equal(other.data.days.length,0);
assert.notEqual((await call('/records?date=2026-02-30',a.token)).code,0);
assert.notEqual((await call('/records/calendar?month=2026-13',a.token)).code,0);
assert.equal((await call('/records/calendar?month='+today.slice(0,7))).status,401);
console.log('Diary integration passed: midnight, count, pagination, zero, ownership, invalid dates, authentication. Isolated local test accounts retained.');
