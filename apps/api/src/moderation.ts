import {Injectable} from '@nestjs/common';import {Prisma,User} from '@prisma/client';import {z} from 'zod';
import {Teams} from './teams';import {BizError,ensure,notFound} from './errors';
type Tx=Prisma.TransactionClient;
@Injectable()
export class Moderation {
 constructor(private teams:Teams){}
 async access(tx:Tx,userId:string){const role=await tx.operator.findUnique({where:{userId}});if(!role||!['reviewer','admin'].includes(role.role))throw new BizError(403,3002,'没有运营权限');return role;}
 async report(tx:Tx,u:User,body:unknown,now:Date){
  const data=z.object({targetType:z.enum(['team_name','event']),targetId:z.string().min(1).max(50),reason:z.string().trim().min(1).max(200).default('内容不合适，请复核')}).strict().parse(body);
  let teamId=data.targetId,evidence='';if(data.targetType==='event'){ensure(/^\d+$/.test(data.targetId),'播报标识无效');const event=await tx.hallEvent.findUnique({where:{id:Number(data.targetId)}});if(!event||event.hiddenAt)throw notFound();teamId=event.teamId;evidence=event.text;}
  else z.string().uuid().parse(teamId);
  const target=await tx.team.findUnique({where:{id:teamId}});if(!target||target.disbandedAt)throw notFound();
  if(data.targetType==='team_name')evidence=target.name;
  const mine=await this.teams.active(tx,u.id);ensure(mine.some(t=>t.id===teamId||(t.shardId&&t.shardId===target.shardId)),'只能反馈当前可见的队伍内容');
  const existing=await tx.moderationCase.findFirst({where:{reporterId:u.id,targetType:data.targetType,targetId:data.targetId,status:{in:['pending','appealed']}}});if(existing)return {ok:true,id:existing.id};
  const c=await tx.moderationCase.create({data:{...data,evidence,reporterId:u.id,subjectId:target.ownerId,createdAt:now,updatedAt:now}});
  await tx.auditLog.create({data:{actor:u.id,action:'moderation.report',targetId:c.id,detail:{targetType:data.targetType},createdAt:now}});return {ok:true,id:c.id};
 }
 async mine(tx:Tx,userId:string){const rows=await tx.moderationCase.findMany({where:{OR:[{reporterId:userId},{subjectId:userId}]},orderBy:{createdAt:'desc'},take:50});return {items:rows.map(c=>({id:c.id,targetType:c.targetType,status:c.status,decision:c.decision,resolution:c.resolution,version:c.version,createdAt:c.createdAt,isSubject:c.subjectId===userId,canAppeal:c.subjectId===userId&&c.status==='resolved'&&c.decision!=='dismiss'&&!c.appeal}))};}
 async appeal(tx:Tx,u:User,id:string,body:unknown,now:Date){const {text,version}=z.object({text:z.string().trim().min(1).max(500),version:z.number().int().positive()}).strict().parse(body);const c=await tx.moderationCase.findUnique({where:{id}});if(!c||c.subjectId!==u.id)throw notFound();ensure(c.status==='resolved'&&c.decision!=='dismiss'&&!c.appeal,'此反馈暂不能申诉');
  const result=await tx.moderationCase.updateMany({where:{id,version,status:'resolved',appeal:null},data:{appeal:text,status:'appealed',version:{increment:1},updatedAt:now}});ensure(result.count,'处理状态已更新，请刷新');await tx.auditLog.create({data:{actor:u.id,action:'moderation.appeal',targetId:id,detail:{version},createdAt:now}});return {ok:true};}
 async list(tx:Tx,u:User,query:Record<string,unknown>){await this.access(tx,u.id);const {status}=z.object({status:z.enum(['pending','appealed','resolved']).default('pending')}).strict().parse(query);return {items:await tx.moderationCase.findMany({where:{status},orderBy:{createdAt:'asc'},take:100})};}
 async resolve(tx:Tx,u:User,id:string,body:unknown,now:Date){const role=await this.access(tx,u.id);const data=z.object({version:z.number().int().positive(),decision:z.enum(['dismiss','reset_name','hide_event','hide_chat','uphold','restrict_rank']),resolution:z.string().trim().min(2).max(200)}).strict().parse(body);
  const c=await tx.moderationCase.findUnique({where:{id}});if(!c)throw notFound();ensure(c.status==='pending'||c.status==='appealed','已处理，请刷新');ensure(c.subjectId!==u.id&&c.reporterId!==u.id,'不能复核自己参与的反馈');
  ensure(data.decision!=='uphold'||c.status==='appealed','仅申诉可维持原处理');ensure(data.decision!=='reset_name'||c.targetType==='team_name','处理类型不匹配');ensure(data.decision!=='hide_event'||c.targetType==='event','处理类型不匹配');
  if(data.decision==='restrict_rank'){ensure(role.role==='admin','仅管理员可限制排名');ensure(c.targetType==='risk_rank','低置信度线索不能直接处罚');}
  // A successful appeal closes review; removed content is not automatically re-published.
  const changed=await tx.moderationCase.updateMany({where:{id,version:data.version,status:c.status},data:{decision:data.decision,resolution:data.resolution,status:'resolved',version:{increment:1},updatedAt:now}});ensure(changed.count,'处理状态已更新，请刷新');
  if(data.decision==='reset_name'){const team=await tx.team.update({where:{id:c.targetId},data:{name:'待修改队名'}});if(team.shardId)await this.teams.snapshotShard(tx,team.shardId,now,true);}
  if(data.decision==='restrict_rank'||(data.decision==='dismiss'&&c.status==='appealed'&&c.decision==='restrict_rank')){const team=await tx.team.update({where:{id:c.targetId},data:{suspect:data.decision==='restrict_rank'}});if(team.shardId)await this.teams.snapshotShard(tx,team.shardId,now,true);}
  if(data.decision==='hide_chat'){ensure(['chat','direct_chat'].includes(c.targetType),'处理类型不匹配');if(c.targetType==='direct_chat')await tx.directMessage.updateMany({where:{id:c.targetId},data:{hiddenAt:now}});else await tx.teamChatMessage.updateMany({where:{id:c.targetId},data:{hiddenAt:now}});}
  if(data.decision==='hide_event')await tx.hallEvent.update({where:{id:Number(c.targetId)},data:{hiddenAt:now}});
  await tx.auditLog.create({data:{actor:u.id,action:'moderation.resolve',targetId:id,detail:{decision:data.decision,version:data.version},createdAt:now}});return {ok:true};
 }
 async erase(tx:Tx,userId:string){await tx.accountSignal.deleteMany({where:{userId}});await tx.operator.deleteMany({where:{userId}});await tx.moderationCase.updateMany({where:{reporterId:userId},data:{reporterId:null,reason:'举报人已注销'}});await tx.moderationCase.updateMany({where:{subjectId:userId},data:{subjectId:null,appeal:null,evidence:'关联账号已注销'}});}
}
