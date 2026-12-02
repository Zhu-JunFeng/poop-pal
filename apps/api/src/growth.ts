import {reportReads} from './report-reads';
import {growthReads} from './growth-reads';
import { reward,rewardCatalog } from './rewards';
import {ensure} from './errors';
import { Injectable } from '@nestjs/common';
import { Prisma, User, Achievement, UserAchievement } from '@prisma/client';
import { addDays, content, dayKeyOf, localMinutes, persona, reportWindow, regularMinutes } from './domain';
type Tx = Prisma.TransactionClient;
@Injectable()
export class Growth {
    async unlock(tx: Tx, userId: string, code: string, now: Date, progress = 1, eventAt = now,known?:{a:Achievement|undefined;old:UserAchievement|undefined}) { const a = known?known.a:await tx.achievement.findUnique({ where: { code } }); if (!a?.active)
        return null; const old = known?known.old:await tx.userAchievement.findUnique({ where: { userId_code: { userId, code } } }); if (old?.unlockedAt)
        return null; await tx.userAchievement.upsert({ where: { userId_code: { userId, code } }, create: { userId, code, progress, unlockedAt: now }, update: { progress, unlockedAt: now } }); if(code==='A01')await reward(tx,userId,'frame-first','achievement:A01',eventAt,now,1,7);
        if(code==='A03')await reward(tx,userId,'theme-ticket','achievement:A03',eventAt,now);
        if (a.rarity === 'legend')
        await tx.user.update({ where: { id: userId }, data: { power: { increment: 50 } } }); return { code: a.code, name: a.name, rarity: a.rarity }; }
    async unlockTeamEvent(tx:Tx,userIds:string[],code:'G04'|'G05',now:Date){
        const ids=[...new Set(userIds)];if(!ids.length)return;
        const achievement=await tx.achievement.findUnique({where:{code}});if(!achievement?.active)return;
        const won=await tx.$queryRaw<Array<{userId:string}>>`INSERT INTO user_achievement(user_id,code,progress,unlocked_at)
            SELECT v.user_id::uuid,${code},1,${now} FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) AS v(user_id)
            ON CONFLICT(user_id,code) DO UPDATE SET progress=1,unlocked_at=EXCLUDED.unlocked_at
            WHERE user_achievement.unlocked_at IS NULL RETURNING user_id AS "userId"`;
        if(achievement.rarity==='legend'&&won.length)await tx.user.updateMany({where:{id:{in:won.map(r=>r.userId)}},data:{power:{increment:50}}});
    }
    async evaluate(tx: Tx, u: User, now: Date) {
        const day=dayKeyOf(now);
        const {rows,summary,prior,buddies,reactionCounts}=await growthReads(tx,u.id,day);
        const latest=rows[0];
        const candidates:Array<{code:string;progress:number;old:UserAchievement|undefined}>=[];
        const inserts:Array<{userId:string;code:string;progress:number}>=[],updates=new Map<number,string[]>();
        const result = [];
        const local = latest ? new Date(+latest.ts + 8 * 3600000) : null;
        const events: Record<string, boolean> = {
            B01: !!latest && latest.placeTag === 'office' && !!local && local.getUTCDay() > 0 && local.getUTCDay() < 6 && local.getUTCHours() >= 9 && local.getUTCHours() < 18,
            B02: !!local && local.getUTCDay() > 0 && local.getUTCDay() < 6 && local.getUTCHours() >= 7 && local.getUTCHours() < 9,
            B03: !!local && local.getUTCHours() < 4, B04: latest?.placeTag === 'travel' && latest.durationS !== null && latest.durationS < 600,
            B05: latest?.placeTag === 'cinema', B06: latest?.placeTag === 'outdoor', B07: latest?.placeTag === 'family', B08: latest?.placeTag === 'gym', B09: latest?.placeTag === 'hotel', B10: latest?.placeTag === 'office' && !!local && local.getUTCHours() >= 22,
            C02: !!local && local.getUTCMonth() === 1 && local.getUTCDate() === 14, C04: !!local && local.getUTCDay() === 5 && local.getUTCHours() >= 18, C05: !!u.birthday && !!local && local.toISOString().slice(5, 10) === u.birthday,
            C08: !!local && local.getUTCMonth() === 0 && local.getUTCDate() === 1 && local.getUTCHours() === 0,
            D01: latest?.shape === 1, D02: rows.length >= 3 && rows.slice(0, 3).every(r => r.shape === 1), D03: !!latest && latest.durationS !== null && latest.durationS <= 120, D04: !!latest && latest.durationS !== null && latest.durationS >= 1500,
            D05: rows.length >= 2 && +rows[0].ts - +rows[1].ts <= 600000, D06: Number(summary.today) >= 5, D07: !!latest && +now - +latest.ts >= 7 * 86400000, D08: rows.length >= 2 && +rows[0].ts - +rows[1].ts >= 30 * 86400000, D09: Number(summary.shapes) === 7,
            E01: buddies.length >= 1, E02: buddies.length >= 3, E03: Number(reactionCounts.sent) >= 100, E04: Number(reactionCounts.received) >= 100, E07: buddies.some(b => b.acceptedAt && +now - +b.acceptedAt >= 100 * 86400000),
            F01: !!latest && latest.counted && !!local && local.getUTCHours() === 3
        };
        const mondayDays = new Set(summary.mondays||[]);
        events.C03 = [...mondayDays].some(d => mondayDays.has(addDays(d, -7)) && mondayDays.has(addDays(d, -14)));
        const today=buddies.length?await tx.record.findMany({where:{userId:u.id,dayKey:day,counted:true},select:{id:true,ts:true},orderBy:{ts:'desc'}}):[];
        for (const b of buddies) {
            const other = b.aUser === u.id ? b.bUser : b.aUser;
            const theirs = await tx.record.findMany({where:{userId:other,dayKey:day,counted:true},select:{id:true,ts:true}});
            const ours = today;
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
            const old=prior.get(a.code);
            let progress = a.condition.type === 'count' ? Number(summary.total) : a.condition.type === 'streak' ? u.streak : Number(events[a.code] || false);
            if (!a.active)continue;
            // Preserve the existing progress reset for an unlocked event medal whose
            // current condition no longer holds; never re-award or rewrite unchanged progress.
            if(old?.unlockedAt){
                if(progress<a.condition.value&&old.progress!==progress)updates.set(progress,[...(updates.get(progress)||[]),a.code]);
                continue;
            }
            if (progress >= a.condition.value) {
                candidates.push({code:a.code,progress,old});
            }
            else if(!old)inserts.push({userId:u.id,code:a.code,progress});
            else if(old.progress!==progress)updates.set(progress,[...(updates.get(progress)||[]),a.code]);
        }
        if(candidates.length){
            const catalog=new Map((await tx.achievement.findMany({where:{code:{in:candidates.map(c=>c.code)}}})).map(a=>[a.code,a]));
            const eligible=candidates.filter(c=>catalog.get(c.code)?.active);
            if(eligible.length){
                // Conditional upsert is the award boundary: concurrent evaluations cannot award twice.
                const changed=await tx.$queryRaw<Array<{code:string}>>(Prisma.sql`INSERT INTO user_achievement(user_id,code,progress,unlocked_at) VALUES ${Prisma.join(eligible.map(c=>Prisma.sql`(${u.id}::uuid,${c.code},${c.progress},${now})`))}
                 ON CONFLICT(user_id,code) DO UPDATE SET progress=EXCLUDED.progress,unlocked_at=EXCLUDED.unlocked_at WHERE user_achievement.unlocked_at IS NULL RETURNING code`);
                const won=new Set(changed.map(c=>c.code));
                for(const c of eligible.filter(c=>won.has(c.code))){const a=catalog.get(c.code)!;result.push({code:a.code,name:a.name,rarity:a.rarity});}
                const legends=result.filter(a=>a.rarity==='legend').length;
                if(legends)await tx.user.update({where:{id:u.id},data:{power:{increment:50*legends}}});
                const cosmetics=result.filter(a=>a.code==='A01'||a.code==='A03');
                if(cosmetics.length){
                    const start=await tx.config.findUnique({where:{key:'rewardsV1Start'}});
                    if(start&&(latest?.ts||now)>=new Date(String(start.value))){
                        const grants=cosmetics.map(a=>{const itemId=a.code==='A01'?'frame-first':'theme-ticket';ensure(rewardCatalog.items.some(i=>i.id===itemId),'奖励未配置');return {userId:u.id,itemId,sourceKey:`achievement:${a.code}:${u.id}:${itemId}`,quantity:1,remaining:1,expireAt:a.code==='A01'?new Date(+now+7*86400000):null,createdAt:now};});
                        await tx.rewardGrant.createMany({data:grants,skipDuplicates:true});
                    }
                }
            }
        }
        if(inserts.length||updates.size){
            const added=JSON.stringify(inserts.map(({code,progress})=>({code,progress})));
            const changed=JSON.stringify([...updates].flatMap(([progress,codes])=>codes.map(code=>({code,progress}))));
            // Disjoint insert/update sets preserve all progress rows, including zero.
            // JSON recordsets avoid serializing dozens of ORM write operations per record.
            await tx.$executeRaw`WITH added AS (
                INSERT INTO user_achievement(user_id,code,progress)
                SELECT ${u.id}::uuid,v.code,v.progress FROM jsonb_to_recordset(${added}::jsonb) AS v(code text,progress integer)
                ON CONFLICT(user_id,code) DO NOTHING
            ) UPDATE user_achievement a SET progress=v.progress
              FROM jsonb_to_recordset(${changed}::jsonb) AS v(code text,progress integer)
              WHERE a.user_id=${u.id}::uuid AND a.code=v.code`;
        }
        return result;
    }
    async list(tx: Tx, userId: string) { const mine = await tx.userAchievement.findMany({ where: { userId } }); return content.achievements.map(a => { const m = mine.find(x => x.code === a.code); return { code: a.code, name: a.hidden && !m?.unlockedAt ? '???' : a.name, category: a.category, rarity: a.rarity, active: a.active, condition: a.hidden && !m?.unlockedAt ? null : a.condition.description, progress: a.hidden && !m?.unlockedAt ? 0 : m?.progress || 0, unlockedAt: m?.unlockedAt || null }; }); }
    async report(tx: Tx, teamId: string, now: Date) {
        const w = reportWindow(now);
        const inputs=await reportReads(tx,teamId,w);
        if(inputs.existing)return inputs.existing.payload;
        const team=inputs.team||await tx.team.findUniqueOrThrow({where:{id:teamId}});
        if(team.createdAt>=w.end)return null;
        const {memberships,all,users,daily,rivals}=inputs;
        const records = all.filter(r => memberships.some(m => m.userId === r.userId && r.ts >= m.joinedAt && (!m.leftAt || r.ts < m.leftAt)));
        const stats = memberships.map(m => { const r = records.filter(x => x.userId === m.userId); const times = r.map(x => regularMinutes(x.ts)); const avg = times.reduce((a, b) => a + b, 0) / (times.length || 1); return { id: m.userId, count: r.length, days: new Set(r.map(x => x.dayKey)).size, variance: times.reduce((a, b) => a + (b - avg) ** 2, 0) / (times.length || 1), night: r.filter(x => localMinutes(x.ts) < 240).length }; }).filter((s, i, a) => a.findIndex(x => x.id === s.id) === i).filter(s => s.count > 0);
        const awards = [];
        for (const [code, name, sort, qualifies] of [
            ['STEADY', '稳如老狗奖', (a: typeof stats[0], b: typeof stats[0]) => a.variance - b.variance, (a: typeof stats[0]) => a.days >= 2],
            ['NIGHT', '夜班保安奖', (a: typeof stats[0], b: typeof stats[0]) => b.night - a.night, (a: typeof stats[0]) => a.night > 0],
            ['CARRY', '全队顶梁柱', (a: typeof stats[0], b: typeof stats[0]) => b.count - a.count, (a: typeof stats[0]) => a.count > 0]
        ] as const) {
            const winner = stats.filter(qualifies).sort((a, b) => sort(a, b) || a.id.localeCompare(b.id))[0];
            const user = winner ? users.find(u=>u.id===winner.id) : null;
            awards.push({ code, name, nickname: user?.nickname || '本周暂缺', userId: winner?.id || null, text: winner ? `${winner.count}次记录，${winner.days}天有你在。` : '这一格，留给下周的故事。' });
        }
        const payload = { teamName: team.name, crestSeed: team.crestSeed, start: w.start.toISOString(), end: w.end.toISOString(), rankAt: now.toISOString(), summary: `这周，留下${records.length}次日常。`, stats: { total: records.length, fullAttendanceDays: daily.filter(d => d.fullAttendance).length, bestS: Math.max(0, ...daily.map(d => Number(d.s))), rank: rivals.findIndex(id => id === teamId) + 1 || null }, awards };
        await tx.weeklyReport.create({ data: { teamId, weekKey: w.key, payload } });
        return payload;
    }
}
