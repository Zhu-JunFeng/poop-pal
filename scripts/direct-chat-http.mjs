import assert from 'node:assert/strict';import {createRequire} from 'node:module';import fs from 'node:fs/promises';
const require=createRequire(new URL('../apps/api/package.json',import.meta.url)),{PrismaClient}=require('@prisma/client');
assert.equal(process.env.APP_ENV,'local');assert(['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL).hostname));const db=new PrismaClient(),base='http://127.0.0.1:3100/api/v1',suffix=Date.now().toString(36);
async function call(path,method='GET',body,token,key=crypto.randomUUID()){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':key,...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,...await r.json()};}
try{const users=[];for(let i=0;i<3;i++){const r=await call('/auth/login','POST',{code:`local:direct-${suffix}-${i}`});assert.equal(r.code,0);users.push(r.data);}const [a,b,c]=users,now=new Date();
const team=await db.team.create({data:{name:'私聊本地验收队',type:'pal',ownerId:c.user.id,code:'dm'+suffix,codeExpireAt:new Date(+now+86400000),crestSeed:3}});
await db.teamMember.createMany({data:users.map(u=>({id:crypto.randomUUID(),teamId:team.id,userId:u.user.id,type:'pal',role:u.user.id===c.user.id?'owner':'member',joinedAt:now}))});
await db.user.update({where:{id:a.user.id},data:{nickname:'本地头像测试',settings:{avatar:'data:image/jpeg;base64,/9j/4AECA//Z'}}});
const detail=await call('/teams/'+team.id,'GET',null,a.token);assert.equal(detail.code,0);assert(detail.data.members.find(x=>x.userId===a.user.id).avatar);assert(!('settings' in detail.data.members[0]));
const open=await call('/teams/'+team.id+'/direct-chats','POST',{userId:b.user.id},a.token);assert.equal(open.code,0);const id=open.data.id,key=crypto.randomUUID(),body={clientId:key,text:'你好，这是本机私聊验收。'};
const results=await Promise.all([call(`/direct-chats/${id}/messages`,'POST',body,a.token,key),call(`/direct-chats/${id}/messages`,'POST',body,a.token,key)]);assert(results.every(r=>r.code===0));assert.equal(results[0].data.id,results[1].data.id);
assert.equal((await call('/me/direct-chat/unread','GET',null,b.token)).data.total,1);
assert.equal((await call(`/direct-chats/${id}/messages`,'GET',null,c.token)).status,403);
const list=await call(`/direct-chats/${id}/messages`,'GET',null,b.token);assert.equal(list.data.items.length,1);
assert.equal((await call(`/direct-chats/${id}/read`,'PUT',{seq:list.data.items[0].seq},b.token)).code,0);assert.equal((await call('/me/direct-chat/unread','GET',null,b.token)).data.total,0);
await fs.mkdir('docs/implementation/direct-chat-20261113',{recursive:true});await fs.writeFile('docs/implementation/direct-chat-20261113/local-fixture.json',JSON.stringify({teamId:team.id,chatId:id,localAccount:`direct-${suffix}-1`,note:'Isolated local test account; no production data'},null,2));
console.log('PASS HTTP: authenticated open/send duplicate/read/unread, owner denied, public avatar projection');
}finally{await db.$disconnect();}
