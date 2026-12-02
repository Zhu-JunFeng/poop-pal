import {Prisma} from '@prisma/client';
import {Db} from './db';
import {reviewRisks} from './risk';
import {addDays,dayKeyOf} from './domain';

export class RiskRunner {
 constructor(private db:Db){}
 // Risk evaluation writes review cases only; frequency is one aggregate snapshot after the barrier.
 // Membership, account deletion and moderation transitions still take the exclusive barrier.
 private async write(check:()=>void,work:(transaction:Prisma.TransactionClient)=>Promise<void>){
  check();
  await this.db.$transaction(async transaction=>{
   await transaction.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;
   check();await work(transaction);check();
  },{timeout:20000,maxWait:5000,isolationLevel:'ReadCommitted'});
 }
 async run(now:Date,check:()=>void){
  const key='risk-hour:'+Math.floor(+now/3600000);
  check();if(await this.db.jobRun.findUnique({where:{key}}))return;
  await this.write(check,async transaction=>{await transaction.accountSignal.deleteMany({where:{dayKey:{lt:addDays(dayKeyOf(now),-6)}}});});
  let cursor:string|undefined;
  for(;;){
   check();
   const teams=await this.db.team.findMany({where:{disbandedAt:null,...(cursor?{id:{gt:cursor}}:{})},select:{id:true},orderBy:{id:'asc'},take:100});
   if(!teams.length)break;
   await this.write(check,transaction=>reviewRisks(transaction,now,{teamIds:teams.map(team=>team.id)},check));
   cursor=teams[teams.length-1].id;
  }
  const pools=await this.db.leagueShard.groupBy({by:['pool','seasonKey'],orderBy:[{seasonKey:'asc'},{pool:'asc'}]});
  for(const pool of pools)await this.write(check,transaction=>reviewRisks(transaction,now,pool));
  await this.write(check,async transaction=>{await transaction.jobRun.upsert({where:{key},create:{key},update:{}});});
 }
}
