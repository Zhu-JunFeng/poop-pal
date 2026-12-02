// Only loopback local accounts; never create fixtures in production.
import assert from 'node:assert/strict';
const base='http://127.0.0.1:3100/api/v1',suffix=crypto.randomUUID().slice(0,12);
async function call(path,token,method='GET',body,key=crypto.randomUUID()){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'Idempotency-Key':key},body:method==='GET'?undefined:JSON.stringify(body||{})});return {status:r.status,...await r.json()};}
const health=await call('/health','');assert.equal(health.data.env,'local');
const a=(await call('/auth/login','','POST',{code:'local:http-owner-'+suffix})).data;
const b=(await call('/auth/login','','POST',{code:'local:http-buddy-'+suffix})).data;
const team=(await call('/teams',a.token,'POST',{name:'HTTP隔离验收队',type:'pal'})).data;
assert.equal((await call('/teams/join',b.token,'POST',{code:team.code})).code,0);
const path='/teams/'+team.team.id+'/messages',id=crypto.randomUUID(),body={clientId:id,text:'请求重放验收'};
const sent=await call(path,b.token,'POST',body,id);assert.equal(sent.code,0);
const retry=await call(path,b.token,'POST',body,id);assert.equal(retry.data.id,sent.data.id);
assert.equal((await call('/me/team-chat/unread',a.token)).data.total,1);
assert.equal((await call('/me/team-chat/unread',b.token)).data.total,0);
assert.equal((await call('/teams/'+team.team.id+'/leave',b.token,'POST',{})).code,0);
assert.equal((await call(path,b.token,'POST',body,id)).status,403);
assert.equal((await call(path,b.token)).status,403);
console.log('PASS: HTTP real local login, join, send, duplicate, unread and post-leave replay denied');
