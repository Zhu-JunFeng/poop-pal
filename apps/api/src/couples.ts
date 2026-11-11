import {Injectable} from '@nestjs/common';import {Prisma,User} from '@prisma/client';import {z} from 'zod';
import {Teams} from './teams';import {Records} from './records';import {ensure} from './errors';import {dayKeyOf,dayStart} from './domain';
type Tx=Prisma.TransactionClient;
const validDate=(value:string)=>{const d=new Date(value+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;};
@Injectable()
export class Couples {
 constructor(private teams:Teams,private records:Records){}
 async anniversary(tx:Tx,teamId:string,user:User,body:unknown,now:Date){
  const {date}=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(validDate).nullable()}).strict().parse(body);
  const team=await this.teams.access(tx,teamId,user.id,true);ensure(team.type==='couple','仅情侣队可设置纪念日');ensure(date===null||date<=dayKeyOf(now),'请选择已经发生的日期');
  await tx.team.update({where:{id:teamId},data:{anniversary:date?new Date(date+'T00:00:00Z'):null}});
  await tx.auditLog.create({data:{actor:user.id,action:'couple.anniversary',targetId:teamId,detail:{changed:true},createdAt:now}});return {ok:true};
 }
 async album(tx:Tx,teamId:string,user:User,query:Record<string,unknown>,now:Date){
  const {month}=z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).default(dayKeyOf(now).slice(0,7))}).strict().parse(query);
  ensure(month<=dayKeyOf(now).slice(0,7),'请选择当前或过去的月份');const team=await this.teams.access(tx,teamId,user.id);ensure(team.type==='couple','仅情侣队可查看双人纪念册');
  const anniversary=team.anniversary?.toISOString().slice(0,10)||null;
  const members=await tx.teamMember.findMany({where:{teamId,leftAt:null},orderBy:[{joinedAt:'asc'},{id:'asc'}]});
  const base={month,anniversary,isOwner:team.ownerId===user.id,togetherDays:anniversary?Math.floor((Date.parse(dayKeyOf(now))-Date.parse(anniversary))/86400000)+1:null};
  if(members.length!==2)return {...base,available:false,reason:'等两个人都到齐，再留下共同记忆',syncCount:null,days:[]};
  for(const member of members)if(!await this.records.canView(tx,user.id,member.userId)||!await this.records.canView(tx,members.find(m=>m.userId!==member.userId)!.userId,member.userId))return {...base,available:false,reason:'尊重彼此的可见范围，暂不展示双人统计',syncCount:null,days:[]};
  const start=dayStart(month+'-01');const nextMonth=new Date(month+'-01T00:00:00Z');nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);const end=dayStart(nextMonth.toISOString().slice(0,10));
  const earliest=new Date(Math.max(+start,...members.map(m=>+m.joinedAt)));
  const rows=await tx.record.findMany({where:{userId:{in:members.map(m=>m.userId)},counted:true,isBackfill:false,ts:{gte:earliest,lt:end,lte:now}},orderBy:[{ts:'asc'},{id:'asc'}]});
  const days:Array<{day:string;synced:boolean;entries:Array<{mine:boolean;time:string;shape:number;feeling:number|null}>}>=[];
  for(const day of [...new Set(rows.map(r=>r.dayKey))].sort().reverse()){
   const first=members.map(m=>rows.find(r=>r.userId===m.userId&&r.dayKey===day)).filter((r):r is NonNullable<typeof r>=>!!r);
   days.push({day,synced:first.length===2&&Math.abs(+first[0].ts-+first[1].ts)<=20*60000,entries:first.map(r=>({mine:r.userId===user.id,time:r.ts.toISOString(),shape:r.shape,feeling:r.feeling}))});
  }
  return {...base,available:true,reason:null,syncCount:days.filter(d=>d.synced).length,days};
 }
}
