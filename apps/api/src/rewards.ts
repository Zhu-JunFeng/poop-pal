import {Prisma} from '@prisma/client';import {z} from 'zod';import {ensure} from './errors';
export const rewardCatalog=require('@tongtong/shared/src/rewards-v1.json') as {version:string;items:Array<{id:string;name:string;slot:string;color?:string;pose?:string;redeem?:string;source:string}>};
type Tx=Prisma.TransactionClient;
export async function reward(tx:Tx,userId:string,itemId:string,source:string,eventAt:Date,now:Date,quantity=1,days?:number){
 const start=await tx.config.findUnique({where:{key:'rewardsV1Start'}});if(!start||eventAt<new Date(String(start.value)))return null;
 ensure(rewardCatalog.items.some(x=>x.id===itemId),'奖励未配置');return tx.rewardGrant.upsert({where:{sourceKey:source+':'+userId+':'+itemId},update:{},create:{userId,itemId,sourceKey:source+':'+userId+':'+itemId,quantity,remaining:quantity,expireAt:days?new Date(+now+days*86400000):null,createdAt:now}});
}
const available=(userId:string,now:Date,itemId?:string)=>({userId,...(itemId?{itemId}:{}),remaining:{gt:0},OR:[{expireAt:null},{expireAt:{gt:now}}]});
export async function appearance(tx:Tx,userId:string,now:Date,teamId?:string){
 const ownerKey=teamId?'team:'+teamId:'user:'+userId,rows=await tx.equipment.findMany({where:{ownerKey}}),result:Record<string,string>={};
 for(const e of rows){if(e.teamId&&await tx.teamEntitlement.findFirst({where:{teamId:e.teamId,itemId:e.itemId,OR:[{expireAt:null},{expireAt:{gt:now}}]}})){result[e.slot]=e.itemId;continue;}if(e.teamId&&!await tx.teamMember.findFirst({where:{teamId:e.teamId,userId:e.userId,leftAt:null}}))continue;if(await tx.rewardGrant.findFirst({where:available(e.userId,now,e.itemId)}))result[e.slot]=e.itemId;}
 if(!teamId&&await tx.rewardGrant.findFirst({where:available(userId,now,'sticker-party-pack')}))result.pack='sticker-party-pack';
 return result;
}
export async function inventory(tx:Tx,userId:string,now:Date){const grants=await tx.rewardGrant.findMany({where:{userId},orderBy:{createdAt:'desc'}});return {version:rewardCatalog.version,items:rewardCatalog.items.map(item=>({...item,quantity:grants.filter(g=>g.itemId===item.id&&(!g.expireAt||g.expireAt>now)).reduce((n,g)=>n+g.remaining,0)})),equipped:await appearance(tx,userId,now),ledger:grants.slice(0,50).map(g=>({id:g.id,itemId:g.itemId,quantity:g.quantity,remaining:g.remaining,expireAt:g.expireAt,createdAt:g.createdAt,source:g.sourceKey.split(':')[0]}))};}
export async function equip(tx:Tx,userId:string,body:unknown,now:Date){const data=z.object({slot:z.enum(['frame','title','skin','card','sticker','crest','hat','decor','report']),itemId:z.string().nullable(),teamId:z.string().uuid().optional()}).strict().parse(body);const ownerKey=data.teamId?'team:'+data.teamId:'user:'+userId;
 if(data.teamId){const t=await tx.team.findUnique({where:{id:data.teamId}});ensure(t&&!t.disbandedAt&&t.ownerId===userId,'仅队长可设置队伍外观');ensure(['crest','decor'].includes(data.slot),'队伍仅可装备队徽效果或装饰');}else ensure(!['crest','decor'].includes(data.slot),'请选择要装饰的队伍');
 if(data.itemId===null){await tx.equipment.deleteMany({where:{ownerKey,slot:data.slot}});return {ok:true};}
 const item=rewardCatalog.items.find(x=>x.id===data.itemId);ensure(item&&item.slot===data.slot,'装扮位置不匹配');ensure((data.teamId&&await tx.teamEntitlement.findFirst({where:{teamId:data.teamId,itemId:item.id,OR:[{expireAt:null},{expireAt:{gt:now}}]}}))||await tx.rewardGrant.findFirst({where:available(userId,now,item.id)}),'尚未获得或已经到期');
 await tx.equipment.upsert({where:{ownerKey_slot:{ownerKey,slot:data.slot}},create:{ownerKey,slot:data.slot,userId,itemId:item.id,teamId:data.teamId},update:{userId,itemId:item.id}});return {ok:true};
}
export async function redeem(tx:Tx,userId:string,body:unknown,now:Date){const {itemId}=z.object({itemId:z.string()}).strict().parse(body);const item=rewardCatalog.items.find(x=>x.id===itemId);ensure(item?.redeem,'此装扮不能用券兑换');ensure(!await tx.rewardGrant.findFirst({where:available(userId,now,itemId)}),'已经拥有这件装扮');
 const ticket=await tx.rewardGrant.findFirst({where:available(userId,now,item.redeem),orderBy:[{expireAt:'asc'},{createdAt:'asc'}]});ensure(ticket,'没有可用兑换券');const used=await tx.rewardGrant.updateMany({where:{id:ticket.id,remaining:{gt:0}},data:{remaining:{decrement:1}}});ensure(used.count,'兑换券已使用，请刷新');
 await tx.rewardGrant.create({data:{userId,itemId,sourceKey:`redeem:${userId}:${itemId}`,quantity:1,remaining:1,createdAt:now}});return {ok:true};
}

