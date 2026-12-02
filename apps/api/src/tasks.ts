import {randomUUID} from 'node:crypto';
import {Db} from './db';
import {Lease} from './lease';
// Durable state is independent of business transactions, so a rollback still leaves retry evidence.
export class Tasks {
 constructor(private db:Db){}
 async run(key:string,kind:string,work:(check:()=>void)=>Promise<'complete'|'pending'>,now:Date,intervalMs=60000){
  // Prisma's empty-update upsert can read before inserting. Let PostgreSQL resolve
  // concurrent first arrivals without resetting an existing task's retry state.
  await this.db.backgroundTask.createMany({data:[{key,kind,nextRunAt:now}],skipDuplicates:true});
  const lease=await Lease.acquire(this.db.redis,'task:'+key);if(!lease)return false;
  try{
   const runToken=randomUUID();
   const claimed=await this.db.backgroundTask.updateMany({where:{key,status:{in:['queued','retry','running']},nextRunAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]},data:{runToken,status:'running',attempts:{increment:1},leaseUntil:new Date(+now+300000),error:null}});
   if(!claimed.count)return false;
   try{const result=await work(()=>lease.assert());lease.assert();await this.db.backgroundTask.updateMany({where:{key,runToken},data:{runToken:null,status:result==='complete'?'completed':'queued',attempts:0,nextRunAt:new Date(+now+intervalMs),leaseUntil:null,error:null}});return true;}
   catch(e){const task=await this.db.backgroundTask.findUniqueOrThrow({where:{key}});await this.db.backgroundTask.updateMany({where:{key,runToken},data:{runToken:null,status:task.attempts>=8?'failed':'retry',leaseUntil:null,nextRunAt:new Date(+now+Math.min(3600000,30000*2**Math.min(task.attempts,7))),error:e instanceof Error?e.name.slice(0,80):'UnknownError'}});console.error(JSON.stringify({module:'tasks',kind,status:task.attempts>=8?'failed':'retry',attempts:task.attempts}));return false;}
  }finally{await lease.release().catch(()=>undefined);}
 }
}
