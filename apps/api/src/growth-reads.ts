import {Prisma,UserAchievement,Buddy} from '@prisma/client';
import {decode,modelJson} from './prisma-row';
const achievementJson=modelJson('UserAchievement','a'),buddyJson=modelJson('Buddy','b');
type Recent={id:string;ts:Date;dayKey:string;shape:number;placeTag:string|null;durationS:number|null;counted:boolean};
type Summary={total:number;today:number;shapes:number;mondays:string[]|null};
// A single statement reads the condition inputs after the record insert. It is
// transaction-local and never reused after a write or across users.
export async function growthReads(tx:Prisma.TransactionClient,userId:string,day:string){
 const [data]=await tx.$queryRaw<Array<{
  recent:Record<string,unknown>[];summary:Summary;prior:Record<string,unknown>[];
  buddies:Record<string,unknown>[];reactions:{sent:number;received:number};
 }>>`SELECT
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'ts',r.ts,'dayKey',r.day_key,'shape',r.shape,'placeTag',r.place_tag,'durationS',r.duration_s,'counted',r.counted) ORDER BY r.ts DESC)
   FROM (SELECT id,ts,day_key,shape,place_tag,duration_s,counted FROM record WHERE user_id=${userId}::uuid ORDER BY ts DESC LIMIT 3) r),'[]'::jsonb) AS recent,
  (SELECT jsonb_build_object('total',count(*),'today',count(*) FILTER(WHERE day_key=${day}),'shapes',count(DISTINCT shape),
   'mondays',array_agg(DISTINCT day_key) FILTER(WHERE counted=true AND extract(isodow FROM ts AT TIME ZONE 'Asia/Shanghai')=1 AND extract(hour FROM ts AT TIME ZONE 'Asia/Shanghai')<8)) FROM record WHERE user_id=${userId}::uuid) AS summary,
  COALESCE((SELECT jsonb_agg(${achievementJson}) FROM user_achievement a WHERE a.user_id=${userId}::uuid),'[]'::jsonb) AS prior,
  COALESCE((SELECT jsonb_agg(${buddyJson}) FROM buddy b WHERE b.status='active' AND (b.a_user=${userId}::uuid OR b.b_user=${userId}::uuid)),'[]'::jsonb) AS buddies,
  (SELECT jsonb_build_object('sent',count(DISTINCT (record_id,from_user)) FILTER(WHERE from_user=${userId}::uuid),'received',count(DISTINCT (record_id,from_user)) FILTER(WHERE to_user=${userId}::uuid)) FROM reaction WHERE from_user=${userId}::uuid OR to_user=${userId}::uuid) AS reactions`;
 return {rows:data.recent.map(r=>decode<Recent>('Record',r)),summary:data.summary,
  prior:new Map(data.prior.map(a=>{const value=decode<UserAchievement>('UserAchievement',a);return [value.code,value];})),
  buddies:data.buddies.map(b=>decode<Buddy>('Buddy',b)),reactionCounts:data.reactions};
}
