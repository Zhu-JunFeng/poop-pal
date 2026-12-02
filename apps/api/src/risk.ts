import {peerBaselines} from './risk-baseline';
import {Prisma} from '@prisma/client';import {createHmac} from 'node:crypto';import {config} from './config';import {dayKeyOf,addDays} from './domain';
type Tx=Prisma.TransactionClient;
export async function captureSignal(tx:Tx,userId:string,now:Date,network?:string,install?:string){const hash=(kind:string,value?:string)=>value?createHmac('sha256',config.JWT_SECRET).update(kind+':'+value).digest('hex'):null;const dayKey=dayKeyOf(now);await tx.accountSignal.upsert({where:{userId_dayKey:{userId,dayKey}},create:{userId,dayKey,networkHash:hash('network',network),installHash:hash('install',install)},update:{networkHash:hash('network',network),...(install?{installHash:hash('install',install)}:{})}});}
export async function reviewRisks(tx:Tx,now:Date,scope?:{teamId:string}|{teamIds:string[]}|{pool:number;seasonKey:string},check:()=>void=()=>{}){
 const day=dayKeyOf(now);if(!scope)await tx.accountSignal.deleteMany({where:{dayKey:{lt:addDays(day,-6)}}});
 const enqueue=async(type:string,id:string,subjectId:string,evidence:object)=>{const dedupeKey=`risk-v1:${type}:${id}:${day}`;await tx.moderationCase.upsert({where:{dedupeKey},update:{},create:{dedupeKey,targetType:type,targetId:id,subjectId,reason:'自动发现线索，仅供人工复核，不代表违规',evidence:JSON.stringify({version:'risk-v1',day,...evidence}),createdAt:now,updatedAt:now}});};
 const teams=scope&&'pool' in scope?[]:await tx.team.findMany({where:{disbandedAt:null,...(scope&&'teamId' in scope?{id:scope.teamId}:scope&&'teamIds' in scope?{id:{in:scope.teamIds}}:{})}});
 const allMembers=teams.length?await tx.teamMember.findMany({where:{teamId:{in:teams.map(t=>t.id)},leftAt:null}}):[];
 const allIds=[...new Set(allMembers.map(m=>m.userId))];
 const allSignals=allIds.length?await tx.accountSignal.findMany({where:{userId:{in:allIds},dayKey:day}}):[];
 // Membership/signals are protected by the shared transition barrier; all mutable
 // record-frequency inputs come from this one aggregate statement.
 const frequency=allIds.length?await tx.record.groupBy({by:['userId'],where:{userId:{in:allIds},dayKey:day,isBackfill:false},_count:true}):[];
 for(const team of teams){
  check();const ids=new Set(allMembers.filter(m=>m.teamId===team.id).map(m=>m.userId));
  const signals=allSignals.filter(s=>ids.has(s.userId));
  for(const [field,threshold] of [['networkHash',5],['installHash',3]] as const){const counts=new Map<string,number>();for(const s of signals){const value=s[field];if(value)counts.set(value,(counts.get(value)||0)+1);}const count=Math.max(0,...counts.values());if(count>=threshold)await enqueue(field==='networkHash'?'risk_network':'risk_install',team.id,team.ownerId,{matchingAccounts:count,threshold,confidence:'low',note:'共享网络或安装线索不可单独作为处罚依据'});}
  const max=Math.max(0,...frequency.filter(r=>ids.has(r.userId)).map(r=>r._count));if(max>=12)await enqueue('risk_frequency',team.id,team.ownerId,{maxRecordsPerMember:max,threshold:12,confidence:'low'});
 }
 // Compare settled daily gain with the other teams in the same pool; insufficient peers are unknown.
 if(scope&&('teamId' in scope||'teamIds' in scope))return;
 const previous=addDays(day,-1),daily=await tx.teamDaily.findMany({where:{dayKey:previous,settled:true,...(scope&&'pool' in scope?{team:{shard:{pool:scope.pool,seasonKey:scope.seasonKey}}}:{})},include:{team:{include:{shard:true}}}});
 const groups=new Map<string,Array<{teamId:string;score:number}>>();
 for(const candidate of daily){const shard=candidate.team.shard;if(!shard)continue;const key=shard.seasonKey+':'+shard.pool;const rows=groups.get(key)||[];rows.push({teamId:candidate.teamId,score:Number(candidate.s)});groups.set(key,rows);}
 const baselines=new Map<string,{p99:number;peerCount:number}>();
 for(const rows of groups.values())for(const [teamId,baseline] of peerBaselines(rows))baselines.set(teamId,baseline);
 for(const candidate of daily){if(!candidate.team.shard||candidate.team.disbandedAt)continue;const baseline=baselines.get(candidate.teamId);if(!baseline)continue;const {p99,peerCount}=baseline,gain=Number(candidate.s);if(p99>0&&gain>p99*2)await enqueue('risk_rank',candidate.teamId,candidate.team.ownerId,{scoreDay:previous,gain,p99,peerCount,confidence:'review_required'});}
}
