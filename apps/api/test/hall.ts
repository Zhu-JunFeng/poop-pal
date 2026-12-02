import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {MaintenanceDetails} from '../src/maintenance-details';
import {Db} from '../src/db';import {Wechat} from '../src/wechat';import {Growth} from '../src/growth';import {Notify} from '../src/notify';import {Teams} from '../src/teams';import {Hall} from '../src/hall';
const db=new Db(), teams=new Teams(db,new Growth(),new Notify(new Wechat(db))),hall=new Hall(teams);
async function main(){
 assert(process.env.DATABASE_URL?.includes('schema=hall_'),'Use isolated hall schema');await db.onModuleInit();const run=randomUUID().slice(0,8),now=new Date('2026-11-11T12:00:00+08:00');
 const shard=await db.leagueShard.create({data:{pool:1,seasonKey:'2026-11-09'}});const unrelated=await db.leagueShard.create({data:{pool:2,seasonKey:'2026-11-09'}});const users=await Promise.all(Array.from({length:30},(_,i)=>db.user.create({data:{openid:'hall:'+run+i,inviteCode:'h'+run+i}})));
 const ids:string[]=[];for(let i=0;i<15;i++){const team=await db.team.create({data:{name:'公开验证队'+i,type:'pal',ownerId:users[i*2].id,shardId:shard.id,seasonPoints:150-i,code:run+i,codeExpireAt:now,crestSeed:i}});ids.push(team.id);for(let j=0;j<2;j++)await db.teamMember.create({data:{teamId:team.id,userId:users[i*2+j].id,type:'pal',role:j?'member':'owner',joinedAt:now}});}
 const viewer=users[24].id;
 await teams.prepareHall(viewer,now);
 await db.record.create({data:{userId:users[0].id,ts:now,dayKey:'2026-11-11',shape:1,note:'绝不能公开的备注',review:'测试',reviewId:1}});
 await db.teamWeekly.create({data:{teamId:ids[0],weekKey:'2026-11-02',points:100,multiplier:1,rank:1,settled:true}});
 const all:string[]=[];let cursor:string|undefined;let firstCursor='';
 do{const page=await db.$transaction(tx=>hall.leaderboard(tx,viewer,{limit:4,...(cursor?{cursor}:{})},now));assert.equal(page.myRank,13);assert.equal(page.total,15);if(!firstCursor)firstCursor=page.nextCursor!;all.push(...page.rows.map(r=>r.id));cursor=page.nextCursor||undefined;}while(cursor);
 assert.equal(all.length,15);assert.equal(new Set(all).size,15);
 assert.equal(await db.hallSnapshot.count({where:{scope:unrelated.id}}),0);
 const neighbors=await db.$transaction(tx=>hall.neighbors(tx,viewer,now));assert.deepEqual(neighbors.items.map(r=>r.rank),[11,12,14,15]);
 const profile=await db.$transaction(tx=>hall.publicTeam(tx,viewer,ids[0],now));assert.equal(profile.memberCount,2);assert.equal(profile.history[0].points,100);assert(!JSON.stringify(profile).includes('绝不能'));assert(!JSON.stringify(profile).includes('openid'));assert(!JSON.stringify(profile).includes('ownerId'));assert(!JSON.stringify(profile).includes(users[0].id));
 await assert.rejects(db.$transaction(tx=>hall.leaderboard(tx,viewer,{cursor:'not-json'},now)));
 await db.team.update({where:{id:ids[0]},data:{seasonPoints:999}});await db.$transaction(tx=>teams.snapshot(tx,new Date(+now+300001),true));
 await assert.rejects(db.$transaction(tx=>hall.leaderboard(tx,viewer,{cursor:firstCursor},new Date(+now+300001))));
 await db.team.update({where:{id:ids[0]},data:{suspect:true}});await assert.rejects(db.$transaction(tx=>hall.publicTeam(tx,viewer,ids[0],now)));
 const outsider=await db.user.create({data:{openid:'hall:outsider'+run,inviteCode:'out'+run}});assert.deepEqual((await db.$transaction(tx=>hall.leaderboard(tx,outsider.id,{},now))).rows,[]);
 await assert.rejects(db.$transaction(tx=>hall.publicTeam(tx,outsider.id,ids[1],now)));
 const details=new MaintenanceDetails(db,teams,new Growth(),new Notify(new Wechat(db))),future=new Date(+now+600001);
 const ordered=await db.leagueShard.findMany({orderBy:{id:'asc'}}),originalSnapshot=teams.snapshotShard.bind(teams);
 teams.snapshotShard=async(transaction,scope,time,force)=>{await originalSnapshot(transaction,scope,time,force);if(scope===ordered[1].id)throw Error('injected shard failure');};
 await assert.rejects(details.snapshots(future,()=>{}),/injected shard failure/);
 assert.equal(+(await db.hallSnapshot.findUniqueOrThrow({where:{scope:ordered[0].id}})).createdAt,+future);
 assert.notEqual(+(await db.hallSnapshot.findUniqueOrThrow({where:{scope:ordered[1].id}})).createdAt,+future);
 teams.snapshotShard=originalSnapshot;await details.snapshots(future,()=>{});
 const before=await db.hallSnapshot.findMany({orderBy:{scope:'asc'}});await details.snapshots(future,()=>{});assert.deepEqual(await db.hallSnapshot.findMany({orderBy:{scope:'asc'}}),before);
 await db.redis.del('rank:'+shard.id);await teams.syncRedis();assert.equal(await db.redis.zcard('rank:'+shard.id),14);
 console.log(JSON.stringify({run,passed:28,scenarios:['paged ranking','privacy','viewer shard only','failed shard rollback','resume and idempotent snapshots','Redis rebuild excludes suspect teams']},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
