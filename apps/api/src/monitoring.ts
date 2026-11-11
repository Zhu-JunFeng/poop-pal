import {Prisma} from '@prisma/client';import {statfsSync} from 'node:fs';
type Sample={at:number;duration:number;failed:boolean;kind:'api'|'wechat'};
export class Metrics {
 private samples:Sample[]=[];private head=0;private discarded=0;
 observe(kind:Sample['kind'],duration:number,failed:boolean,now=Date.now()){this.samples.push({at:now,duration,failed,kind});while(this.head<this.samples.length&&(this.samples[this.head].at<=now-300000||this.samples.length-this.head>60000)){if(this.samples[this.head].at>now-300000)this.discarded++;this.head++;}if(this.head>1000){this.samples=this.samples.slice(this.head);this.head=0;}}
 snapshot(now=Date.now()){const rows=this.samples.slice(this.head).filter(s=>s.at>now-300000);const summarize=(kind:Sample['kind'])=>{const values=rows.filter(x=>x.kind===kind),times=values.map(x=>x.duration).sort((a,b)=>a-b);return {requests:values.length,failures:values.filter(x=>x.failed).length,errorRate:values.length?values.filter(x=>x.failed).length/values.length:0,p95Ms:times.length?times[Math.ceil(times.length*.95)-1]:null};};return {windowSeconds:300,api:summarize('api'),wechat:summarize('wechat'),discardedSamples:this.discarded};}
}
export const metrics=new Metrics();
export function metricAlerts(sample:ReturnType<Metrics['snapshot']>){const alerts:string[]=[];if(sample.api.errorRate>.01)alerts.push('API_5XX_RATE');if((sample.api.p95Ms||0)>500)alerts.push('API_P95');if(sample.wechat.errorRate>.05)alerts.push('WECHAT_FAILURE_RATE');return alerts;}
export async function operationalHealth(tx:Prisma.TransactionClient,now:Date){
 const sample=metrics.snapshot(),alerts=metricAlerts(sample);
 const [failedTasks,staleTasks,deliveryErrors,unknownNotifications,connections]=await Promise.all([
 tx.backgroundTask.count({where:{status:'failed'}}),tx.backgroundTask.count({where:{status:'running',leaseUntil:{lt:now}}}),tx.order.count({where:{deliveryError:{not:null}}}),tx.notification.count({where:{status:'unknown'}}),
 tx.$queryRaw<Array<{connections:bigint;maximum:number}>>`SELECT count(*) AS connections,current_setting('max_connections')::int AS maximum FROM pg_stat_activity`]);
 let disk:{usedRatio:number}|null=null;try{const s=statfsSync(process.cwd());disk={usedRatio:1-s.bavail/s.blocks};}catch{}
 if(failedTasks)alerts.push('TASK_FAILED');if(staleTasks)alerts.push('TASK_STALE');if(deliveryErrors)alerts.push('PAYMENT_REVIEW');if(Number(connections[0].connections)/connections[0].maximum>.8)alerts.push('DB_CONNECTIONS');if(disk&&disk.usedRatio>.8)alerts.push('DISK_USAGE');
 return {scope:'当前API进程最近5分钟；多实例需由监控平台聚合',sample,alerts,failedTasks,staleTasks,deliveryErrors,unknownNotifications,connections:{used:Number(connections[0].connections),maximum:connections[0].maximum},disk,checkedAt:now};
}
export const logPath=(path:string)=>path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id').replace(/(\/scene\/)[^/]+/g,'$1:scene');
