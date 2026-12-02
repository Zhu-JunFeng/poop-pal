import {Prisma} from '@prisma/client';
import {Db} from './db';
import {Teams} from './teams';
import {Growth} from './growth';
import {Notify,templates} from './notify';
import {dayKeyOf,reportWindow,weekKeyOf} from './domain';

export class MaintenanceDetails {
 constructor(private db:Db,private teams:Teams,private growth:Growth,private notify:Notify){}
 private async writeReminder(userId:string,check:()=>void,work:(transaction:Prisma.TransactionClient)=>Promise<void>){
  check();
  await this.db.$transaction(async transaction=>{
   // Membership changes, grant revocation and account deletion still use the exclusive barrier.
   const [barrier]=await transaction.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock_shared(734822) AS locked`;
   if(!barrier.locked)return;
   // Hall rank notifications already serialize quota consumption on this same row.
   const users=await transaction.$queryRaw<Array<{id:string}>>`
    SELECT id FROM "user" WHERE id=${userId}::uuid AND deleted_at IS NULL FOR UPDATE SKIP LOCKED
   `;
   if(!users.length)return;
   check();await work(transaction);check();
  },{timeout:5000,maxWait:2000});
 }
 private async writeReport(teamId:string,week:string,check:()=>void,work:(transaction:Prisma.TransactionClient)=>Promise<void>){
  check();
  await this.db.$transaction(async transaction=>{
   await transaction.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;
   await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'report:'+teamId+':'+week},0))`;
   check();await work(transaction);check();
  },{timeout:20000,maxWait:5000,isolationLevel:'ReadCommitted'});
 }
 async reports(now:Date,check:()=>void){
  const window=reportWindow(now);let cursor:string|undefined;
  for(;;){
   check();
   const teams=await this.db.team.findMany({where:{disbandedAt:null,createdAt:{lt:window.end},...(cursor?{id:{gt:cursor}}:{})},select:{id:true},orderBy:{id:'asc'},take:100});
   if(!teams.length)return;
   const completed=new Set((await this.db.weeklyReport.findMany({where:{teamId:{in:teams.map(t=>t.id)},weekKey:window.key},select:{teamId:true}})).map(r=>r.teamId));
   for(const team of teams.filter(t=>!completed.has(t.id)))await this.writeReport(team.id,window.key,check,async transaction=>{
    if(await transaction.team.findFirst({where:{id:team.id,disbandedAt:null}}))await this.growth.report(transaction,team.id,now);
   });
   cursor=teams[teams.length-1].id;
  }
 }
 async snapshots(now:Date,check:()=>void){
  let cursor:string|undefined;
  for(;;){
   check();
   const shards=await this.db.leagueShard.findMany({where:cursor?{id:{gt:cursor}}:{},select:{id:true},orderBy:{id:'asc'},take:100});
   if(!shards.length)return;
   for(const shard of shards)await this.teams.refreshSnapshot(shard.id,now,false,check);
   cursor=shards[shards.length-1].id;
  }
 }
 async reminders(now:Date,check:()=>void){
  const local=new Date(+now+8*3600000);
  if(local.getUTCHours()!==21)return;
  check();
  const eligibleTemplates=['daily_remind','last_one',...(local.getUTCDay()===0?['weekly_report']:[])].filter(key=>templates[key]);
  if(!eligibleTemplates.length)return;
  const day=dayKeyOf(now),window=reportWindow(now);let cursor:string|undefined;
  for(;;){
   check();
   const users=await this.db.user.findMany({where:{deletedAt:null,grants:{some:{usedAt:null,template:{in:eligibleTemplates}}},...(cursor?{id:{gt:cursor}}:{})},select:{id:true},orderBy:{id:'asc'},take:100});
   if(!users.length)return;
   const sunday=local.getUTCDay()===0;
   const keys=(userId:string)=>eligibleTemplates.flatMap(template=>{
    if(template==='daily_remind')return [`daily:${userId}:${day}`];
    if(template==='weekly_report')return [`report:${userId}:${window.key}`];
    return [`last:${userId}:${weekKeyOf(day)}`];
   });
   const queued=new Set((await this.db.notification.findMany({
    where:{key:{in:users.flatMap(user=>keys(user.id))}},select:{key:true}
   })).map(row=>row.key));
   for(const candidate of users.filter(user=>keys(user.id).some(key=>!queued.has(key))))await this.writeReminder(candidate.id,check,async transaction=>{
    const user=await transaction.user.findFirst({where:{id:candidate.id,deletedAt:null}});if(!user)return;
    const settings=user.settings as Record<string,unknown>;
    if(templates.daily_remind&&!await transaction.record.count({where:{userId:user.id,dayKey:day,counted:true}}))await this.notify.queue(transaction,user,'daily_remind',`daily:${user.id}:${day}`,now);
    if(sunday&&templates.weekly_report&&await transaction.teamMember.count({where:{userId:user.id,leftAt:null}}))await this.notify.queue(transaction,user,'weekly_report',`report:${user.id}:${window.key}`,now);
    if(templates.last_one&&settings.lastOneNotify)for(const team of await this.teams.active(transaction,user.id)){
     const members=await transaction.teamMember.findMany({where:{teamId:team.id,leftAt:null}});
     const done=await transaction.record.findMany({where:{userId:{in:members.map(member=>member.userId)},dayKey:day,counted:true},select:{userId:true},distinct:['userId']});
     if(members.length>=2&&done.length===members.length-1&&!done.some(record=>record.userId===user.id))await this.notify.queue(transaction,user,'last_one',`last:${user.id}:${weekKeyOf(day)}`,now);
    }
   });
   cursor=users[users.length-1].id;
  }
 }
}
