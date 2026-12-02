import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
const base='http://127.0.0.1:3102/api/v1',checks=[];
async function api(path,method='GET',data,token,idempotency=randomUUID()){
 const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(method!=='GET'?{'Idempotency-Key':idempotency}:{})},...(data?{body:JSON.stringify(data)}:{})});
 const body=await response.json();assert.equal(response.status,200,path+': '+body.message);assert.equal(body.code,0);return body.data;
}
const health=await api('/health');assert.equal(health.db,'ok');assert.equal(health.redis,'ok');assert.equal(health.env,'local');checks.push('SSH tunnel reaches server API, PostgreSQL and Redis');
const main=await api('/auth/login','POST',{code:'local:party-demo-01'});
const me=await api('/me','GET',undefined,main.token);assert.equal(me.user.nickname,'通通体验官·测试');
const history=await api('/records?limit=50','GET',undefined,main.token);assert(history.count>=14);assert.equal(new Set(history.items.map(r=>r.shape)).size,7);assert(history.items.some(r=>r.durationS===0));assert(history.items.some(r=>r.durationS===null));checks.push('Persisted history contains seven shapes and distinguishes missing duration from zero');
const mine=await api('/teams/mine','GET',undefined,main.token);assert(mine.pal&&mine.couple);
const team=await api('/teams/'+mine.pal.id,'GET',undefined,main.token);assert.equal(team.members.length,4);checks.push('Four-person pal team and separate couple team');
const buddies=await api('/buddies','GET',undefined,main.token);assert.equal(buddies.items.length,2);checks.push('Two persisted buddy relationships');
const board=await api('/hall/leaderboard','GET',undefined,main.token);assert(board.rows.length>=3);checks.push('Server leaderboard includes three comparable teams');
const report=await api('/teams/'+mine.pal.id+'/report','GET',undefined,main.token);assert(report.stats.total>0);checks.push('Weekly report comes from persisted historical records');
const account='party-verify-'+randomUUID().slice(0,8),fresh=await api('/auth/login','POST',{code:'local:'+account}),key=randomUUID();
const payload={shape:6,durationS:0,note:'服务器联调验证记录'};
const saved=await api('/records','POST',payload,fresh.token,key),again=await api('/records','POST',payload,fresh.token,key);assert.equal(saved.record.id,again.record.id);
const one=await api('/records','GET',undefined,fresh.token);assert.equal(one.count,1);assert.equal(one.items[0].durationS,0);checks.push('Real HTTP write persists once; repeated idempotency key returns same record');
const card=await api('/cards','POST',{kind:'record',id:saved.record.id},fresh.token);assert.equal(card.code.mock,true);assert.equal(card.code.image,null);checks.push('Card uses real record with explicitly unscannable mock code');
const forbidden=await fetch(base+'/records/'+history.items[0].id+'/reactions',{headers:{Authorization:'Bearer '+fresh.token}});assert.equal(forbidden.status,404);checks.push('Unrelated account cannot read fixture record responses');
const output={checkedAt:new Date().toISOString(),checks,mainAccount:'party-demo-01',mainUserId:main.user.id,palTeamId:mine.pal.id,fixtureAccount:account,persistedRecordId:saved.record.id,scope:'Real server DB and Redis through SSH; mock WeChat identity; no real WeChat login/payment'};
await fs.mkdir('docs/implementation/server-development',{recursive:true});await fs.writeFile('docs/implementation/server-development/api-checks.json',JSON.stringify(output,null,2));console.log(JSON.stringify({passed:checks.length,history:history.count,leaderboard:board.rows.length,reportRecords:report.stats.total,fixtureAccount:account},null,2));
