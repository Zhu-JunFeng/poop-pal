import {Prisma,Team,TeamMember,Record as SavedRecord,TeamDaily,WeeklyReport} from '@prisma/client';
import {modelJson,decode} from './prisma-row';
import {dayKeyOf} from './domain';
const teamJson=modelJson('Team','t'),memberJson=modelJson('TeamMember','m'),recordJson=modelJson('Record','r'),dailyJson=modelJson('TeamDaily','d'),reportJson=modelJson('WeeklyReport','w');
// One statement gives every report input the same MVCC snapshot. Callers keep
// the membership/deletion barrier until the resulting immutable report is saved.
export async function reportReads(tx:Prisma.TransactionClient,teamId:string,window:{key:string;start:Date;end:Date}){
 const [data]=await tx.$queryRaw<Array<{existing:Record<string,unknown>|null;team:Record<string,unknown>|null;members:Record<string,unknown>[];records:Record<string,unknown>[];users:Array<{id:string;nickname:string}>;daily:Record<string,unknown>[];rivals:string[]}>>`
  WITH prior AS MATERIALIZED (SELECT * FROM weekly_report WHERE team_id=${teamId}::uuid AND week_key=${window.key}),
  target AS MATERIALIZED (SELECT * FROM team WHERE id=${teamId}::uuid AND NOT EXISTS(SELECT 1 FROM prior)),
  memberships AS MATERIALIZED (SELECT * FROM team_member WHERE team_id=${teamId}::uuid AND EXISTS(SELECT 1 FROM target WHERE created_at<${window.end}) AND joined_at<${window.end} AND (left_at IS NULL OR left_at>=${window.start}))
  SELECT (SELECT ${reportJson} FROM prior w) AS existing,
   (SELECT ${teamJson} FROM target t) AS team,
   COALESCE((SELECT jsonb_agg(${memberJson}) FROM memberships m),'[]'::jsonb) AS members,
   COALESCE((SELECT jsonb_agg(${recordJson}) FROM record r WHERE r.user_id IN(SELECT user_id FROM memberships) AND r.ts>=${window.start} AND r.ts<${window.end} AND r.counted=true),'[]'::jsonb) AS records,
   COALESCE((SELECT jsonb_agg(jsonb_build_object('id',u.id,'nickname',u.nickname)) FROM "user" u WHERE u.id IN(SELECT user_id FROM memberships)),'[]'::jsonb) AS users,
   COALESCE((SELECT jsonb_agg(${dailyJson}) FROM team_daily d WHERE EXISTS(SELECT 1 FROM target WHERE created_at<${window.end}) AND d.team_id=${teamId}::uuid AND d.day_key>=${dayKeyOf(window.start)} AND d.day_key<=${dayKeyOf(new Date(+window.end-1))}),'[]'::jsonb) AS daily,
   COALESCE((SELECT jsonb_agg(t.id ORDER BY t.season_points DESC,t.id) FROM team t WHERE EXISTS(SELECT 1 FROM target) AND t.shard_id IS NOT DISTINCT FROM (SELECT shard_id FROM target) AND t.disbanded_at IS NULL AND t.suspect=false),'[]'::jsonb) AS rivals`;
 return {existing:data.existing?decode<WeeklyReport>('WeeklyReport',data.existing):null,team:data.team?decode<Team>('Team',data.team):null,
  memberships:data.members.map(m=>decode<TeamMember>('TeamMember',m)),all:data.records.map(r=>decode<SavedRecord>('Record',r)),users:data.users,
  daily:data.daily.map(d=>decode<TeamDaily>('TeamDaily',d)),rivals:data.rivals};
}
