import {Injectable} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {Teams} from './teams';
import {BizError,ensure,notFound} from './errors';
type Tx=Prisma.TransactionClient;
type Row={id:string;name:string;crestSeed:number;points:number;rank:number;tier:string};
@Injectable()
export class Hall {
 constructor(private teams:Teams){}
 async context(tx:Tx,userId:string,now:Date){
  await this.teams.snapshot(tx,now);const mine=await this.teams.active(tx,userId);const team=mine.find(t=>t.type==='pal')||mine[0];
  let snapshot=team?.shardId?await tx.hallSnapshot.findUnique({where:{scope:team.shardId}}):null;
  if(team?.shardId&&!team.suspect&&!(snapshot?.payload as {rows:Row[]}|undefined)?.rows.some(r=>r.id===team.id)){await this.teams.snapshot(tx,now,true);snapshot=await tx.hallSnapshot.findUnique({where:{scope:team.shardId}});}
  const rows=snapshot?(snapshot.payload as {rows:Row[]}).rows:[];
  const stamp=snapshot?`${snapshot.createdAt.toISOString()}:${createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0,16)}`:'';
  return {team,rows,stamp,updatedAt:snapshot?.createdAt||null};
 }
 async leaderboard(tx:Tx,userId:string,query:Record<string,unknown>,now:Date){
  const data=z.object({cursor:z.string().max(500).optional(),limit:z.coerce.number().int().min(1).max(50).default(10)}).strict().parse(query);
  const context=await this.context(tx,userId,now);let offset=0;
  if(data.cursor){let decoded:unknown;try{decoded=JSON.parse(Buffer.from(data.cursor,'base64url').toString('utf8'));}catch{throw new BizError(400,1001,'分页标识无效');}
   const cursor=z.object({scope:z.string(),stamp:z.string(),offset:z.number().int().min(0)}).strict().parse(decoded);
   ensure(cursor.scope===context.team?.shardId&&cursor.stamp===context.stamp,'榜单已更新，请刷新后继续');offset=cursor.offset;
  }
  const rows=context.rows.slice(offset,offset+data.limit),end=offset+rows.length;
  return {rows,total:context.rows.length,myRank:context.rows.find(r=>r.id===context.team?.id)?.rank||null,updatedAt:context.updatedAt,nextCursor:end<context.rows.length?Buffer.from(JSON.stringify({scope:context.team!.shardId,stamp:context.stamp,offset:end})).toString('base64url'):null};
 }
 async neighbors(tx:Tx,userId:string,now:Date){const c=await this.context(tx,userId,now);const at=c.rows.findIndex(r=>r.id===c.team?.id);return {items:at<0?[]:c.rows.slice(Math.max(0,at-2),at+3).filter(r=>r.id!==c.team!.id),updatedAt:c.updatedAt};}
 async publicTeam(tx:Tx,userId:string,id:string,now:Date){const c=await this.context(tx,userId,now);if(!c.team?.shardId)throw notFound();
  const team=await tx.team.findFirst({where:{id,shardId:c.team.shardId,disbandedAt:null,suspect:false},select:{id:true,name:true,type:true,crestSeed:true}});if(!team)throw notFound();
  const ranking=c.rows.find(r=>r.id===id);if(!ranking)throw notFound();
  const history=await tx.teamWeekly.findMany({where:{teamId:id,settled:true},orderBy:{weekKey:'desc'},take:8,select:{weekKey:true,points:true,rank:true}});
  return {team,rank:ranking.rank,points:ranking.points,updatedAt:c.updatedAt,memberCount:await tx.teamMember.count({where:{teamId:id,leftAt:null}}),history:history.map(r=>({...r,points:Number(r.points)}))};
 }
}