export async function dailyPrizes(tx:Tx,day:string,now:Date){
 const {dayStart,addDays}=require('./domain') as typeof import('./domain');const rows=await tx.teamDaily.findMany({where:{dayKey:day,settled:true},include:{team:true},orderBy:[{s:'desc'},{teamId:'asc'}]});const won=new Set<string>();
 for(const row of rows){const t=row.team;if(!t.shardId||t.suspect||t.disbandedAt||won.has(t.shardId)||Number(row.s)<=0)continue;won.add(t.shardId);const source=`daily:${day}:${t.id}`;let awarded=false;for(const m of await tx.teamMember.findMany({where:{teamId:t.id,leftAt:null,joinedAt:{lt:dayStart(addDays(day,1))}}})){const old=await tx.rewardGrant.findUnique({where:{sourceKey:source+':'+m.userId+':crest-daily'}});if(!old&&await reward(tx,m.userId,'crest-daily',source,dayStart(addDays(day,1)),now,1,1))awarded=true;}
  if(awarded)await tx.hallEvent.create({data:{teamId:t.id,kind:'daily',text:`「${t.name}」成为昨日分区日冠`,createdAt:now}});
 }
}
export async function seasonPrizes(tx:Tx,newSeason:string,now:Date){
 const {dayStart,addDays}=require('./domain') as typeof import('./domain');const previous=addDays(newSeason,-56),lastWeek=addDays(newSeason,-7),rows=await tx.teamSeason.findMany({where:{seasonKey:previous,points:{gt:0}},include:{team:true},orderBy:[{points:'desc'},{teamId:'asc'}]});const won=new Set<string>();
 for(const row of rows){const t=row.team;if(t.suspect||t.disbandedAt)continue;const frozen=await tx.teamWeekly.findUnique({where:{teamId_weekKey:{teamId:t.id,weekKey:lastWeek}}});if(!frozen?.settled||!frozen.settledScope||won.has(frozen.settledScope))continue;won.add(frozen.settledScope);
  for(const m of await tx.teamMember.findMany({where:{teamId:t.id,leftAt:null,joinedAt:{lt:dayStart(newSeason)}}}))for(const item of ['crest-season','title-season','skin-ticket'])await reward(tx,m.userId,item,`season:${previous}:${t.id}`,dayStart(newSeason),now,item==='skin-ticket'?3:1);
 }
}
