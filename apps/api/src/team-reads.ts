import {Prisma,TeamMember,Record as DbRecord,User,Reaction,TeamDaily,Boss} from '@prisma/client';
import {modelJson,decode} from './prisma-row';
import {dayStart,addDays,weekKeyOf} from './domain';
const memberJson=modelJson('TeamMember','m'),recordJson=modelJson('Record','r'),userJson=modelJson('User','u'),reactionJson=modelJson('Reaction','x'),dailyJson=modelJson('TeamDaily','d'),bossJson=modelJson('Boss','b');
// One instance per record operation, after insertion. Never reuse after a record/member change or across transactions.
export class TeamReads {
 private bosses=new Map<string,{boss:Boss|null;effective:unknown}>();
 private relays=new Map<string,boolean>();
 takeBoss(teamId:string,week:string){const key=teamId+':'+week,value=this.bosses.get(key);this.bosses.delete(key);return value;}
 takeRelay(teamId:string,day:string){const key=teamId+':'+day,value=this.relays.get(key);this.relays.delete(key);return value;}
 private members=new Map<string,Promise<TeamMember[]>>();
 activeMembers(tx:Prisma.TransactionClient,teamId:string){
  let value=this.members.get(teamId);
  if(!value){value=tx.teamMember.findMany({where:{teamId,leftAt:null}});this.members.set(teamId,value);}
  return value;
 }
 async scoreInputs(tx:Prisma.TransactionClient,teamId:string,day:string){
  const end=dayStart(addDays(day,1));
  const [data]=await tx.$queryRaw<Array<{existing:Record<string,unknown>|null;boss:Record<string,unknown>|null;effective:unknown;relayDone:boolean;members:Record<string,unknown>[];active:Record<string,unknown>[];records:Record<string,unknown>[];history:Record<string,unknown>[];users:Record<string,unknown>[];reactions:Record<string,unknown>[]}>>`
   WITH daily AS MATERIALIZED (SELECT * FROM team_daily WHERE team_id=${teamId}::uuid AND day_key=${day}),
   memberships AS MATERIALIZED (SELECT * FROM team_member WHERE team_id=${teamId}::uuid AND (left_at IS NULL OR (joined_at<${end} AND left_at>=${end})) AND NOT EXISTS(SELECT 1 FROM daily WHERE settled=true)),
   scoring AS MATERIALIZED (SELECT * FROM memberships WHERE joined_at<${end} AND (left_at IS NULL OR left_at>=${end})),
   history AS MATERIALIZED (SELECT r.* FROM record r WHERE r.user_id IN(SELECT user_id FROM memberships) AND r.counted=true AND r.day_key<=${day})
   SELECT
    (SELECT ${dailyJson} FROM daily d) AS existing,
    (SELECT ${bossJson} FROM boss b WHERE b.team_id=${teamId}::uuid AND b.week_key=${weekKeyOf(day)}) AS boss,
    (SELECT value FROM config WHERE key='bossV2EffectiveWeek') AS effective,
    EXISTS(SELECT 1 FROM job_run WHERE key=${'relay:'+teamId+':'+day}) AS "relayDone",
    COALESCE((SELECT jsonb_agg(${memberJson}) FROM scoring m),'[]'::jsonb) AS members,
    COALESCE((SELECT jsonb_agg(${memberJson}) FROM memberships m WHERE m.left_at IS NULL),'[]'::jsonb) AS active,
    COALESCE((SELECT jsonb_agg(${recordJson} ORDER BY r.ts,r.id) FROM history r WHERE r.day_key=${day} AND r.user_id IN(SELECT user_id FROM scoring)),'[]'::jsonb) AS records,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',r.user_id,'dayKey',r.day_key,'ts',r.ts,'shape',r.shape) ORDER BY r.ts) FROM history r),'[]'::jsonb) AS history,
    COALESCE((SELECT jsonb_agg(${userJson}) FROM "user" u WHERE u.id IN(SELECT user_id FROM scoring)),'[]'::jsonb) AS users,
    COALESCE((SELECT jsonb_agg(${reactionJson} ORDER BY x.created_at) FROM reaction x WHERE NOT EXISTS (SELECT 1 FROM reaction prior WHERE prior.record_id=x.record_id AND prior.from_user=x.from_user AND (prior.created_at,prior.id)<(x.created_at,x.id)) AND x.created_at>=${dayStart(weekKeyOf(day))} AND x.created_at<${end} AND x.from_user IN(SELECT user_id FROM scoring) AND x.to_user IN(SELECT user_id FROM scoring)),'[]'::jsonb) AS reactions`;
  const members=data.members.map(m=>decode<TeamMember>('TeamMember',m)),active=data.active.map(m=>decode<TeamMember>('TeamMember',m));
  const history=data.history.map(r=>decode<{userId:string;dayKey:string;ts:Date;shape:number}>('Record',r));
  const existing=data.existing?decode<TeamDaily>('TeamDaily',data.existing):null;
  if(!existing?.settled){
  this.bosses.set(teamId+':'+weekKeyOf(day),{boss:data.boss?decode<Boss>('Boss',data.boss):null,effective:data.effective});
  this.relays.set(teamId+':'+day,data.relayDone);
  this.members.set(teamId,Promise.resolve(active));
  for(const group of [members,active]){
   const ids=[...new Set(group.map(m=>m.userId))].sort();
   this.values.set(ids.join(',')+':'+day,Promise.resolve(history.filter(r=>ids.includes(r.userId))));
  }
  }
  return {existing,members,records:data.records.map(r=>decode<DbRecord>('Record',r)),history:history.filter(r=>members.some(m=>m.userId===r.userId)),users:data.users.map(u=>decode<User>('User',u)),reactions:data.reactions.map(r=>decode<Reaction>('Reaction',r))};
 }
 private values=new Map<string,Promise<Array<{userId:string;dayKey:string;ts:Date;shape:number}>>>();
 history(tx:Prisma.TransactionClient,ids:string[],day:string){
  const key=[...ids].sort().join(',')+':'+day;
  let value=this.values.get(key);
  if(!value){value=tx.record.findMany({where:{userId:{in:ids},counted:true,dayKey:{lte:day}},select:{userId:true,dayKey:true,ts:true,shape:true},orderBy:{ts:'asc'}});this.values.set(key,value);}
  return value;
 }
}
