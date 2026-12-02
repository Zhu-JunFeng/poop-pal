import {Prisma,User,Team} from '@prisma/client';
import {modelJson,decode} from './prisma-row';
const userRow=modelJson('User','u'),teamRow=modelJson('Team','t');
// The shared barrier excludes membership/deletion/settlement transitions.
// Lock every affected user in UUID order before teams, including overlapping memberships.
export async function lockRecord(tx:Prisma.TransactionClient,userId:string,state?:{teams?:Team[]}){
 await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;
 const [locked]=await tx.$queryRaw<Array<{account:Record<string,unknown>|null;teams:Record<string,unknown>[]}>>`
  WITH locked_users AS MATERIALIZED (
   SELECT u.* FROM "user" u WHERE u.id IN (SELECT ${userId}::uuid UNION SELECT member.user_id FROM team_member member JOIN team_member mine ON mine.team_id=member.team_id
    WHERE mine.user_id=${userId}::uuid AND mine.left_at IS NULL AND member.left_at IS NULL)
   ORDER BY u.id FOR UPDATE OF u
  ), locked_teams AS MATERIALIZED (
   SELECT t.* FROM team t WHERE EXISTS(SELECT 1 FROM team_member m WHERE m.team_id=t.id AND m.user_id=${userId}::uuid AND m.left_at IS NULL)
    AND (SELECT count(*) FROM locked_users)>=0
   ORDER BY t.id FOR UPDATE OF t
  )
  SELECT (SELECT ${userRow} FROM locked_users u WHERE u.id=${userId}::uuid) AS account,
   COALESCE((SELECT jsonb_agg(${teamRow} ORDER BY t.created_at,t.id) FROM locked_teams t WHERE t.disbanded_at IS NULL),'[]'::jsonb) AS teams`;
 // The team CTE depends on materialized user locks, preserving user -> team order.
 if(state)state.teams=locked.teams.map(t=>decode<Team>('Team',t));
 return locked.account?decode<User>('User',locked.account):undefined;
}
