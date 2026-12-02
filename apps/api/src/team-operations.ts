import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { Teams } from './teams';
import { ensure } from './errors';
import { dayKeyOf } from './domain';
@Injectable()
export class TeamOperations {
    constructor(private teams: Teams) {}
    names() {
        const prefixes=['轻轻松松','今天也顺','慢慢来','好运常在','快乐开场','日常发光'];
        const suffixes=['小分队','搭子团','俱乐部','集合啦','观察组','行动队'];
        const names=new Set<string>();
        while(names.size<3) names.add(prefixes[randomInt(prefixes.length)]+suffixes[randomInt(suffixes.length)]);
        return {version:'team-names-v1',items:[...names]};
    }
    async leadership(tx:Prisma.TransactionClient, teamId:string, userId:string, now:Date) {
        const team=await this.teams.access(tx,teamId,userId);
        const owner=await tx.user.findUniqueOrThrow({where:{id:team.ownerId}});
        if(!owner.lastActiveAt) return {canClaim:false,reason:'缺少队长历史活跃证据'};
        if(+now-+owner.lastActiveAt<30*86400000) return {canClaim:false,reason:'队长近期仍有活跃'};
        const candidate=await tx.teamMember.findFirst({where:{teamId,leftAt:null,userId:{not:team.ownerId},joinedAt:{lte:new Date(+now-7*86400000)},user:{deletedAt:null,lastActiveAt:{gte:new Date(+now-7*86400000)}}},orderBy:[{joinedAt:'asc'},{id:'asc'}]});
        return {canClaim:candidate?.userId===userId,reason:candidate?(candidate.userId===userId?'队长已满30天未活跃，可确认接任':'由入队最早的符合条件成员接任'):'暂时没有符合条件的接任成员'};
    }
    async claim(tx:Prisma.TransactionClient, teamId:string, user:User, body:unknown, now:Date) {
        z.object({confirm:z.literal(true)}).strict().parse(body);
        const status=await this.leadership(tx,teamId,user.id,now);ensure(status.canClaim,status.reason);
        const team=await tx.team.findUniqueOrThrow({where:{id:teamId}});
        await tx.teamMember.updateMany({where:{teamId,leftAt:null,userId:team.ownerId},data:{role:'member'}});
        await tx.teamMember.updateMany({where:{teamId,leftAt:null,userId:user.id},data:{role:'owner'}});
        await tx.team.update({where:{id:teamId},data:{ownerId:user.id}});
        await tx.auditLog.create({data:{actor:user.id,action:'team.inactive_handover',targetId:teamId,detail:{previousOwner:team.ownerId,ruleVersion:'handover-v1'},createdAt:now}});
        return {ok:true};
    }
    async disband(tx:Prisma.TransactionClient, teamId:string, user:User, body:unknown, now:Date) {
        z.object({confirm:z.literal(true)}).strict().parse(body);
        const team=await this.teams.access(tx,teamId,user.id,true);
        const changed=await tx.teamMember.updateMany({where:{teamId,leftAt:null},data:{leftAt:now}});
        await tx.competitionEnrollment.updateMany({where:{teamId,competition:{startsAt:{gt:now}}},data:{status:'cancelled'}});
        await tx.teamApplication.updateMany({where:{teamId,status:'pending'},data:{status:'rejected'}});
        await tx.team.update({where:{id:teamId},data:{disbandedAt:now,codeExpireAt:now,shardId:null}});
        await this.teams.score(tx,teamId,dayKeyOf(now));
        await tx.auditLog.create({data:{actor:user.id,action:'team.disband',targetId:teamId,detail:{members:changed.count},createdAt:now}});
        if(team.shardId)await this.teams.snapshotShard(tx,team.shardId,now,true);
        return {ok:true};
    }
}
