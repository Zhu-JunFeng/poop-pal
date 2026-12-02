import {profileAvatar,profileComplete} from './profile';
import type {HallReadState} from './teams';
import {Prisma,User,Team,HallEvent,Record as SavedRecord} from '@prisma/client';
import {z} from 'zod';
import {Db} from './db';
import {BizError,notFound} from './errors';
import {uuid} from './validation';
import {dayKeyOf,visibleStreak,rescueAvailable} from './domain';
import {modelJson,decode} from './prisma-row';
const accountJson=modelJson('User','u'),recordJson=modelJson('Record','r'),teamJson=modelJson('Team','t');
// Each read is one SQL statement: authorization and all related data use one MVCC snapshot.
// This avoids repeated engine serialization and BEGIN/COMMIT round trips without caching private data.
export function hasBatchedRead(method:string,path:string){return method==='GET'&&['/me','/records','/records/today','/teams/mine','/hall/overview'].includes(path);}
export async function batchedRead(db:Db,path:string,q:Record<string,unknown>,user:User,now:Date,state?:{user?:User;hall?:HallReadState}){
 const authorize=(row:{account:Record<string,unknown>}|undefined)=>{
  if(!row)throw new BizError(401,2001,'登录已过期');
  const current=decode<User>('User',row.account);
  if(current.deletedAt||current.tokenVersion!==user.tokenVersion)throw new BizError(401,2001,'登录已过期');
  if(state)state.user=current;
  return current;
 };
 if(path==='/hall/overview'){
  type Rank={id:string;name:string;rank:number;points:number};
  const [row]=await db.$queryRaw<Array<{account:Record<string,unknown>;shards:string[];scope:string|null;teamId:string|null;suspect:boolean|null;snapshotAt:Date|null;updatedAt:string|null;rows:Rank[];events:Record<string,unknown>[]}>>`WITH active AS (
   SELECT t.id,t.type,t.shard_id,t.suspect,t.created_at FROM team t WHERE t.disbanded_at IS NULL AND EXISTS(SELECT 1 FROM team_member m WHERE m.team_id=t.id AND m.user_id=${user.id}::uuid AND m.left_at IS NULL)
  ),chosen AS (SELECT * FROM active ORDER BY CASE WHEN type='pal' THEN 0 ELSE 1 END,created_at,id LIMIT 1),
  snapshot AS (SELECT s.* FROM hall_snapshot s JOIN chosen c ON s.scope=c.shard_id::text),
  ranked AS (SELECT r.value,r.ordinality FROM snapshot s CROSS JOIN LATERAL jsonb_array_elements(s.payload->'rows') WITH ORDINALITY r(value,ordinality)
   WHERE EXISTS(SELECT 1 FROM team t JOIN chosen c ON t.shard_id=c.shard_id WHERE t.id=(r.value->>'id')::uuid AND t.disbanded_at IS NULL AND t.suspect=false))
  SELECT ${accountJson} AS account,
   COALESCE((SELECT jsonb_agg(shard_id ORDER BY created_at,id) FROM active WHERE shard_id IS NOT NULL),'[]'::jsonb) AS shards,
   (SELECT shard_id FROM chosen) AS scope,(SELECT id FROM chosen) AS "teamId",(SELECT suspect FROM chosen) AS suspect,
   (SELECT created_at FROM snapshot) AS "snapshotAt",(SELECT payload->>'updatedAt' FROM snapshot) AS "updatedAt",
   COALESCE((SELECT jsonb_agg(value ORDER BY ordinality) FROM ranked),'[]'::jsonb) AS rows,
   COALESCE((SELECT jsonb_agg(events.item ORDER BY events.id DESC) FROM (SELECT ${modelJson('HallEvent','e')} AS item,e.id FROM hall_event e
    WHERE e.hidden_at IS NULL AND e.created_at>=${new Date(+now-86400000)} AND e.team_id IN (SELECT (value->>'id')::uuid FROM ranked) ORDER BY e.id DESC LIMIT 20)events),'[]'::jsonb) AS events
   FROM "user" u WHERE u.id=${user.id}::uuid`;
  authorize(row);if(state?.hall)state.hall.shards=row.shards;
  if(!row.scope)return {online:{global:0,shard:0,mode:'bootstrap'},rows:[],myTeam:null,total:0,events:[],updatedAt:null};
  const mine=row.rows.find(r=>r.id===row.teamId),above=mine?row.rows.find(r=>r.rank===mine.rank-1):null;
  const absent=!row.suspect&&!mine;
  if(state?.hall)state.hall.refresh=!row.snapshotAt||absent||+now-+row.snapshotAt>=300000?{scope:row.scope,absent,cold:!row.snapshotAt}:undefined;
  const online=await db.redis.eval("return {redis.call('zcount',KEYS[1],ARGV[1],'+inf'),redis.call('zcount',KEYS[2],ARGV[1],'+inf')}",2,'online:global','online:'+row.scope,+now-300000) as number[];
  return {online:{global:Number(online[0]),shard:Number(online[1]),mode:row.rows.length<10?'bootstrap':'shard'},rows:row.rows.slice(0,10),myTeam:mine?{...mine,gapToNext:above?Math.round((above.points-mine.points)*100)/100:0}:null,total:row.rows.length,events:row.events.map(e=>decode<HallEvent>('HallEvent',e)),updatedAt:row.updatedAt||null};
 }
 if(path==='/teams/mine'){
  const [row]=await db.$queryRaw<Array<{account:Record<string,unknown>;teams:Record<string,unknown>[];expiry:Date|null}>>`SELECT ${accountJson} AS account,
   COALESCE((SELECT jsonb_agg(${teamJson} ORDER BY t.created_at,t.id) FROM team t WHERE t.disbanded_at IS NULL AND EXISTS(SELECT 1 FROM team_member m WHERE m.team_id=t.id AND m.user_id=u.id AND m.left_at IS NULL)),'[]'::jsonb) AS teams,
   (SELECT max(e.expire_at) FROM entitlement e WHERE e.user_id=u.id AND e.product_id IN ('vip_month','vip_quarter','vip_year') AND e.expire_at>${now}) AS expiry
   FROM "user" u WHERE u.id=${user.id}::uuid`;
  authorize(row);const all=row.teams.map(t=>decode<Team>('Team',t));
  return {palTeams:all.filter(t=>t.type==='pal'),membership:{active:!!row.expiry,expireAt:row.expiry,palCapacity:row.expiry?3:1},pal:all.find(t=>t.type==='pal')||null,couple:all.find(t=>t.type==='couple')||null};
 }
 const day=dayKeyOf(now);
 if(path==='/me'){
  const [row]=await db.$queryRaw<Array<{account:Record<string,unknown>;total:bigint;today:bigint;appearance:Record<string,string>;pack:boolean}>>`SELECT ${accountJson} AS account,c.total,c.today,
   COALESCE((SELECT jsonb_object_agg(e.slot,e.item_id) FROM equipment e WHERE e.owner_key=${'user:'+user.id} AND (
    (e.team_id IS NOT NULL AND EXISTS(SELECT 1 FROM team_entitlement te WHERE te.team_id=e.team_id AND te.item_id=e.item_id AND (te.expire_at IS NULL OR te.expire_at>${now}))) OR
    ((e.team_id IS NULL OR EXISTS(SELECT 1 FROM team_member tm WHERE tm.team_id=e.team_id AND tm.user_id=e.user_id AND tm.left_at IS NULL)) AND EXISTS(SELECT 1 FROM reward_grant g WHERE g.user_id=e.user_id AND g.item_id=e.item_id AND g.remaining>0 AND (g.expire_at IS NULL OR g.expire_at>${now})))
   )),'{}'::jsonb) AS appearance,
   EXISTS(SELECT 1 FROM reward_grant g WHERE g.user_id=u.id AND g.item_id='sticker-party-pack' AND g.remaining>0 AND (g.expire_at IS NULL OR g.expire_at>${now})) AS pack
   FROM "user" u CROSS JOIN LATERAL(SELECT count(*) AS total,count(*) FILTER(WHERE day_key=${day}) AS today FROM record WHERE user_id=u.id)c WHERE u.id=${user.id}::uuid`;
  const u=authorize(row);if(row.pack)row.appearance.pack='sticker-party-pack';
  return {appearance:row.appearance,user:{id:u.id,profileComplete:profileComplete(u),avatar:profileAvatar(u.settings),nickname:u.nickname,inviteCode:u.inviteCode,personaCode:u.personaCode,birthday:u.birthday},settings:u.settings,power:u.power,streak:visibleStreak(u,now),maxStreak:u.maxStreak,total:Number(row.total),todayCount:Number(row.today),canRescue:rescueAvailable(u,now)};
 }
 const limit=z.coerce.number().int().min(1).max(50).parse(q.limit||20),cursor=q.cursor?uuid.parse(q.cursor):undefined,today=path.endsWith('today');
 const selected=q.date?z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const d=new Date(value+'T00:00:00+08:00');return Number.isFinite(+d)&&new Date(+d+8*3600000).toISOString().slice(0,10)===value;},'日期无效').parse(q.date):undefined;
 const start=selected?new Date(selected+'T00:00:00+08:00'):undefined;
 const filter=Prisma.sql`r.user_id=u.id ${start?Prisma.sql`AND r.ts>=${start} AND r.ts<${new Date(+start+86400000)}`:today?Prisma.sql`AND r.day_key=${day}`:Prisma.empty}`;
 const [row]=await db.$queryRaw<Array<{account:Record<string,unknown>;items:Record<string,unknown>[];total:bigint;counted:bigint;backfill:bigint;owned:boolean}>>(Prisma.sql`SELECT ${accountJson} AS account,c.total,c.counted,c.backfill,
  ${cursor?Prisma.sql`EXISTS(SELECT 1 FROM record anchor WHERE anchor.id=${cursor}::uuid AND anchor.user_id=u.id)`:Prisma.sql`true`} AS owned,
  COALESCE((SELECT jsonb_agg(items.item ORDER BY items.ts DESC,items.id DESC) FROM (
   SELECT ${recordJson} AS item,r.ts,r.id FROM record r WHERE ${filter}
   ${cursor?Prisma.sql`AND (r.ts,r.id)<=(SELECT anchor.ts,anchor.id FROM record anchor WHERE anchor.id=${cursor}::uuid)`:Prisma.empty}
   ORDER BY r.ts DESC,r.id DESC LIMIT ${limit+1} OFFSET ${cursor?1:0})items),'[]'::jsonb) AS items
  FROM "user" u CROSS JOIN LATERAL(SELECT count(*) AS total,count(*) FILTER(WHERE r.counted=true) AS counted,count(*) FILTER(WHERE r.is_backfill=true) AS backfill FROM record r WHERE ${filter})c WHERE u.id=${user.id}::uuid`);
 authorize(row);if(!row.owned)throw notFound();
 const all=row.items.map(r=>decode<SavedRecord>('Record',r)),items=all.slice(0,limit);
 return {items,nextCursor:all.length>limit?items[items.length-1].id:null,count:Number(row.total),counted:Number(row.counted),backfill:Number(row.backfill)};
}
