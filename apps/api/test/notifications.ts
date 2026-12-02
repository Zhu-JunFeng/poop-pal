import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {MaintenanceDetails} from '../src/maintenance-details';
import {Db} from '../src/db';import {Wechat} from '../src/wechat';import {Notify,templates} from '../src/notify';import {Teams} from '../src/teams';import {Growth} from '../src/growth';
const db=new Db(),notify=new Notify(new Wechat(db));
async function main(){
 assert(process.env.DATABASE_URL?.includes('schema=notifications_'));await db.onModuleInit();const run=randomUUID().slice(0,8),now=new Date('2026-11-11T12:00:00+08:00');
 templates.daily_remind={id:'test-daily',field:'thing1'};templates.rank_up={id:'test-rank',field:'thing1'};
 const a=await db.user.create({data:{openid:'notify:'+run,inviteCode:'n'+run}}),b=await db.user.create({data:{openid:'notify:b'+run,inviteCode:'nb'+run}});
 const grant=()=>db.$transaction(tx=>notify.grant(tx,a.id,'daily_remind',now));
 await assert.rejects(db.$transaction(tx=>notify.grant(tx,a.id,'invalid',now)));
 for(let i=0;i<4;i++)await grant();
 const queue=(key:string)=>db.$transaction(tx=>notify.queue(tx,a,'daily_remind',key,now));
 await queue(run+'1');await queue(run+'1');await queue(run+'2');await queue(run+'3');
 let h=await db.$transaction(tx=>notify.history(tx,a.id));assert.equal(h.items.length,2);assert.equal(h.remaining.daily_remind,2);assert(!JSON.stringify(h).includes('payload'));assert.equal((await db.$transaction(tx=>notify.history(tx,b.id))).items.length,0);
 await db.notification.updateMany({where:{key:run+'1'},data:{status:'unknown'}});
 const revoked=await db.$transaction(tx=>notify.revoke(tx,a.id,'daily_remind',now));assert.equal(revoked.cancelled,1);
 h=await db.$transaction(tx=>notify.history(tx,a.id));assert.equal(h.remaining.daily_remind,undefined);assert.equal(h.items.filter(x=>x.status==='unknown').length,1);assert.equal(h.items.filter(x=>x.status==='cancelled').length,1);
 await queue(run+'4');assert.equal(await db.notification.count({where:{userId:a.id}}),2);
 assert.equal((await db.$transaction(tx=>notify.revoke(tx,a.id,'daily_remind',now))).cancelled,0);
 await grant();await queue(run+'5');assert.equal(await db.notification.count({where:{key:run+'5'}}),1);
 assert.equal(await notify.send(a.openid,'daily_remind','测试'),'mock');
 // Better rank is numerically smaller; only that team receives rank_up.
 const shard=await db.leagueShard.create({data:{pool:1,seasonKey:'2026-11-09'}}),teams=new Teams(db,new Growth(),notify);
 const ids:string[]=[];for(const [i,u] of [a,b].entries()){const t=await db.team.create({data:{ownerId:u.id,name:'提醒队'+i,type:'pal',code:run+i,codeExpireAt:now,crestSeed:i,shardId:shard.id,seasonPoints:i?1:2}});ids.push(t.id);await db.teamMember.create({data:{teamId:t.id,userId:u.id,type:'pal',role:'owner',joinedAt:now}});await db.$transaction(tx=>notify.grant(tx,u.id,'rank_up',now));}
 await db.$transaction(tx=>teams.snapshot(tx,now,true));await db.team.update({where:{id:ids[1]},data:{seasonPoints:3}});await db.$transaction(tx=>teams.snapshot(tx,now,true));
 assert.equal(await db.notification.count({where:{userId:a.id,template:'rank_up'}}),0);assert.equal(await db.notification.count({where:{userId:b.id,template:'rank_up'}}),1);
 const evening=new Date('2026-11-12T21:00:00+08:00'),details=new MaintenanceDetails(db,teams,new Growth(),notify);
 await db.$transaction(tx=>notify.grant(tx,b.id,'daily_remind',evening));
 // A foreground record can hold the shared barrier and an account row.
 // This account is deferred; the reminder pass must return while both are held.
 await db.$transaction(async blocker=>{
  await blocker.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;
  await blocker.$queryRaw`SELECT id FROM "user" WHERE id=${b.id}::uuid FOR UPDATE`;
  await details.reminders(evening,()=>{});
  assert.equal(await blocker.notification.count({where:{key:`daily:${b.id}:2026-11-12`}}),0);
 },{timeout:5000});
 await Promise.all([details.reminders(evening,()=>{}),details.reminders(evening,()=>{})]);
 assert.equal(await db.notification.count({where:{key:`daily:${b.id}:2026-11-12`}}),1);
 await assert.rejects(details.reminders(evening,()=>{throw Error('LeaseLost');}),/LeaseLost/);
 assert.equal(await db.notification.count({where:{key:`daily:${b.id}:2026-11-12`}}),1);
 await details.reports(new Date('2026-11-22T20:00:00+08:00'),()=>{});
 const reportCount=await db.weeklyReport.count();assert.equal(reportCount,2);
 await details.reports(new Date('2026-11-22T20:00:00+08:00'),()=>{});assert.equal(await db.weeklyReport.count(),reportCount);
 // An impossible reminder must not wait behind a live record's shared barrier.
 const withoutWriteBarrier=async(workload=()=>details.reminders(evening,()=>{}))=>{
  let signal!:()=>void,release!:()=>void;
  const ready=new Promise<void>(r=>signal=r),held=new Promise<void>(r=>release=r);
  const blocker=db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;signal();await held;},{timeout:10000});
  await ready;const work=workload();let timer:ReturnType<typeof setTimeout>|undefined;
  try{assert.equal(await Promise.race([work.then(()=>true),new Promise<boolean>(r=>timer=setTimeout(()=>r(false),2000))]),true);}
  finally{if(timer)clearTimeout(timer);release();await blocker;await work;}
 };
 const saved={...templates};for(const key of Object.keys(templates))delete templates[key];
 try{await withoutWriteBarrier();}finally{Object.assign(templates,saved);}
 await db.notificationGrant.updateMany({where:{usedAt:null},data:{usedAt:evening}});
 await withoutWriteBarrier();
 await withoutWriteBarrier(()=>details.reports(new Date('2026-11-29T20:00:00+08:00'),()=>{}));
 assert.equal(await db.weeklyReport.count(),reportCount+2);
 console.log({run,passed:24,scope:'quotas, revocation, rank notification, report replay, no-op reminders never take the global write barrier'});
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
