import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {Db} from '../src/db';import {DirectChat} from '../src/direct-chat';import {Notify,templates} from '../src/notify';import {Wechat} from '../src/wechat';import {reviewContent} from '../src/content-preflight';
const db=new Db(),dm=new DirectChat(),notify=new Notify(new Wechat(db));
async function main(){assert(process.env.DATABASE_URL?.includes('schema=direct_chat_'));await db.onModuleInit();const now=new Date('2026-11-13T10:00:00Z'),id=randomUUID();const [a,b,c]=await Promise.all([0,1,2].map(i=>db.user.create({data:{openid:`direct:${id}:${i}`,inviteCode:`${id}:${i}`,nickname:`成员${i}`}})));const team=await db.team.create({data:{name:'私聊测试',type:'pal',ownerId:c.id,code:id,codeExpireAt:now,crestSeed:1}});const members=await Promise.all([a,b,c].map(u=>db.teamMember.create({data:{teamId:team.id,userId:u.id,type:'pal',joinedAt:now}})));
 const tx=<T>(fn:(t:any)=>Promise<T>)=>db.$transaction(async t=>{await t.$executeRaw`SELECT pg_advisory_xact_lock(734822)`;return fn(t);});
 const chats=await Promise.all(Array.from({length:5},(_,i)=>tx(t=>dm.open(t,i%2?a:b,team.id,{userId:i%2?b.id:a.id},now))));assert.equal(new Set(chats.map(x=>x.id)).size,1);const chat=chats[0];
 const body={clientId:randomUUID(),text:'你好'};const sends=await Promise.all(Array.from({length:5},()=>tx(t=>dm.send(t,a,chat.id,body,now))));assert.equal(new Set(sends.map(x=>x.id)).size,1);assert.equal((await dm.unread(db,b.id,now)).total,1);assert.equal((await dm.unread(db,a.id,now)).total,0);
 await assert.rejects(dm.list(db,c.id,chat.id,{},now));await assert.rejects(tx(t=>dm.send(t,c,chat.id,body,now)));await assert.rejects(tx(t=>dm.read(t,c.id,chat.id,{seq:1},now)));await assert.rejects(tx(t=>dm.prefs(t,c.id,chat.id,{enabled:true})));
 await assert.rejects(reviewContent({check:async()=>{throw Error('审核拒绝');}} as any,'POST',`/direct-chats/${chat.id}/messages`,{clientId:randomUUID(),text:'需审核'},a.openid));assert.equal(await db.directMessage.count(),1);
 const sticker=await tx(t=>dm.send(t,a,chat.id,{clientId:randomUUID(),sticker:1},now));assert.equal(sticker.seq,2);await assert.rejects(tx(t=>dm.send(t,a,chat.id,{clientId:randomUUID(),text:'过快'},now)),/慢一点/);
 await tx(t=>dm.read(t,b.id,chat.id,{seq:2},now));await tx(t=>dm.read(t,b.id,chat.id,{seq:1},now));assert.equal((await dm.unread(db,b.id,now)).total,0);
 const s=await tx(t=>dm.send(t,a,chat.id,{clientId:randomUUID(),text:'待举报'},new Date(+now+2000)));
 const r=await tx(t=>dm.report(t,b,{targetType:'direct_chat',targetId:s.id,reason:'测试复核'},now));assert(r.id);await db.directMessage.update({where:{id:s.id},data:{hiddenAt:now}});assert.equal((await dm.unread(db,b.id,now)).total,0);
 const change=await dm.list(db,b.id,chat.id,{changedSince:now.toISOString()},now);assert(change.removed.includes(s.seq));
 templates.direct_chat={id:'contract-only-not-real',field:'thing1'};await tx(t=>dm.prefs(t,b.id,chat.id,{enabled:true}));const n=await tx(t=>dm.send(t,a,chat.id,{clientId:randomUUID(),text:'提醒'},new Date(+now+4000)));const due=new Date(+now+70000);
 await tx(t=>dm.maintenance(t,notify,due));assert.equal(await db.notification.count(),0);await tx(t=>notify.grant(t,b.id,'direct_chat',now));await tx(t=>dm.maintenance(t,notify,due));await tx(t=>dm.maintenance(t,notify,due));assert.equal(await db.notification.count(),1);assert(await dm.eligible(db,b.id,chat.id,1,due));await tx(t=>dm.read(t,b.id,chat.id,{seq:n.seq},due));assert(!await dm.eligible(db,b.id,chat.id,1,due));
 // 55 stable messages and full pagination without overlap.
 for(let i=0;i<55;i++)await tx(t=>dm.send(t,a,chat.id,{clientId:randomUUID(),text:`分页${i}`},new Date(+now+120000+i*61000)));
 const later=new Date(+now+4000000),page=await dm.list(db,b.id,chat.id,{},later),older=await dm.list(db,b.id,chat.id,{before:page.items[0].seq},later);assert.equal(page.items.length,50);assert(page.more);assert(older.items.length);assert(!older.items.some(m=>page.items.some(n=>n.id===m.id)));
 // Distinct concurrent messages allocate unique increasing sequence numbers.
 const burstAt=new Date(+now+3900000);
 const burst=await Promise.all([0,1].map(i=>tx(t=>dm.send(t,b,chat.id,{clientId:randomUUID(),text:`并发${i}`},burstAt))));
 assert.equal(new Set(burst.map(x=>x.seq)).size,2);
 for(let i=0;i<18;i++)await tx(t=>dm.send(t,b,chat.id,{clientId:randomUUID(),text:`频率${i}`},new Date(+burstAt+2000+i*2000)));
 await assert.rejects(tx(t=>dm.send(t,b,chat.id,{clientId:randomUUID(),text:'一分钟上限'},new Date(+burstAt+40000))),/慢一点/);
 // Numeric unread remains exact above the UI's 99+ threshold.
 await db.directMessage.createMany({data:Array.from({length:110},(_,i)=>({id:randomUUID(),chatId:chat.id,userId:a.id,clientId:randomUUID(),seq:1000+i,text:'未读计数夹具',createdAt:later}))});
 assert((await dm.unread(db,b.id,later)).total>99);
 await tx(t=>dm.prefs(t,b.id,chat.id,{enabled:false}));assert(!await dm.eligible(db,b.id,chat.id,2,later));
 await db.teamMember.update({where:{id:members[1].id},data:{leftAt:later}});await assert.rejects(dm.list(db,a.id,chat.id,{},later));await assert.rejects(dm.list(db,b.id,chat.id,{},later));assert.equal((await dm.unread(db,a.id,later)).items.length,0);assert(!await dm.eligible(db,b.id,chat.id,2,later));
 await db.teamMember.create({data:{teamId:team.id,userId:b.id,type:'pal',joinedAt:later}});const fresh=await tx(t=>dm.open(t,a,team.id,{userId:b.id},later));assert.notEqual(fresh.id,chat.id);assert.equal((await dm.list(db,b.id,fresh.id,{},later)).items.length,0);await assert.rejects(dm.list(db,b.id,chat.id,{},later));
 await tx(t=>dm.maintenance(t,notify,new Date(+later+31*86400000)));assert.equal(await db.directMessage.count(),0);assert((await db.moderationCase.findUniqueOrThrow({where:{id:r.id}})).evidence);
 await tx(t=>dm.send(t,a,fresh.id,{clientId:randomUUID(),text:'注销删除'},later));await db.user.update({where:{id:a.id},data:{deletedAt:later}});await tx(t=>dm.maintenance(t,notify,later));assert.equal(await db.directMessage.count(),0);await assert.rejects(dm.list(db,b.id,fresh.id,{},later));
 console.log('PASS direct chat: concurrent creation/send, owner denied, moderation failure, rate limit, unread, monotonic read, report/hide, grants/merge/read cancellation, stable pagination, leave/rejoin isolation, retention and deletion');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
