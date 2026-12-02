import {RiskRunner} from '../src/risk-runner';
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {Db} from '../src/db';import {captureSignal,reviewRisks} from '../src/risk';import {Moderation} from '../src/moderation';import {Teams} from '../src/teams';import {Growth} from '../src/growth';import {Notify} from '../src/notify';import {Wechat} from '../src/wechat';
const db=new Db(),teams=new Teams(db,new Growth(),new Notify(new Wechat(db))),mod=new Moderation(teams);
async function main(){assert(process.env.DATABASE_URL?.includes('schema=risk_'));await db.onModuleInit();const now=new Date('2026-11-11T12:00:00+08:00'),run=randomUUID().slice(0,8),users=await Promise.all(Array.from({length:7},(_,i)=>db.user.create({data:{openid:'risk:'+run+i,inviteCode:'r'+run+i}})));
 const shard=await db.leagueShard.create({data:{pool:2,seasonKey:'2026-11-09'}}),ids:string[]=[];
 for(let i=0;i<21;i++){const t=await db.team.create({data:{name:'线索验证'+i,ownerId:users[0].id,type:'pal',code:run+i,codeExpireAt:now,crestSeed:i,shardId:shard.id}});ids.push(t.id);await db.teamDaily.create({data:{teamId:t.id,dayKey:'2026-11-10',s:i?10:100,k:1,memberScores:[],fullAttendance:false,settled:true}});}
 for(const u of users.slice(0,5)){await db.teamMember.create({data:{teamId:ids[0],userId:u.id,type:'pal',role:'member',joinedAt:now}});await db.$transaction(tx=>captureSignal(tx,u.id,now,'192.0.2.1','same-install-id'));}
 const signals=await db.accountSignal.findMany();assert.equal(signals.length,5);assert(!JSON.stringify(signals).includes('192.0.2.1'));assert(!JSON.stringify(signals).includes('same-install-id'));assert.equal(new Set(signals.map(s=>s.networkHash)).size,1);
 await db.$transaction(tx=>captureSignal(tx,users[5].id,new Date('2026-11-01T12:00:00+08:00'),'old-network'));for(let i=0;i<12;i++)await db.record.create({data:{userId:users[0].id,ts:now,dayKey:'2026-11-11',shape:1,review:'测试',reviewId:1}});
 // A batch must retain per-team thresholds: empty teams cannot inherit a peer's signals.
 const rollback=new Error('RiskComparisonRollback');
 await assert.rejects(db.$transaction(async tx=>{
  await reviewRisks(tx,now,{teamIds:[ids[1],ids[2]]});
  assert.equal(await tx.moderationCase.count(),0);
  await reviewRisks(tx,now,{teamIds:ids});
  const project=async()=> (await tx.moderationCase.findMany({orderBy:{dedupeKey:'asc'}})).map(c=>({key:c.dedupeKey,type:c.targetType,target:c.targetId,subject:c.subjectId,evidence:c.evidence}));
  const batch=await project();assert.equal(batch.length,3);
  await tx.moderationCase.deleteMany();
  for(const teamId of ids)await reviewRisks(tx,now,{teamId});
  assert.deepEqual(await project(),batch);
  throw rollback;
 }),error=>error===rollback);
 const runner=new RiskRunner(db);let checks=0;
 await assert.rejects(runner.run(now,()=>{if(++checks===6)throw Error('LeaseLost');}),/LeaseLost/);
 assert.equal(await db.jobRun.count({where:{key:'risk-hour:'+Math.floor(+now/3600000)}}),0);
 await runner.run(now,()=>{});assert.equal(await db.jobRun.count({where:{key:'risk-hour:'+Math.floor(+now/3600000)}}),1);
 const before=await db.moderationCase.findMany({orderBy:{id:'asc'}});await runner.run(now,()=>{});assert.deepEqual(await db.moderationCase.findMany({orderBy:{id:'asc'}}),before);
 await db.$transaction(tx=>reviewRisks(tx,now));await db.$transaction(tx=>reviewRisks(tx,now));const cases=await db.moderationCase.findMany();assert.equal(cases.length,4);assert.deepEqual(cases.map(c=>c.targetType).sort(),['risk_frequency','risk_install','risk_network','risk_rank']);assert.equal(await db.team.count({where:{suspect:true}}),0);assert.equal(await db.accountSignal.count(),5);
 await db.operator.create({data:{userId:users[6].id,role:'reviewer'}});const rank=cases.find(c=>c.targetType==='risk_rank')!,network=cases.find(c=>c.targetType==='risk_network')!,decision={version:1,decision:'restrict_rank',resolution:'人工复核确认异常成绩'};
 await assert.rejects(db.$transaction(tx=>mod.resolve(tx,users[6],rank.id,decision,now)));await db.operator.update({where:{userId:users[6].id},data:{role:'admin'}});await assert.rejects(db.$transaction(tx=>mod.resolve(tx,users[6],network.id,decision,now)));
 await db.$transaction(tx=>mod.resolve(tx,users[6],rank.id,decision,now));assert.equal((await db.team.findUniqueOrThrow({where:{id:ids[0]}})).suspect,true);assert.equal(Number((await db.teamDaily.findUniqueOrThrow({where:{teamId_dayKey:{teamId:ids[0],dayKey:'2026-11-10'}}})).s),100);
 await db.$transaction(tx=>mod.appeal(tx,users[0],rank.id,{version:2,text:'请核查记录来源'},now));await db.$transaction(tx=>mod.resolve(tx,users[6],rank.id,{version:3,decision:'dismiss',resolution:'申诉核实后恢复公开排名'},now));assert.equal((await db.team.findUniqueOrThrow({where:{id:ids[0]}})).suspect,false);
 await db.$transaction(tx=>mod.erase(tx,users[0].id));assert.equal(await db.accountSignal.count({where:{userId:users[0].id}}),0);console.log({run,passed:14});}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
