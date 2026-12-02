import {memberRecordSummaries} from './member-record-summary';
import {profileAvatar} from './profile';
import {isDeepStrictEqual} from 'node:util';
import { membership } from './membership';
import {TeamReads} from './team-reads';
import { reward, appearance, dailyPrizes, seasonPrizes } from './rewards';
import { Injectable } from '@nestjs/common';
import { Prisma, Team } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { Notify } from './notify';
import { Db } from './db';
import { Growth } from './growth';
import { ensure, notFound, BizError } from './errors';
import { addDays, dayKeyOf, dayStart, weekKeyOf, teamIndex, factors, streakAt, seasonKey, RARITY, crest, tierOf } from './domain';
type Tx = Prisma.TransactionClient;
// Request-local hints only; permissions and visible teams are still read in the transaction.
export type HallReadState = { shards?:string[]; refresh?:{scope:string;absent:boolean;cold:boolean} };
@Injectable()
export class Teams {
    private refreshes=new Map<string,Promise<void>>();
    constructor(private db: Db, private growth: Growth, private notify: Notify) { }
    async access(tx: Tx, id: string, userId: string, owner = false) { const t = await tx.team.findFirst({ where: { id, disbandedAt: null } }); if (!t || !await tx.teamMember.findFirst({ where: { teamId: id, userId, leftAt: null } }))
        throw notFound(); if (owner && t.ownerId !== userId)
        throw new BizError(403, 3002, '只有队长可以操作'); return t; }
    async active(tx: Tx, userId: string) { return tx.team.findMany({ where: { memberships:{some:{userId,leftAt:null}}, disbandedAt: null },orderBy:[{createdAt:'asc'},{id:'asc'}] }); }
    async capacity(tx:Tx,userId:string,type:string,now:Date){
        await tx.$queryRaw`SELECT id FROM "user" WHERE id=${userId}::uuid FOR UPDATE`;
        const user=await tx.user.findUnique({where:{id:userId}});ensure(user&&!user.deletedAt,'账号不可用');
        const count=await tx.teamMember.count({where:{userId,type,leftAt:null}}),limit=type==='couple'?1:(await membership(tx,userId,now)).palCapacity;
        ensure(count<limit,'已达到当前权益的队伍数量；已有队伍会保留','TEAM_TYPE_CONFLICT');return {count,limit};
    }
    async add(tx: Tx, teamId: string, userId: string, now: Date) { const t = await tx.team.findUniqueOrThrow({ where: { id: teamId } }); await this.capacity(tx,userId,t.type,now); ensure(!await tx.teamMember.findFirst({where:{teamId,userId,leftAt:null}}),'已经在队伍中'); const count = await tx.teamMember.count({ where: { teamId, leftAt: null } }); ensure(count < (t.type === 'couple' ? 2 : 8), '队伍已满', 'TEAM_FULL'); await tx.teamMember.create({ data: { teamId, userId, type: t.type, joinedAt: now } }); await this.assign(tx, teamId, now); for (const mem of await tx.teamMember.findMany({ where: { teamId, leftAt: null } }))
        await this.growth.unlock(tx, mem.userId, 'G01', now); return t; }
    async assign(tx: Tx, teamId: string, now: Date) {
        const n = await tx.teamMember.count({ where: { teamId, leftAt: null } });
        if (n < 2) {
            await tx.team.update({ where: { id: teamId }, data: { shardId: null } });
            return;
        }
        const pool = n <= 3 ? 1 : n <= 5 ? 2 : 3;
        const anchor = await tx.config.findUniqueOrThrow({ where: { key: 'seasonAnchor' } });
        const sk = seasonKey(dayKeyOf(now), String(anchor.value));
        const t = await tx.team.findUniqueOrThrow({ where: { id: teamId } });
        if (t.shardId) {
            const old = await tx.leagueShard.findUnique({ where: { id: t.shardId } });
            if (old?.pool === pool && old.seasonKey === sk)
                return;
        }
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'shard-assign:'+pool+':'+sk},0))`;
        let selected = '';
        for (const shard of await tx.leagueShard.findMany({ where: { pool, seasonKey: sk }, orderBy: { createdAt: 'asc' } })) {
            if (await tx.team.count({ where: { shardId: shard.id, disbandedAt: null } }) < 50) {
                selected = shard.id;
                break;
            }
        }
        if (!selected)
            selected = (await tx.leagueShard.create({ data: { pool, seasonKey: sk } })).id;
        await tx.team.update({ where: { id: teamId }, data: { shardId: selected } });
    }
    async score(tx: Tx, teamId: string, day: string,reads=new TeamReads()) {
        const {existing,members,records,history,users,reactions}=await reads.scoreInputs(tx,teamId,day);
        if (existing?.settled)
            return { ...existing, s: Number(existing.s), k: Number(existing.k) };
        const start = dayStart(day);
        const eligible = records.filter((r, i, a) => a.findIndex(x => x.userId === r.userId) === i && members.some(m => m.userId === r.userId && r.ts >= m.joinedAt));
        const scores = [];
        for (const r of eligible) {
            const streakRows=history.filter(h=>h.userId===r.userId);
            const hist = streakRows.filter(h=>h.dayKey>=addDays(day,-7)&&h.dayKey<day);
            const first = hist.filter((h, i, a) => a.findIndex(x => x.dayKey === h.dayKey) === i);
            const u = users.find(u=>u.id===r.userId)!;
            const streak = day === u.lastRecordDay ? u.streak : streakAt(streakRows.map(x => x.dayKey), day);
            const rx = reactions.filter(x=>x.fromUser===r.userId||x.toUser===r.userId);
            const weekCounts = new Map<string, number>(), dayCounts = new Map<string, number>();
            let received = 0, sent = 0;
            for (const x of rx) {
                const pair = [x.fromUser, x.toUser].sort().join(':');
                const wc = (weekCounts.get(pair) || 0) + 1;
                weekCounts.set(pair, wc);
                if (x.createdAt < start)
                    continue;
                const dc = (dayCounts.get(pair) || 0) + 1;
                dayCounts.set(pair, dc);
                if (wc > 20 || dc > 2)
                    continue;
                if (x.toUser === r.userId)
                    received++;
                if (x.fromUser === r.userId)
                    sent++;
            }
            scores.push({ userId: r.userId, streak, ...factors(r, first, streak, received, sent) });
        }
        const denominator = members.filter(m => m.joinedAt < start);
        const full = denominator.length > 0 && denominator.every(m => eligible.some(r => r.userId === m.userId));
        const result = teamIndex(scores, full);
        if(!existing||Number(existing.s)!==result.s||Number(existing.k)!==result.k||existing.fullAttendance!==result.fullAttendance||!isDeepStrictEqual(existing.memberScores,result.memberScores))await tx.teamDaily.upsert({ where: { teamId_dayKey: { teamId, dayKey: day } }, create: { teamId, dayKey: day, ...result, memberScores: result.memberScores as unknown as Prisma.InputJsonValue }, update: { ...result, memberScores: result.memberScores as unknown as Prisma.InputJsonValue } });
        return result;
    }
    async closeBosses(tx:Tx,now:Date){
        const start=await tx.config.findUnique({where:{key:'bossSettlementStart'}});if(!start)return;
        const first=weekKeyOf(dayKeyOf(new Date(String(start.value)))),current=weekKeyOf(dayKeyOf(now));
        for(const b of await tx.boss.findMany({where:{weekKey:{gte:first,lt:current},settledAt:null}})){
            const outcome=Number(b.damage)>=Number(b.hp)?'defeated':'escaped';
            const done=await tx.boss.updateMany({where:{teamId:b.teamId,weekKey:b.weekKey,settledAt:null},data:{settledAt:dayStart(addDays(b.weekKey,7)),outcome}});
            if(done.count)await tx.hallEvent.create({data:{teamId:b.teamId,kind:'boss_result',text:outcome==='defeated'?'小队拿下了本周小怪兽，记得收下纪念。':'差点就赢了，下周继续按自己的节奏来。',createdAt:now}});
        }
    }
    async boss(tx: Tx, teamId: string, now: Date,reads=new TeamReads()) {
        const wk = weekKeyOf(dayKeyOf(now));
        const ms = await reads.activeMembers(tx,teamId);
        const cached=reads.takeBoss(teamId,wk);
        let boss = cached?cached.boss:await tx.boss.findUnique({ where: { teamId_weekKey: { teamId, weekKey: wk } } });
        if(boss&&(boss.claimed||boss.settledAt))return {...boss,hp:Number(boss.hp),damage:Number(boss.damage),killed:Number(boss.damage)>=Number(boss.hp)};
        const histories=await reads.history(tx,ms.map(m=>m.userId),dayKeyOf(now));
        const rs = histories.filter(r=>r.dayKey>=wk);
        const keys = new Set<string>();
        let damage = 0;
        for (const r of rs) {
            if (!ms.some(m => m.userId === r.userId && r.ts >= m.joinedAt))
                continue;
            const key = r.userId + r.dayKey;
            if (keys.has(key))
                continue;
            keys.add(key);
            const days = histories.filter(h=>h.userId===r.userId&&h.dayKey<=r.dayKey);
            damage += 1 + (RARITY[r.shape - 1] >= .9 ? .5 : 0) + (streakAt(days.map(x => x.dayKey), r.dayKey) >= 7 ? .3 : 0);
        }
        if(!boss){
            const effective=cached?cached.effective:(await tx.config.findUnique({where:{key:'bossV2EffectiveWeek'}}))?.value;
            const v2=effective!==null&&effective!==undefined&&wk>=String(effective);
            boss=await tx.boss.create({data:{teamId,weekKey:wk,hp:v2?7*ms.length:60+10*ms.length,ruleVersion:v2?'boss-v2':'boss-v1',damage}});
        }
        else if(Number(boss.damage)!==Math.round(damage*100)/100)boss = await tx.boss.update({ where: { teamId_weekKey: { teamId, weekKey: wk } }, data: { damage } });
        return { ...boss, hp: Number(boss.hp), damage: Number(boss.damage), killed: Number(boss.damage) >= Number(boss.hp) };
    }
    async relay(tx: Tx, teamId: string, now: Date,reads=new TeamReads(),knownTeam?:Team) { const ms = await reads.activeMembers(tx,teamId); const rs = (await reads.history(tx,ms.map(m=>m.userId),dayKeyOf(now))).filter(r=>r.dayKey===dayKeyOf(now)); const valid = rs.filter(r => ms.some(m => m.userId === r.userId && r.ts >= m.joinedAt)); const team = knownTeam||await tx.team.findUniqueOrThrow({ where: { id: teamId } }); if (team.type === 'couple' && ms.length === 2 && valid.some(r => valid.some(x => x.userId !== r.userId && Math.abs(+x.ts - +r.ts) <= 1200000)))
        await this.growth.unlockTeamEvent(tx,ms.map(m=>m.userId),'G05',now); const hit = valid.some(r => new Set(valid.filter(x => +x.ts >= +r.ts && +x.ts <= +r.ts + 7200000).map(x => x.userId)).size >= 3); if (hit) {
        const key = `relay:${teamId}:${dayKeyOf(now)}`;
        const already=reads.takeRelay(teamId,dayKeyOf(now))??!!await tx.jobRun.findUnique({where:{key}});
        if (!already) {
            await tx.jobRun.create({ data: { key } });
            const t = team;
            await tx.hallEvent.create({ data: { teamId, kind: 'relay', text: `「${t.name}」完成接力通`, createdAt: now } });
            await this.growth.unlockTeamEvent(tx,ms.map(m=>m.userId),'G04',now);
        }
    } return hit; }
    async detail(tx: Tx, id: string, userId: string, now: Date) {
        const team = await this.access(tx, id, userId);
        const memberships = await tx.teamMember.findMany({ where: { teamId: id, leftAt: null }, orderBy: { joinedAt: 'asc' } });
        const users = await tx.user.findMany({where:{id:{in:memberships.map(m=>m.userId)}}});
        const summaries = await memberRecordSummaries(tx, users, userId, now);
        const members = [];
        for (const m of memberships) {
            const u = users.find(u=>u.id===m.userId)!;
            const setting = u.settings as Record<string, unknown>;
            const own = u.id === userId;
            const can = own || setting.visibility !== 'self';
            const record = can ? await tx.record.findFirst({ where: { userId: m.userId, dayKey: dayKeyOf(now), counted: true }, orderBy: { ts: 'asc' } }) : null;
            members.push({ ...summaries.get(u.id), avatar:profileAvatar(u.settings), userId: u.id, nickname: u.nickname, role: m.role, todayRecorded: can ? !!record : null, time: record?.ts || null, shape: record?.shape || null, recordId: record?.id || null, feeling: record?.feeling || null, streak: can ? u.streak : null });
        }
        const daily = await this.score(tx, id, dayKeyOf(now));
        const boss = await this.boss(tx, id, now);
        const previous=await tx.boss.findFirst({where:{teamId:id,weekKey:{lt:boss.weekKey}},orderBy:{weekKey:'desc'}});
        const previousBoss=previous?{...previous,hp:Number(previous.hp),damage:Number(previous.damage),killed:Number(previous.damage)>=Number(previous.hp)}:null;
        const days = await tx.teamDaily.findMany({ where: { teamId: id, dayKey: { gte: weekKeyOf(dayKeyOf(now)) } }, orderBy: { dayKey: 'asc' } });
        return { teamInventory:await tx.teamEntitlement.findMany({where:{teamId:id,OR:[{expireAt:null},{expireAt:{gt:now}}]},select:{itemId:true,expireAt:true}}),appearance:await appearance(tx,userId,now,id), team: { ...team, seasonPoints: Number(team.seasonPoints), tier: tierOf('team', Number(team.seasonPoints)), crest: crest(team.crestSeed) }, members, todaySummary: { s: daily.s, k: daily.k, fullAttendance: daily.fullAttendance }, boss, previousBoss, days: days.map(d => ({ dayKey: d.dayKey, s: Number(d.s) })), relay: await this.relay(tx, id, now), applications: team.ownerId === userId ? await tx.teamApplication.findMany({ where: { teamId: id, status: 'pending' } }) : [] };
    }
    async settle(tx: Tx, day: string, now: Date) {
        ensure(day < dayKeyOf(now), '只能结算已结束的业务日');
        const teams = await tx.team.findMany({ where: { disbandedAt: null, createdAt: { lt: dayStart(addDays(day, 1)) } } });
        for (const team of teams) await this.settleTeam(tx, team, day, now);
        await dailyPrizes(tx,day,now);
    }

    async settleTeam(tx: Tx, team: Team, day: string, now: Date) {
        const daily = await this.score(tx, team.id, day);
        await tx.teamDaily.update({ where: { teamId_dayKey: { teamId: team.id, dayKey: day } }, data: { settled: true } });
        const anchor = await tx.config.findUniqueOrThrow({ where: { key: 'seasonAnchor' } });
        const sk = seasonKey(day, String(anchor.value));
        const all = await tx.teamDaily.findMany({ where: { teamId: team.id, settled: true, dayKey: { gte: sk, lt: addDays(sk, 56) } } });
        const sums = new Map<string, number>();
        for (const d of all) {
            const wk = weekKeyOf(d.dayKey);
            sums.set(wk, (sums.get(wk) || 0) + Number(d.s));
        }
        let earned = 0;
        for (const [wk, sum] of sums) {
            const frozen = await tx.teamWeekly.findUnique({where:{teamId_weekKey:{teamId:team.id,weekKey:wk}}});
            if(frozen?.settled){earned+=Number(frozen.points);continue;}
            const competition=await tx.competition.findUnique({where:{weekKey:wk}});
            const enrollment=competition?await tx.competitionEnrollment.findUnique({where:{teamId_weekKey:{teamId:team.id,weekKey:wk}}}):null;
            const c = competition?null:await tx.config.findUnique({ where: { key: `competition:${wk}` } });
            const multiplier = competition?(enrollment?.status==='registered'?Number(enrollment.multiplier):1):([1, 1.15, 1.3].includes(Number(c?.value)) ? Number(c?.value) : 1);
            const p = Math.round(sum * multiplier * 100) / 100;
            earned += p;
            await tx.teamWeekly.upsert({ where: { teamId_weekKey: { teamId: team.id, weekKey: wk } }, create: { teamId: team.id, weekKey: wk, points: p, multiplier }, update: { points: p, multiplier } });
        }
        const previous = await tx.teamSeason.findFirst({ where: { teamId: team.id, seasonKey: { lt: sk } }, orderBy: { seasonKey: 'desc' } });
        const points = Math.round((earned + Number(previous?.points || 0) * .3) * 100) / 100;
        await tx.teamSeason.upsert({ where: { teamId_seasonKey: { teamId: team.id, seasonKey: sk } }, create: { teamId: team.id, seasonKey: sk, points }, update: { points } });
        if (seasonKey(dayKeyOf(now), String(anchor.value)) === sk)
            await tx.team.update({ where: { id: team.id }, data: { seasonPoints: points } });
        await this.assign(tx, team.id, now);
        if (daily.fullAttendance) {
            const fullDays = await tx.teamDaily.findMany({ where: { teamId: team.id, fullAttendance: true, settled: true }, select: { dayKey: true } });
            const days = streakAt(fullDays.map(d => d.dayKey), day);
            for (const m of await tx.teamMember.findMany({ where: { teamId: team.id, leftAt: null } })) {
                await this.growth.unlock(tx, m.userId, 'G02', now);
                if (days >= 5)
                    await this.growth.unlock(tx, m.userId, 'G03', now);
            }
        }
    }
    async weekly(tx: Tx, wk: string, now: Date) {
        const key = `weekly:${wk}`;
        if (await tx.jobRun.findUnique({ where: { key } }))
            return;
        const rows = await tx.teamWeekly.findMany({ where: { weekKey: wk, team:{shardId:{not:null},suspect:false,disbandedAt:null} }, include:{team:true}, orderBy: [{ points: 'desc' }, { teamId: 'asc' }] });
        const ranks = new Map<string, number>();
        const memberships = await tx.teamMember.findMany({
            where:{leftAt:null,teamId:{in:rows.map(row=>row.teamId)}},
        });
        const membersByTeam = new Map<string,typeof memberships>();
        for (const member of memberships) {
            const members = membersByTeam.get(member.teamId) ?? [];
            members.push(member);
            membersByTeam.set(member.teamId,members);
        }
        for (const row of rows) {
            const t = row.team;
            if (!t.shardId)
                continue;
            const rank = (ranks.get(t.shardId) || 0) + 1;
            ranks.set(t.shardId, rank);
            await tx.teamWeekly.update({ where: { teamId_weekKey: { teamId: t.id, weekKey: wk } }, data: { rank, settled: true, settledScope: t.shardId } });
            const ms = membersByTeam.get(t.id) ?? [];
            if (rank === 1 && Number(row.points) > 0) {
                await tx.hallEvent.create({ data: { teamId: t.id, kind: 'weekly', text: `「${t.name}」拿下本周冠军`, createdAt: now } });
                const wins = await tx.teamWeekly.findMany({ where: { teamId: t.id, rank: 1, settled: true }, select: { weekKey: true } });
                const five = Array.from({ length: 5 }, (_, i) => addDays(wk, -7 * i)).every(d => wins.some(w => w.weekKey === d));
                for (const m of ms) {
                    if(m.joinedAt<dayStart(addDays(wk,7)))for(const item of ['crest-weekly','title-weekly','skin-ticket'])await reward(tx,m.userId,item,`weekly:${wk}:${t.id}`,dayStart(addDays(wk,7)),now);
                    await this.growth.unlock(tx, m.userId, 'E05', now);
                    await this.growth.unlock(tx, m.userId, 'G07', now);
                    if (five)
                        await this.growth.unlock(tx, m.userId, 'E06', now);
                    await tx.entitlement.upsert({ where: { sourceKey: `weekly:${wk}:${t.id}:${m.userId}` }, create: { userId: m.userId, productId: 'weekly_champion_crest', sourceKey: `weekly:${wk}:${t.id}:${m.userId}` }, update: {} });
                }
            }
            const veteranSince = dayStart(addDays(wk, -49));
            const veterans = ms.filter(m=>m.joinedAt <= veteranSince);
            if (veterans.length && await tx.teamWeekly.count({ where: { teamId: t.id, weekKey: { gte: addDays(wk, -49), lte: wk }, points: { gt: 0 } } }) === 8)
                for (const m of veterans) await this.growth.unlock(tx, m.userId, 'G08', now);
        }
        // Interaction champion is decided within each shard; stable tie break by team id.
        for (const shardId of ranks.keys()) {
            const teams = await tx.team.findMany({ where: { shardId, suspect: false, disbandedAt: null } });
            const totals = [];
            for (const t of teams) {
                const ms = await tx.teamMember.findMany({ where: { teamId: t.id, leftAt: null } });
                const ids = ms.map(m => m.userId);
                const count = await tx.reaction.count({ where: { fromUser: { in: ids }, toUser: { in: ids }, createdAt: { gte: dayStart(wk), lt: dayStart(addDays(wk, 7)) } } });
                totals.push({ t, ms, count });
            }
            totals.sort((a, b) => b.count - a.count || a.t.id.localeCompare(b.t.id));
            if (totals[0]?.count > 0)
                for (const m of totals[0].ms)
                    await this.growth.unlock(tx, m.userId, 'G09', now);
        }
        await tx.jobRun.create({ data: { key } });
    }
    async rollover(tx: Tx, now: Date) { const anchor = await tx.config.findUniqueOrThrow({ where: { key: 'seasonAnchor' } }); const sk = seasonKey(dayKeyOf(now), String(anchor.value)); await seasonPrizes(tx,sk,now); for (const t of await tx.team.findMany({ where: { disbandedAt: null,seasons:{none:{seasonKey:sk}} } })) {
        const previous = await tx.teamSeason.findFirst({ where: { teamId: t.id, seasonKey: { lt: sk } }, orderBy: { seasonKey: 'desc' } });
        const points = Math.round(Number(previous?.points || 0) * .3 * 100) / 100;
        await tx.teamSeason.create({ data: { teamId: t.id, seasonKey: sk, points } });
        await tx.team.update({ where: { id: t.id }, data: { seasonPoints: points } });
        if (previous && Number(previous.points) >= 1300)
            for (const m of await tx.teamMember.findMany({ where: { teamId: t.id, leftAt: null } }))
                await this.growth.unlock(tx, m.userId, 'G10', now);
        await this.assign(tx, t.id, now);
    } }
    async snapshot(tx: Tx, now: Date, force = false) {
        for (const shard of await tx.leagueShard.findMany({select:{id:true}})) await this.snapshotShard(tx,shard.id,now,force);
    }
    async snapshotShard(tx:Tx,key:string,now:Date,force=false){
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`hall:${key}`},0))`;
        if(!await tx.leagueShard.findUnique({where:{id:key},select:{id:true}}))return;
            const existing = await tx.hallSnapshot.findUnique({ where: { scope: key } });
            if (!force && existing && +now - +existing.createdAt < 300000)
                return;
            const rows = await tx.team.findMany({ where: { shardId: key, disbandedAt: null, suspect: false }, orderBy: [{ seasonPoints: 'desc' }, { id: 'asc' }] });
            const ranked = rows.map((t, i) => ({ id: t.id, name: t.name, crestSeed: t.crestSeed, points: Number(t.seasonPoints), tier: tierOf('team', Number(t.seasonPoints)).name, rank: i + 1 }));
            const oldRows = (existing?.payload as {
                rows?: Array<{
                    id: string;
                    rank: number;
                }>;
            } | undefined)?.rows || [];
            const rising=ranked.filter(r=>oldRows.some(o=>o.id===r.id&&r.rank<o.rank));
            const recipients=await tx.teamMember.findMany({where:{teamId:{in:rising.map(r=>r.id)},leftAt:null},select:{userId:true,teamId:true}});
            const recipientIds=[...new Set(recipients.map(m=>m.userId))].sort();
            // Per-account serialization preserves subscription caps across simultaneous shard refreshes.
            if(recipientIds.length)await tx.$queryRaw(Prisma.sql`SELECT id FROM "user" WHERE id IN (${Prisma.join(recipientIds.map(id=>Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`);
            for (const r of ranked) {
                const old = oldRows.find(o => o.id === r.id);
                if (old && r.rank < old.rank)
                    for (const m of recipients.filter(m=>m.teamId===r.id)) {
                        const u = await tx.user.findUniqueOrThrow({ where: { id: m.userId } });
                        await this.notify.queue(tx, u, 'rank_up', `rank:${u.id}:${dayKeyOf(now)}`, now);
                    }
            }
            const payload = { rows: ranked, updatedAt: now.toISOString() };
            await tx.hallSnapshot.upsert({ where: { scope: key }, create: { scope: key, payload, createdAt: now }, update: { payload, createdAt: now } });
    }
    // A refresh is a separate transaction; requests with an existing snapshot never wait for it.
    async refreshSnapshot(key:string,now:Date,force=false,check:()=>void=()=>{}){
        await this.db.$transaction(async tx=>{
            await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;
            const [lock]=await tx.$queryRaw<Array<{locked:boolean}>>`SELECT pg_try_advisory_xact_lock(hashtextextended(${`hall:${key}`},0)) AS locked`;
            if(!lock.locked)return;
            check();await this.snapshotShard(tx,key,now,force);check();
        },{timeout:20000,maxWait:5000});
    }
    async prepareHall(userId:string,now:Date){
        const teams=await this.active(this.db,userId),team=teams.find(t=>t.type==='pal')||teams[0];
        if(!team?.shardId)return;
        const snapshot=await this.db.hallSnapshot.findUnique({where:{scope:team.shardId}});
        const absent=!team.suspect&&!(snapshot?.payload as {rows:Array<{id:string}>}|undefined)?.rows.some(r=>r.id===team.id);
        if(snapshot&&!absent&&+now-+snapshot.createdAt<300000)return;
        return this.refreshHall({scope:team.shardId,absent,cold:!snapshot},now);
    }
    async refreshHall(hint:NonNullable<HallReadState['refresh']>,now:Date){
        const {scope:key,absent,cold}=hint;
        if(this.refreshes.has(key))return false;
        const work=this.refreshSnapshot(key,now,absent).catch(error=>{
            console.error(JSON.stringify({module:'hall.refresh',error:error instanceof Error?error.name:'unknown'}));
        }).finally(()=>this.refreshes.delete(key));
        this.refreshes.set(key,work);
        if(cold){await work;return true;}
        return false;
    }
    async onModuleDestroy(){await Promise.all(this.refreshes.values());}
    async syncRedis() { for (const s of await this.db.hallSnapshot.findMany()) {
        const payload = s.payload as {
            rows: Array<{
                id: string;
                points: number;
            }>;
        };
        const key = `rank:${s.scope}`;
        const multi = this.db.redis.multi().del(key);
        for (const r of payload.rows)
            multi.zadd(key, r.points, r.id);
        await multi.exec();
    } }
    async hall(tx: Tx, userId: string, now: Date, state?:HallReadState) {
        const teams = await this.active(tx, userId);
        if(state)state.shards=teams.flatMap(t=>t.shardId?[t.shardId]:[]);
        const team = teams.find(t => t.type === 'pal') || teams[0];
        if (!team?.shardId)
            return { online: { global: 0, shard: 0, mode: 'bootstrap' }, rows: [], myTeam: null, total: 0, events: [], updatedAt: null };
        const snap = await tx.hallSnapshot.findUnique({ where: { scope: team.shardId } });
        const payload = snap?.payload as {
            rows: Array<{
                id: string;
                name: string;
                rank: number;
                points: number;
            }>;
            updatedAt: string;
        } | undefined;
        const absent=!team.suspect&&!payload?.rows.some(r=>r.id===team.id);
        if(state){state.refresh=(!snap||absent||+now-+snap.createdAt>=300000)?{scope:team.shardId,absent,cold:!snap}:undefined;}
        const visible=await tx.team.findMany({where:{shardId:team.shardId,disbandedAt:null,suspect:false},select:{id:true}});
        const allowed=new Set(visible.map(t=>t.id));
        const rows = (payload?.rows || []).filter(r=>allowed.has(r.id));
        const mine = rows.find(r => r.id === team.id);
        const above = mine ? rows.find(r => r.rank === mine.rank - 1) : null;
        const counts=await this.db.redis.multi().zcount('online:global',+now-300000,'+inf').zcount(`online:${team.shardId}`,+now-300000,'+inf').exec();
        if(!counts||counts.some(c=>c[0]))throw new Error('Online counts unavailable');
        const global=Number(counts[0][1]),online=Number(counts[1][1]);
        const teamIds = rows.map(r => r.id);
        const events = await tx.hallEvent.findMany({ where: { hiddenAt:null, teamId: { in: teamIds }, createdAt: { gte: new Date(+now - 86400000) } }, orderBy: { id: 'desc' }, take: 20 });
        return { online: { global, shard: online, mode: rows.length < 10 ? 'bootstrap' : 'shard' }, rows: rows.slice(0, 10), myTeam: mine ? { ...mine, gapToNext: above ? Math.round((above.points - mine.points) * 100) / 100 : 0 } : null, total: rows.length, events, updatedAt: payload?.updatedAt || null };
    }
    async code(tx: Tx) { for (let i = 0; i < 10; i++) {
        const code = randomInt(0, 2176782336).toString(36).toUpperCase().padStart(6, '0');
        if (!await tx.team.findUnique({ where: { code } }) && !await tx.user.findUnique({ where: { inviteCode: code } }))
            return code;
    } throw new BizError(503, 5000, '请稍后再试'); }
}
