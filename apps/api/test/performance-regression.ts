import {TeamReads} from '../src/team-reads';
import {Team} from '@prisma/client';
import {growthReads} from '../src/growth-reads';
import {appearance} from '../src/rewards';
import {batchedRead} from '../src/batched-reads';
import {membership} from '../src/membership';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Db} from '../src/db';
import {Teams,HallReadState} from '../src/teams';
import {Growth} from '../src/growth';
import {Notify} from '../src/notify';
import {Wechat} from '../src/wechat';
import {Hall} from '../src/hall';
import {Records} from '../src/records';
import {lockRecord} from '../src/record-lock';
import {addDays,dayKeyOf} from '../src/domain';
const db=new Db();
async function main(){
 assert(process.env.DATABASE_URL?.includes('schema=perf_rules_'),'Disposable schema required');
 const reference=process.env.PERFORMANCE_REFERENCE||'../performance-reference';
 const OldTeams=require(reference+'/teams').Teams,OldGrowth=require(reference+'/growth').Growth;
 await db.onModuleInit();const run=randomUUID().slice(0,8),now=new Date('2026-11-16T11:00:00+08:00'),day=dayKeyOf(now);
 const users=await Promise.all([0,1,2].map(i=>db.user.create({data:{openid:'eq:'+run+i,inviteCode:'eq'+run+i,streak:21,lastRecordDay:day}})));
 const team=await db.team.create({data:{type:'pal',name:'公式等价验证',ownerId:users[0].id,code:run,codeExpireAt:now,crestSeed:1,createdAt:new Date('2026-10-01')}});
 for(const u of users)await db.teamMember.create({data:{teamId:team.id,userId:u.id,type:'pal',role:u.id===users[0].id?'owner':'member',joinedAt:new Date('2026-10-01')}});
 for(const [i,u] of users.entries())for(let d=0;d<21;d++)await db.record.create({data:{userId:u.id,ts:new Date(addDays(day,-d)+`T07:${i}0:00+08:00`),dayKey:addDays(day,-d),shape:d%7+1,counted:true,durationS:d%3===0?null:d%3===1?0:120,feeling:d%2?1:null,note:d%2?'等价测试':null,review:'测试',reviewId:1}});
 for(let i=0;i<5;i++)await db.record.create({data:{userId:users[0].id,ts:new Date(+now-i*180000),dayKey:day,shape:1,counted:i===0,isBackfill:i===4,review:'测试',reviewId:1,durationS:0}});
 // Batch reads must match existing response shapes, nullable records, ordering and membership expiry.
 const list=await batchedRead(db,'/records',{limit:2},users[0],now) as any;
 const expectedRows=await db.record.findMany({where:{userId:users[0].id},orderBy:[{ts:'desc'},{id:'desc'}],take:3});
 assert.deepEqual(list.items,expectedRows.slice(0,2));assert.equal(list.nextCursor,expectedRows[1].id);
 assert.equal(list.count,await db.record.count({where:{userId:users[0].id}}));
 assert.equal(list.counted,await db.record.count({where:{userId:users[0].id,counted:true}}));
 const next=await batchedRead(db,'/records',{limit:2,cursor:list.nextCursor},users[0],now) as any;
 assert.equal(next.items[0].id,expectedRows[2].id);
 const foreign=await db.record.findFirstOrThrow({where:{userId:users[1].id}});
 await assert.rejects(batchedRead(db,'/records',{cursor:foreign.id},users[0],now));
 await assert.rejects(batchedRead(db,'/teams/mine',{}, {...users[0],tokenVersion:99},now));
 await db.entitlement.create({data:{userId:users[0].id,productId:'vip_month',sourceKey:'perf-expired:'+run,expireAt:now}});
 const mine=await batchedRead(db,'/teams/mine',{},users[0],now) as any;
 assert.deepEqual(mine.membership,await membership(db,users[0].id,now));assert.equal(mine.pal.id,team.id);
 // Scalar dates/decimals and nullable record fields keep the existing HTTP representation.
 const account=await batchedRead(db,'/me',{},users[0],now) as any;
 assert.deepEqual(account.appearance,await appearance(db,users[0].id,now));
 assert.equal(account.total,list.count);assert.equal(account.todayCount,await db.record.count({where:{userId:users[0].id,dayKey:day}}));
 await db.rewardGrant.createMany({data:[{userId:users[0].id,itemId:'frame-first',sourceKey:'perf-frame:'+run,remaining:1,quantity:1,expireAt:new Date(+now+60000)},{userId:users[0].id,itemId:'sticker-party-pack',sourceKey:'perf-pack:'+run,remaining:1,quantity:1,expireAt:new Date(+now+60000)}]});
 await db.equipment.create({data:{ownerKey:'user:'+users[0].id,userId:users[0].id,slot:'frame',itemId:'frame-first'}});
 assert.deepEqual((await batchedRead(db,'/me',{},users[0],now) as any).appearance,await appearance(db,users[0].id,now));
 const expired=new Date(+now+60001);
 assert.deepEqual((await batchedRead(db,'/me',{},users[0],expired) as any).appearance,await appearance(db,users[0].id,expired));
 const historic=await db.record.findFirstOrThrow({where:{userId:users[0].id,dayKey:{lt:day}},orderBy:{ts:'desc'}});
 const todayPage=await batchedRead(db,'/records/today',{cursor:historic.id,limit:2},users[0],now) as any;
 assert.deepEqual(todayPage.items,await db.record.findMany({where:{userId:users[0].id,dayKey:day},cursor:{id:historic.id},skip:1,take:2,orderBy:[{ts:'desc'},{id:'desc'}]}));
 // The combined condition read preserves missing values, counts and buddy dates.
 await db.buddy.create({data:{aUser:users[0].id,bUser:users[1].id,status:'active',acceptedAt:new Date(+now-101*86400000)}});
 const inputs=await growthReads(db,users[0].id,day);
 assert.deepEqual(inputs.rows,await db.record.findMany({where:{userId:users[0].id},orderBy:{ts:'desc'},take:3,select:{id:true,ts:true,dayKey:true,shape:true,placeTag:true,durationS:true,counted:true}}));
 assert.equal(inputs.summary.total,await db.record.count({where:{userId:users[0].id}}));
 assert.equal(inputs.summary.today,await db.record.count({where:{userId:users[0].id,dayKey:day}}));
 assert.deepEqual(inputs.buddies,await db.buddy.findMany({where:{status:'active',OR:[{aUser:users[0].id},{bUser:users[0].id}]}}));
 const empty=await growthReads(db,randomUUID(),day);
 assert.deepEqual(empty.rows,[]);assert.equal(empty.summary.total,0);assert.equal(empty.summary.mondays,null);
 const notify=new Notify(new Wechat(db)),growth=new Growth(),teams=new Teams(db,growth,notify),oldGrowth=new OldGrowth(),oldTeams=new OldTeams(db,oldGrowth,notify);
 // Both implementations see exactly the same data: each probe is rolled back, including rewards.
 const probe=async(t:any,g:any,legend=false,memberEdges=false)=>{
  const marker={result:undefined as any};
  try{await db.$transaction(async tx=>{
   if(legend)await tx.achievement.update({where:{code:'G04'},data:{rarity:'legend'}});
   if(memberEdges){
    await tx.teamMember.updateMany({where:{teamId:team.id,userId:users[2].id},data:{leftAt:new Date(addDays(day,1)+'T04:00:00+08:00')}});
    await tx.teamMember.updateMany({where:{teamId:team.id,userId:users[1].id},data:{joinedAt:new Date(day+'T10:00:00+08:00')}});
   }
   const evaluation=legend?await tx.user.update({where:{id:users[0].id},data:{streak:365,maxStreak:365}}):users[0];
   const reads=new TeamReads();
   const score=await t.score(tx,team.id,day,reads),boss=await t.boss(tx,team.id,now,reads),relay=await t.relay(tx,team.id,now,reads),unlocks=await g.evaluate(tx,evaluation,now);
   assert.deepEqual(await t.boss(tx,team.id,now,reads),boss);
   assert.equal(await t.relay(tx,team.id,now,reads),relay);
   assert.deepEqual(await g.evaluate(tx,evaluation,now),[]);
   const medals=await tx.userAchievement.findMany({where:{userId:users[0].id},orderBy:{code:'asc'}});
   const grants=await tx.rewardGrant.findMany({where:{userId:users[0].id},select:{userId:true,itemId:true,sourceKey:true,quantity:true,remaining:true,expireAt:true,createdAt:true},orderBy:{sourceKey:'asc'}});
   const power=(await tx.user.findUniqueOrThrow({where:{id:users[0].id}})).power;
   const teamMedals=await tx.userAchievement.findMany({where:{userId:{in:users.map(u=>u.id)},code:{in:['G04','G05']}},orderBy:[{userId:'asc'},{code:'asc'}]});
   const report=await g.report(tx,team.id,now);
   assert.deepEqual(await g.report(tx,team.id,now),report);
   const teamPowers=await tx.user.findMany({where:{id:{in:users.map(u=>u.id)}},select:{id:true,power:true},orderBy:{id:'asc'}});
   marker.result=JSON.parse(JSON.stringify({score,boss,relay,unlocks,medals,grants,power,teamMedals,teamPowers,report}));throw marker;
  },{timeout:30000});}catch(e){if(e!==marker)throw e;}
  return marker.result;
 };
 assert.deepEqual(await probe(teams,growth),await probe(oldTeams,oldGrowth));
 assert.deepEqual(await probe(teams,growth,true),await probe(oldTeams,oldGrowth,true));
 assert.deepEqual(await probe(teams,growth,false,true),await probe(oldTeams,oldGrowth,false,true));
 await db.$transaction(tx=>teams.assign(tx,team.id,now));
 const fresh=await db.team.findUniqueOrThrow({where:{id:team.id}});assert(fresh.shardId);
 const cold:HallReadState={};
 assert.deepEqual(await batchedRead(db,'/hall/overview',{},users[0],now,{hall:cold}),await teams.hall(db,users[0].id,now));
 assert.equal(cold.refresh?.cold,true);assert.deepEqual(cold.shards,[fresh.shardId]);
 await Promise.all(Array.from({length:12},()=>teams.prepareHall(users[0].id,now)));
 const snapshot=await db.hallSnapshot.findUniqueOrThrow({where:{scope:fresh.shardId}});assert.equal(+snapshot.createdAt,+now);
 assert.equal(await db.hallSnapshot.count({where:{scope:fresh.shardId}}),1);
 assert.deepEqual(await batchedRead(db,'/hall/overview',{},users[0],now),await teams.hall(db,users[0].id,now));
 const stale:HallReadState={};await batchedRead(db,'/hall/overview',{},users[0],new Date(+now+300001),{hall:stale});assert.equal(stale.refresh?.cold,false);

 const hall=new Hall(teams);await db.team.update({where:{id:team.id},data:{suspect:true}});
 assert.deepEqual((await db.$transaction(tx=>hall.leaderboard(tx,users[0].id,{},now))).rows,[]);
 assert.deepEqual((await db.$transaction(tx=>teams.hall(tx,users[0].id,now))).rows,[]);
 assert.deepEqual(await batchedRead(db,'/hall/overview',{},users[0],now),await teams.hall(db,users[0].id,now));

 // A failed refresher rolls back and releases its transaction lock; the next owner can rebuild.
 const original=teams.snapshotShard.bind(teams);teams.snapshotShard=async()=>{throw Error('refresh failure');};
 await assert.rejects(teams.refreshSnapshot(fresh.shardId,new Date(+now+300001)),/refresh failure/);
 teams.snapshotShard=original;await teams.refreshSnapshot(fresh.shardId,new Date(+now+300001));
 assert.equal(+(await db.hallSnapshot.findUniqueOrThrow({where:{scope:fresh.shardId}})).createdAt,+now+300001);
 await db.team.update({where:{id:team.id},data:{suspect:false}});
 const before=await db.record.count({where:{userId:users[1].id}}),records=new Records(growth,teams,new Wechat(db));
 const settle=()=>db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(734822)`;await teams.settle(tx,addDays(day,-1),now);},{timeout:30000});
 await Promise.all([settle(),db.$transaction(async tx=>{const state:{teams?:Team[]}={};await lockRecord(tx,users[1].id,state);assert.deepEqual(state.teams,await teams.active(tx,users[1].id));return records.create(tx,await tx.user.findUniqueOrThrow({where:{id:users[1].id}}),{shape:1,durationS:0},now,false,false,state.teams);},{timeout:30000})]);
 assert.equal(await db.record.count({where:{userId:users[1].id}}),before+1);
 const settled=await db.teamDaily.findUniqueOrThrow({where:{teamId_dayKey:{teamId:team.id,dayKey:addDays(day,-1)}}});
 await settle();assert.deepEqual(await db.teamDaily.findUniqueOrThrow({where:{teamId_dayKey:{teamId:team.id,dayKey:addDays(day,-1)}}}),settled);
 console.log({run,passed:true,scope:'baseline score/Boss/medal equivalence; concurrent cold snapshot; live moderation filtering; refresher recovery; settlement competing with live record and repeated settlement'});
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
