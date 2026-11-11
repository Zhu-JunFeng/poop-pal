import {Injectable} from '@nestjs/common';
import {Prisma, User} from '@prisma/client';
import {z} from 'zod';
import {Teams} from './teams';
import {ensure} from './errors';
import {addDays,dayKeyOf,dayStart,weekKeyOf} from './domain';
type Tx=Prisma.TransactionClient;
export function competitionMultiplier(week:string,anchor:string){const days=(Date.parse(week+'T00:00:00Z')-Date.parse(anchor+'T00:00:00Z'))/86400000;return ((Math.floor(days/7)%8)+8)%8===7?1.3:1.15;}
@Injectable()
export class Competitions {
 constructor(private teams:Teams){}
 async next(tx:Tx,now:Date){
  const weekKey=addDays(weekKeyOf(dayKeyOf(now)),7);const anchor=await tx.config.findUniqueOrThrow({where:{key:'seasonAnchor'}});
  return tx.competition.upsert({where:{weekKey},create:{weekKey,version:'weekly-v1',multiplier:competitionMultiplier(weekKey,String(anchor.value)),startsAt:dayStart(weekKey),endsAt:dayStart(addDays(weekKey,7)),createdAt:now},update:{}});
 }
 async summary(tx:Tx,teamId:string,weekKey:string,now:Date){
  const event=await tx.competition.findUnique({where:{weekKey}});if(!event)return null;
  const enrollment=await tx.competitionEnrollment.findUnique({where:{teamId_weekKey:{teamId,weekKey}}});
  const result=enrollment?.status==='registered'?await tx.teamWeekly.findUnique({where:{teamId_weekKey:{teamId,weekKey}}}):null;
  return {weekKey,version:event.version,multiplier:Number(event.multiplier),startsAt:event.startsAt,endsAt:event.endsAt,state:now<event.startsAt?'registration':now<event.endsAt?'running':result?.settled?'settled':'settling',registered:enrollment?.status==='registered',result:result?{points:Number(result.points),multiplier:Number(result.multiplier),rank:result.settled?result.rank:null,settled:result.settled,scope:result.settledScope}:null};
 }
 async overview(tx:Tx,teamId:string,user:User,now:Date){const team=await this.teams.access(tx,teamId,user.id);const next=await this.next(tx,now);const week=weekKeyOf(dayKeyOf(now));return {isOwner:team.ownerId===user.id,memberCount:await tx.teamMember.count({where:{teamId,leftAt:null}}),current:await this.summary(tx,teamId,week,now),next:await this.summary(tx,teamId,next.weekKey,now),previous:await this.summary(tx,teamId,addDays(week,-7),now)};}
 async register(tx:Tx,teamId:string,user:User,body:unknown,now:Date){
  const data=z.object({weekKey:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),register:z.boolean()}).strict().parse(body);
  await this.teams.access(tx,teamId,user.id,true);const event=await this.next(tx,now);
  ensure(data.weekKey===event.weekKey&&now<event.startsAt,'报名已截止，只能报名下一竞赛周');
  if(data.register)ensure(await tx.teamMember.count({where:{teamId,leftAt:null}})>=2,'至少两名在队成员才能报名');
  await tx.competitionEnrollment.upsert({where:{teamId_weekKey:{teamId,weekKey:event.weekKey}},create:{teamId,weekKey:event.weekKey,status:data.register?'registered':'cancelled',multiplier:event.multiplier,createdAt:now},update:{status:data.register?'registered':'cancelled',multiplier:event.multiplier}});
  await tx.auditLog.create({data:{actor:user.id,action:data.register?'competition.register':'competition.cancel',targetId:teamId,detail:{weekKey:event.weekKey,version:event.version},createdAt:now}});
  return this.summary(tx,teamId,event.weekKey,now);
 }
}
