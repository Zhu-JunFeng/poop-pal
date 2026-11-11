import { reward } from './rewards';
import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { addDays, content, dayKeyOf, localMinutes, persona, reportWindow, regularMinutes } from './domain';
type Tx = Prisma.TransactionClient;
@Injectable()
export class Growth {
    async unlock(tx: Tx, userId: string, code: string, now: Date, progress = 1, eventAt = now) { const a = await tx.achievement.findUnique({ where: { code } }); if (!a?.active)
        return null; const old = await tx.userAchievement.findUnique({ where: { userId_code: { userId, code } } }); if (old?.unlockedAt)
        return null; await tx.userAchievement.upsert({ where: { userId_code: { userId, code } }, create: { userId, code, progress, unlockedAt: now }, update: { progress, unlockedAt: now } }); if(code==='A01')await reward(tx,userId,'frame-first','achievement:A01',eventAt,now,1,7);
        if(code==='A03')await reward(tx,userId,'theme-ticket','achievement:A03',eventAt,now);
        if (a.rarity === 'legend')
        await tx.user.update({ where: { id: userId }, data: { power: { increment: 50 } } }); return { code: a.code, name: a.name, rarity: a.rarity }; }
    async evaluate(tx: Tx, u: User, now: Date) {
        const rows = await tx.record.findMany({ where: { userId: u.id }, orderBy: { ts: 'desc' } });
        const latest = rows[0], day = dayKeyOf(now);
        const result = [];
        const local = latest ? new Date(+latest.ts + 8 * 3600000) : null;
        const buddies = await tx.buddy.findMany({ where: { status: 'active', OR: [{ aUser: u.id }, { bUser: u.id }] } });
        const events: Record<string, boolean> = {
            B01: !!latest && latest.placeTag === 'office' && !!local && local.getUTCDay() > 0 && local.getUTCDay() < 6 && local.getUTCHours() >= 9 && local.getUTCHours() < 18,
            B02: !!local && local.getUTCDay() > 0 && local.getUTCDay() < 6 && local.getUTCHours() >= 7 && local.getUTCHours() < 9,
            B03: !!local && local.getUTCHours() < 4, B04: latest?.placeTag === 'travel' && latest.durationS !== null && latest.durationS < 600,
            B05: latest?.placeTag === 'cinema', B06: latest?.placeTag === 'outdoor', B07: latest?.placeTag === 'family', B08: latest?.placeTag === 'gym', B09: latest?.placeTag === 'hotel', B10: latest?.placeTag === 'office' && !!local && local.getUTCHours() >= 22,
            C02: !!local && local.getUTCMonth() === 1 && local.getUTCDate() === 14, C04: !!local && local.getUTCDay() === 5 && local.getUTCHours() >= 18, C05: !!u.birthday && !!local && local.toISOString().slice(5, 10) === u.birthday,
            C08: !!local && local.getUTCMonth() === 0 && local.getUTCDate() === 1 && local.getUTCHours() === 0,
            D01: latest?.shape === 1, D02: rows.length >= 3 && rows.slice(0, 3).every(r => r.shape === 1), D03: !!latest && latest.durationS !== null && latest.durationS <= 120, D04: !!latest && latest.durationS !== null && latest.durationS >= 1500,
            D05: rows.length >= 2 && +rows[0].ts - +rows[1].ts <= 600000, D06: rows.filter(r => r.dayKey === day).length >= 5, D07: !!latest && +now - +latest.ts >= 7 * 86400000, D08: rows.length >= 2 && +rows[0].ts - +rows[1].ts >= 30 * 86400000, D09: new Set(rows.map(r => r.shape)).size === 7,
            E01: buddies.length >= 1, E02: buddies.length >= 3, E03: await tx.reaction.count({ where: { fromUser: u.id } }) >= 100, E04: await tx.reaction.count({ where: { toUser: u.id } }) >= 100, E07: buddies.some(b => b.acceptedAt && +now - +b.acceptedAt >= 100 * 86400000),
            F01: !!latest && latest.counted && !!local && local.getUTCHours() === 3
        };
        const mondayDays = new Set(rows.filter(r => r.counted && new Date(+r.ts + 8 * 3600000).getUTCDay() === 1 && localMinutes(r.ts) < 480).map(r => r.dayKey));
        events.C03 = [...mondayDays].some(d => mondayDays.has(addDays(d, -7)) && mondayDays.has(addDays(d, -14)));
        for (const b of buddies) {
            const other = b.aUser === u.id ? b.bUser : b.aUser;
            const theirs = await tx.record.findMany({ where: { userId: other, dayKey: day, counted: true } });
            const ours = rows.filter(r => r.dayKey === day && r.counted);
            const used = new Set<string>();
            let matches = 0;
            for (const r of ours) {
                const near = theirs.find(x => !used.has(x.id) && Math.abs(+x.ts - +r.ts) <= 1200000);
                if (near) {
                    used.add(near.id);
                    matches++;
                }
            }
            if (matches >= 3)
                events.F02 = true;
        }
        for (const a of content.achievements) {
            let progress = a.condition.type === 'count' ? rows.length : a.condition.type === 'streak' ? u.streak : Number(events[a.code] || false);
            if (!a.active)
                continue;
            if (progress >= a.condition.value) {
                const v = await this.unlock(tx, u.id, a.code, now, progress, latest?.ts||now);
                if (v)
                    result.push(v);
            }
            else
                await tx.userAchievement.upsert({ where: { userId_code: { userId: u.id, code: a.code } }, create: { userId: u.id, code: a.code, progress }, update: { progress } });
        }
        return result;
    }
    async list(tx: Tx, userId: string) { const mine = await tx.userAchievement.findMany({ where: { userId } }); return content.achievements.map(a => { const m = mine.find(x => x.code === a.code); return { code: a.code, name: a.hidden && !m?.unlockedAt ? '???' : a.name, category: a.category, rarity: a.rarity, active: a.active, condition: a.hidden && !m?.unlockedAt ? null : a.condition.description, progress: a.hidden && !m?.unlockedAt ? 0 : m?.progress || 0, unlockedAt: m?.unlockedAt || null }; }); }
    async report(tx: Tx, teamId: string, now: Date) {
        const w = reportWindow(now);
        const old = await tx.weeklyReport.findUnique({ where: { teamId_weekKey: { teamId, weekKey: w.key } } });
        if (old)
            return old.payload;
        const team = await tx.team.findUniqueOrThrow({ where: { id: teamId } });
        if (team.createdAt >= w.end)
            return null;
        const memberships = await tx.teamMember.findMany({ where: { teamId, joinedAt: { lt: w.end }, OR: [{ leftAt: null }, { leftAt: { gte: w.start } }] } });
        const all = await tx.record.findMany({ where: { userId: { in: memberships.map(m => m.userId) }, ts: { gte: w.start, lt: w.end }, counted: true } });
        const records = all.filter(r => memberships.some(m => m.userId === r.userId && r.ts >= m.joinedAt && (!m.leftAt || r.ts < m.leftAt)));
        const stats = memberships.map(m => { const r = records.filter(x => x.userId === m.userId); const times = r.map(x => regularMinutes(x.ts)); const avg = times.reduce((a, b) => a + b, 0) / (times.length || 1); return { id: m.userId, count: r.length, days: new Set(r.map(x => x.dayKey)).size, variance: times.reduce((a, b) => a + (b - avg) ** 2, 0) / (times.length || 1), night: r.filter(x => localMinutes(x.ts) < 240).length }; }).filter((s, i, a) => a.findIndex(x => x.id === s.id) === i).filter(s => s.count > 0);
        const awards = [];
        for (const [code, name, sort, qualifies] of [
            ['STEADY', '稳如老狗奖', (a: typeof stats[0], b: typeof stats[0]) => a.variance - b.variance, (a: typeof stats[0]) => a.days >= 2],
            ['NIGHT', '夜班保安奖', (a: typeof stats[0], b: typeof stats[0]) => b.night - a.night, (a: typeof stats[0]) => a.night > 0],
            ['CARRY', '全队顶梁柱', (a: typeof stats[0], b: typeof stats[0]) => b.count - a.count, (a: typeof stats[0]) => a.count > 0]
        ] as const) {
            const winner = stats.filter(qualifies).sort((a, b) => sort(a, b) || a.id.localeCompare(b.id))[0];
            const user = winner ? await tx.user.findUnique({ where: { id: winner.id } }) : null;
            awards.push({ code, name, nickname: user?.nickname || '本周暂缺', userId: winner?.id || null, text: winner ? `${winner.count}次记录，${winner.days}天有你在。` : '这一格，留给下周的故事。' });
        }
        const daily = await tx.teamDaily.findMany({ where: { teamId, dayKey: { gte: dayKeyOf(w.start), lte: dayKeyOf(new Date(+w.end - 1)) } } });
        const rivals = await tx.team.findMany({ where: { shardId: team.shardId, disbandedAt: null, suspect: false }, orderBy: [{ seasonPoints: 'desc' }, { id: 'asc' }] });
        const payload = { teamName: team.name, crestSeed: team.crestSeed, start: w.start.toISOString(), end: w.end.toISOString(), rankAt: now.toISOString(), summary: `这周，留下${records.length}次日常。`, stats: { total: records.length, fullAttendanceDays: daily.filter(d => d.fullAttendance).length, bestS: Math.max(0, ...daily.map(d => Number(d.s))), rank: rivals.findIndex(t => t.id === teamId) + 1 || null }, awards };
        await tx.weeklyReport.create({ data: { teamId, weekKey: w.key, payload } });
        return payload;
    }
}
