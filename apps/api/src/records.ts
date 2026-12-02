import { Injectable } from '@nestjs/common';
import {TeamReads} from './team-reads';
import { Prisma, User, Team, Record as DbRecord } from '@prisma/client';
import { Growth } from './growth';
import { Teams } from './teams';
import { Wechat } from './wechat';
import { recordDto } from './validation';
import { config } from './config';
import { BizError, ensure, notFound } from './errors';
import { addDays, dayKeyOf, content, countedRecord, withinRecordWindow, visibleStreak, rescueAvailable, dayStart } from './domain';
type Tx = Prisma.TransactionClient;
@Injectable()
export class Records {
    constructor(private growth: Growth, private teams: Teams, private wechat: Wechat) { }
    async create(tx: Tx, u: User, body: unknown, now: Date, backfill = false,noteReviewed=false,knownTeams?:Team[]) {
        const data = recordDto.parse(body), ts = data.ts ? new Date(data.ts) : now;
        if (data.timerId) {
            ensure(!backfill, '补记不使用当前计时');
            const draft = await tx.timerDraft.findUnique({ where: { userId: u.id } });
            ensure(!!draft && draft.id === data.timerId && !!draft.endedAt, '请先结束计时或刷新草稿');
            data.durationS = draft!.durationS;
        }
        ensure(withinRecordWindow(ts, now, backfill), '记录时间不在允许范围');
        if(!noteReviewed)await this.wechat.check(data.note || '', u.openid);
        const day = dayKeyOf(ts, config.DAY_CUTOFF_HOUR);
        const today=dayKeyOf(now),recentStart=new Date(+now-7*86400000),windowStart=new Date(+ts-config.MIN_RECORD_INTERVAL_SEC*1000),windowEnd=new Date(+ts+config.MIN_RECORD_INTERVAL_SEC*1000);
        const history=await tx.record.findMany({where:{userId:u.id,OR:[{dayKey:day},{dayKey:today},{ts:{gte:windowStart,lte:windowEnd}},{createdAt:{gte:recentStart}}]},select:{dayKey:true,ts:true,counted:true,createdAt:true,reviewId:true}});
        const around=history.filter(r=>r.dayKey===day||(r.ts>=windowStart&&r.ts<=windowEnd));
        const counted = !backfill && countedRecord(around, ts, day, config.MAX_COUNTED_PER_DAY, config.MIN_RECORD_INTERVAL_SEC);
        const used=history.filter(r=>r.createdAt>=recentStart);
        const pool = content.reviews.filter(r => !used.some(x => x.reviewId === r.id));
        const review = pool[Math.floor(Math.random() * pool.length)] || { id: -(used.length + 1), text: `这一周的第${used.length + 1}个小记号，已经收好了。` };
        const record = await tx.record.create({ data: { userId: u.id, ts, dayKey: day, shape: data.shape, shapeVariant: data.shapeVariant ?? null, feeling: data.feeling ?? null, durationS: data.durationS ?? null, placeTag: data.placeTag ?? null, note: data.note || null, counted, isBackfill: backfill, review: review.text, reviewId: review.id, createdAt: now } });
        if (data.timerId) await tx.timerDraft.delete({ where: { userId: u.id } });
        let updated = u;
        if (counted) {
            const isNewDay = !u.lastRecordDay || day > u.lastRecordDay;
            const streak = isNewDay ? (u.lastRecordDay === addDays(day, -1) ? u.streak + 1 : 1) : u.streak;
            updated = await tx.user.update({ where: { id: u.id }, data: { power: { increment: 1 + (isNewDay ? 2 : 0) }, streak, maxStreak: Math.max(u.maxStreak, streak), ...(isNewDay ? { lastRecordDay: day } : {}) } });
        }
        const achievements = await this.growth.evaluate(tx, updated, now);
        const grants=achievements.filter(a=>a.code==='A01'||a.code==='A03');
        if(grants.length)await tx.entitlement.createMany({data:grants.map(a=>({userId:u.id,productId:a.code==='A01'?'first_record_frame':'card_theme_coupon',sourceKey:`achievement:${u.id}:${a.code}`,expireAt:a.code==='A01'?new Date(+now+7*86400000):null})),skipDuplicates:true});
        const teams = knownTeams??await this.teams.active(tx, u.id);
        const impacts = [];
        const teamReads=new TeamReads();
        for (const t of teams) {
            const s = await this.teams.score(tx, t.id, dayKeyOf(now),teamReads);
            await this.teams.relay(tx, t.id, now,teamReads,t);
            await this.teams.boss(tx, t.id, now,teamReads);
            impacts.push({ teamId: t.id, todayS: s.s, fullAttendance: s.fullAttendance });
        }
        const final = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
        return { record, review: { text: review.text, source: review.id < 0 ? 'combo' : 'template' }, streak: visibleStreak(final, now), todayCount: history.filter(r=>r.dayKey===today).length+Number(day===today), power: final.power, achievements, teamImpact: impacts[0] || null, counted, subCode: counted ? null : backfill ? 'BACKFILL' : around.filter(r => r.counted && r.dayKey === day).length >= config.MAX_COUNTED_PER_DAY ? 'REC_LIMIT' : 'REC_TOO_FAST' };
    }
    async canView(tx: Tx, viewer: string, owner: string) { if (viewer === owner)
        return true; const u = await tx.user.findUnique({ where: { id: owner } }); if (!u || u.deletedAt)
        return false; const s = u.settings as Record<string, unknown>; if (s.visibility === 'self')
        return false; const teams = await this.teams.active(tx, viewer); const same = await tx.teamMember.findFirst({ where: { userId: owner, leftAt: null, teamId: { in: teams.map(t => t.id) } } }); const buddies = await tx.buddy.findFirst({ where: { status: 'active', OR: [{ aUser: viewer, bUser: owner }, { aUser: owner, bUser: viewer }] } }); return !!same || !!buddies; }
    async redact(tx: Tx, viewer: string, record: DbRecord) { if (!await this.canView(tx, viewer, record.userId))
        throw notFound(); if (viewer === record.userId)
        return record; const u = await tx.user.findUniqueOrThrow({ where: { id: record.userId } }); const s = u.settings as Record<string, unknown>; return { id: record.id, ts: record.ts, shape: record.shape, shapeVariant: record.shapeVariant, feeling: record.feeling, note: s.noteVisible ? record.note : null }; }
    async rescue(tx: Tx, u: User, now: Date) { ensure(rescueAvailable(u, now), '暂时不能救回连击'); const yesterday = addDays(dayKeyOf(now), -1); const updated = await tx.user.update({ where: { id: u.id }, data: { lastRecordDay: yesterday, rescueUsedAt: now, streak: { increment: 1 }, maxStreak: Math.max(u.maxStreak, u.streak + 1) } }); return { ok: true, streak: updated.streak }; }
    async clear(tx: Tx, userId: string, now: Date) {
        await tx.personalReport.deleteMany({where:{userId}});
        await tx.collectionEntry.deleteMany({where:{userId}});
        await tx.prediction.deleteMany({where:{OR:[{userId},{targetId:userId}]}});
        await tx.dataExport.deleteMany({ where: { userId } });
        await tx.timerDraft.deleteMany({ where: { userId } });
        const ids = (await tx.record.findMany({ where: { userId }, select: { id: true } })).map(r => r.id);
        await tx.reaction.deleteMany({ where: { OR: [{ recordId: { in: ids } }, { fromUser: userId }, { toUser: userId }] } });
        await tx.record.deleteMany({ where: { userId } });
        await tx.userAchievement.deleteMany({ where: { userId } });
        await tx.personaVersion.deleteMany({ where: { userId } });
        await tx.testResult.deleteMany({ where: { userId } });
        await tx.user.update({ where: { id: userId }, data: { streak: 0, maxStreak: 0, power: 0, lastRecordDay: null, rescueUsedAt: null, personaCode: null } });
        await tx.share.deleteMany({ where: { userId } });
        await tx.idempotency.deleteMany({ where: { userId } });
        for (const daily of await tx.teamDaily.findMany({ where: { settled: true } })) {
            const rows = daily.memberScores as Array<{
                userId: string | null;
            }>;
            if (rows.some(r => r.userId === userId))
                await tx.teamDaily.update({ where: { teamId_dayKey: { teamId: daily.teamId, dayKey: daily.dayKey } }, data: { memberScores: rows.map(r => r.userId === userId ? { ...r, userId: null } : r) } });
        }
        for (const report of await tx.weeklyReport.findMany()) {
            const p = report.payload as {
                awards?: Array<{
                    userId: string | null;
                    nickname: string;
                }>;
            };
            if (p.awards?.some(a => a.userId === userId)) {
                p.awards = p.awards.map(a => a.userId === userId ? { ...a, userId: null, nickname: '已注销蹲友' } : a);
                await tx.weeklyReport.update({ where: { teamId_weekKey: { teamId: report.teamId, weekKey: report.weekKey } }, data: { payload: p as Prisma.InputJsonValue } });
            }
        }
        for (const t of await this.teams.active(tx, userId))
            await this.teams.score(tx, t.id, dayKeyOf(now));
        return { ok: true };
    }
}
