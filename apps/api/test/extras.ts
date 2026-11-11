import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.TEST_API_BASE || 'http://127.0.0.1:3100/api/v1';
const run = 'extras_' + randomUUID().slice(0,8);
let checks = 0;
async function api(path:string, method='GET', body?:unknown, token?:string, key:string=randomUUID()) {
 const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(method!=='GET'?{'Idempotency-Key':key}:{})},...(method==='GET'?{}:{body:JSON.stringify(body||{})})});
 return {status:r.status,body:await r.json()};
}
async function ok(path:string,method='GET',body?:unknown,token?:string,key?:string){const r=await api(path,method,body,token,key);assert.equal(r.status,200,`${path}: ${JSON.stringify(r.body)}`);checks++;return r.body.data;}
async function main(){
 const [a,b,c]=await Promise.all(['a','b','c'].map(n=>ok('/auth/login','POST',{code:'local:'+run+n})));
 const invite=await ok('/buddies/invite','POST',{code:b.user.inviteCode},a.token);
 await ok('/buddies/accept','POST',{buddyId:invite.id},b.token);
 const ra=await ok('/records','POST',{shape:2,note:'=private',durationS:0},a.token);
 await ok('/records','POST',{shape:1,note:'other private'},b.token);
 assert.equal((await api(`/records/${ra.record.id}/reactions`,'POST',{text:'[risk]'},b.token)).status,422);checks++;
 assert.equal((await api(`/records/${ra.record.id}/reactions`,'POST',{text:'hello',sticker:1},b.token)).status,400);checks++;
 const replyKey=randomUUID();
 await Promise.all([1,2,3].map(()=>ok(`/records/${ra.record.id}/reactions`,'POST',{text:'稳稳的'},b.token,replyKey)));
 assert.equal((await api(`/records/${ra.record.id}/reactions`,'POST',{sticker:1},b.token)).status,409);checks++;
 const own=await ok(`/records/${ra.record.id}/reactions`,'GET',undefined,a.token);
 assert.equal(own.items.length,1);assert.equal(own.items[0].text,'稳稳的');assert.equal(own.items[0].sticker,null);
 assert.equal((await api(`/records/${ra.record.id}/reactions`,'GET',undefined,c.token)).status,404);checks++;
 await ok('/me/settings','PATCH',{visibility:'self'},a.token);
 assert.equal((await api(`/records/${ra.record.id}/reactions`,'GET',undefined,b.token)).status,404);checks++;
 const exportKey=randomUUID();
 const tasks=await Promise.all([1,2].map(()=>ok('/me/exports','POST',{format:'json'},a.token,exportKey)));
 assert.equal(tasks[0].id,tasks[1].id);assert.equal(tasks[0].records,1);
 const file=await fetch(base+tasks[0].downloadPath);assert.equal(file.status,200);assert.equal(file.headers.get('cache-control'),'private, no-store');
 const content=await file.json();assert.equal(content.records.length,1);assert.equal(content.records[0].durationS,0);assert.equal(content.records[0].feeling,null);assert.equal(content.records[0].note,'=private');assert(!JSON.stringify(content).includes('other private'));checks++;
 assert.equal((await fetch(base+`/exports/${tasks[0].id}?token=${'b'.repeat(64)}`)).status,404);checks++;
 const csv=await ok('/me/exports','POST',{format:'csv'},a.token);
 assert((await (await fetch(base+csv.downloadPath)).text()).includes('"\'=private"'));checks++;
 await ok('/me/records','DELETE',{confirm:true},a.token);
 assert.equal((await fetch(base+tasks[0].downloadPath)).status,404);assert.equal((await fetch(base+csv.downloadPath)).status,404);checks++;
 const legacy=await ok('/persona/submit','POST',{answers:Array(8).fill(0)},b.token);
 const modern=await ok('/persona/v2/submit','POST',{version:'persona-12-v1',answers:Array(12).fill(1)},b.token);
 assert.equal(modern.version,'persona-12-v1');assert.equal((await ok('/persona/result','GET',undefined,b.token)).typeCode,legacy.typeCode);
 assert.equal((await ok('/persona/v2/result','GET',undefined,b.token)).typeCode,modern.typeCode);
 const modernCard=await ok('/cards','POST',{kind:'persona',version:'persona-12-v1'},b.token);assert.equal(modernCard.payload.result.version,'persona-12-v1');checks++;
 const revoked=await ok('/me/exports','POST',{format:'json'},b.token);
 await ok('/me/account','DELETE',{confirm:true},b.token);
 assert.equal((await fetch(base+revoked.downloadPath)).status,404);checks++;
 console.log(JSON.stringify({run,passed:checks,scenarios:['own-only raw export','null and zero','CSV formula escaping','download token rejection','deletion revocation','text moderation','mutually exclusive reply payload','concurrent replay','sticker/text shared uniqueness','private record reply access']},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
