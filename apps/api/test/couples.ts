import {Moderation} from '../src/moderation';
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {Db} from '../src/db';import {Wechat} from '../src/wechat';import {Growth} from '../src/growth';import {Notify} from '../src/notify';import {Teams} from '../src/teams';import {Records} from '../src/records';import {Couples} from '../src/couples';import {Api} from '../src/api';import {Exports} from '../src/exports';import {Social} from '../src/social';import {TeamOperations} from '../src/team-operations';import {Competitions} from '../src/competitions';import {Hall} from '../src/hall';
const db=new Db(),wx=new Wechat(db),growth=new Growth(),notify=new Notify(wx),teams=new Teams(db,growth,notify),records=new Records(growth,teams,wx),couples=new Couples(teams,records);
let passed=0;const check=(value:unknown,label:string)=>{assert(value,label);passed++;};async function rejects(p:Promise<unknown>){await assert.rejects(p);passed++;}
async function main(){
 assert(process.env.DATABASE_URL?.includes('schema=couples_'),'Use isolated couples schema');await db.onModuleInit();const run=randomUUID().slice(0,8),now=new Date('2026-11-11T12:00:00+08:00');
 const [a,b,c]=await Promise.all([0,1,2].map(i=>db.user.create({data:{openid:'couple:'+run+i,inviteCode:run+i}})));
 const team=await db.team.create({data:{name:'双人纪念测试',type:'couple',ownerId:a.id,code:run,codeExpireAt:now,crestSeed:1}});
 await db.teamMember.create({data:{teamId:team.id,userId:a.id,type:'couple',role:'owner',joinedAt:new Date('2026-11-05T00:00:00+08:00')}});
 const album=(user=a,month='2026-11')=>db.$transaction(tx=>couples.album(tx,team.id,user,{month},now));
 let result=await album();check(!result.available&&result.syncCount===null&&result.anniversary===null,'one member and null anniversary');
 await db.teamMember.create({data:{teamId:team.id,userId:b.id,type:'couple',joinedAt:new Date('2026-11-05T00:00:00+08:00')}});
 await rejects(db.$transaction(tx=>couples.anniversary(tx,team.id,b,{date:'2026-11-01'},now)));
 await rejects(db.$transaction(tx=>couples.anniversary(tx,team.id,a,{date:'2026-02-30'},now)));
 await rejects(db.$transaction(tx=>couples.anniversary(tx,team.id,a,{date:'2026-11-12'},now)));
 await db.$transaction(tx=>couples.anniversary(tx,team.id,a,{date:'2026-11-01'},now));check((await album()).togetherDays===11,'anniversary date');
 async function record(userId:string,day:string,time:string,extra:object={}){return db.record.create({data:{userId,ts:new Date(day+'T'+time+'+08:00'),dayKey:day,shape:1,counted:true,review:'测试',reviewId:1,note:'不能进入纪念册的备注',...extra}});}
 await record(a.id,'2026-11-10','08:00:00');await record(b.id,'2026-11-10','08:20:00');await record(a.id,'2026-11-10','09:00:00',{shape:2});
 await record(a.id,'2026-11-09','08:00:00');await record(b.id,'2026-11-09','08:20:00.001');
 await record(a.id,'2026-11-01','08:00:00');await record(b.id,'2026-11-01','08:00:00');await record(a.id,'2026-11-08','08:00:00',{isBackfill:true,counted:false});
 result=await album();check(result.available,'both visible');check(result.syncCount===1,'inclusive twenty-minute boundary');check(result.days.length===2,'exclude prejoin and backfill');check(result.days[0].entries.length===2&&result.days[0].entries[0].shape===1,'first daily record only');check(!JSON.stringify(result).includes('备注'),'no private notes');
 await db.user.update({where:{id:b.id},data:{settings:{visibility:'self',noteVisible:false}}});
 for(const user of [a,b]){result=await album(user);check(!result.available&&result.days.length===0&&result.syncCount===null,'mutual privacy');}
 const api=new Api(db,wx,growth,teams,records,notify,new Exports(),new Social(growth),new TeamOperations(teams),new Competitions(teams),new Hall(teams),couples,new Moderation(teams));
 await rejects(db.$transaction(tx=>api.dispatch(tx,'POST','/cards',{kind:'couple',id:team.id},{},a,now)));
 await db.user.update({where:{id:b.id},data:{settings:{visibility:'team',noteVisible:false}}});
 const card=await db.$transaction(tx=>api.dispatch(tx,'POST','/cards',{kind:'couple',id:team.id,month:'2026-10'},{},a,now)) as any;check(card.payload.text.includes('2026-10'),'card respects selected month');check(!JSON.stringify((await db.share.findUniqueOrThrow({where:{scene:card.scene}})).payload).includes('2026-10'),'landing hides album data');
 await rejects(album(c));await rejects(album(a,'2026-13'));await rejects(album(a,'2026-12'));
 await db.$transaction(tx=>couples.anniversary(tx,team.id,a,{date:null},now));check((await album()).togetherDays===null,'clear anniversary restores unknown');
 await db.teamMember.updateMany({where:{teamId:team.id,userId:b.id,leftAt:null},data:{leftAt:now}});check(!(await album()).available,'left partner records hidden');
 console.log(JSON.stringify({run,passed,scenarios:['nullable anniversary','owner authority','valid dates','mutual visibility','twenty-minute boundary','prejoin/backfill excluded','no notes','selected-month card','no public album details','leave hides history']},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
