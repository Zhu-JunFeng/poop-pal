import {Prisma} from '@prisma/client';
import {Db} from './db';
import {Teams} from './teams';
import {addDays,dayKeyOf,dayStart,weekKeyOf} from './domain';
import {dailyPrizes} from './rewards';

type Tx = Prisma.TransactionClient;
const dayPrefix = 'settle:';
const dayBatchSize = 14;
const teamBatchSize = 50;

export class SettlementRunner {
 constructor(private db:Db,private teams:Teams){}

 // A busy membership transition or another worker should defer work, not queue
 // an exclusive global lock ahead of the next record request.
 private async unit(key:string,check:()=>void,work:(tx:Tx)=>Promise<void>){
  check();
  try {
   return await this.db.$transaction(async tx=>{
    const [barrier]=await tx.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock_shared(734822) AS locked`;
    if(!barrier.locked)return false;
    const [claim]=await tx.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock(hashtextextended(${key},0)) AS locked`;
    if(!claim.locked)return false;
    await tx.$executeRaw`SET LOCAL lock_timeout = '750ms'`;
    check();
    if(!await tx.jobRun.findUnique({where:{key}})){
     await work(tx);
     check();
     await tx.jobRun.create({data:{key}});
    }
    return true;
   },{timeout:20000,maxWait:2000});
  }
  catch(error){
   if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2010'&&error.meta?.code==='55P03')return false;
   throw error;
  }
 }

 async run(now:Date,check:()=>void,maxDays=dayBatchSize,maxTeams=teamBatchSize){
  const today=dayKeyOf(now);
  if(+now<+dayStart(today)+600000)return true;
  const caughtUp='settle-caught-up:'+today;
  if(await this.db.jobRun.findUnique({where:{key:caughtUp}}))return true;
  const oldest=await this.db.record.findFirst({where:{counted:true},orderBy:{ts:'asc'},select:{dayKey:true}});
  if(!oldest||oldest.dayKey>=today)return true;
  const completed=new Set((await this.db.jobRun.findMany({where:{key:{startsWith:dayPrefix}},select:{key:true}})).map(row=>row.key));
  let processedDays=0,remainingTeams=maxTeams;
  for(let day=oldest.dayKey;day<today;day=addDays(day,1)){
   check();
   const key=dayPrefix+day;
   if(completed.has(key))continue;
   if(processedDays>=maxDays)return false;
   const end=dayStart(addDays(day,1));
   const teams=await this.db.$queryRaw<Array<{id:string}>>`
    SELECT t.id FROM team t
    WHERE t.disbanded_at IS NULL AND t.created_at < ${end}
    AND NOT EXISTS (SELECT 1 FROM job_run j WHERE j.key = ${'settle-team:'+day+':'} || t.id::text)
    ORDER BY t.id LIMIT ${remainingTeams+1}
   `;
   for(const {id} of teams){
    if(remainingTeams===0)return false;
    const done=await this.unit('settle-team:'+day+':'+id,check,async tx=>{
     // Match record writes: lock affected account rows before the team row.
     await tx.$queryRaw`
      SELECT u.id FROM "user" u WHERE EXISTS (
       SELECT 1 FROM team_member m WHERE m.team_id=${id}::uuid AND m.user_id=u.id AND m.left_at IS NULL
      ) ORDER BY u.id FOR UPDATE
     `;
     await tx.$queryRaw`SELECT id FROM team WHERE id=${id}::uuid FOR UPDATE`;
     const team=await tx.team.findFirst({where:{id,disbandedAt:null,createdAt:{lt:end}}});
     if(team)await this.teams.settleTeam(tx,team,day,now);
    });
    if(!done)return false;
    remainingTeams--;
   }
   const finalized=await this.unit(key,check,async tx=>{
    await dailyPrizes(tx,day,now);
    const next=addDays(day,1);
    if(weekKeyOf(next)===next)await this.teams.weekly(tx,weekKeyOf(day),now);
   });
   if(!finalized)return false;
   processedDays++;
  }
  return this.unit(caughtUp,check,async()=>{});
 }
}
