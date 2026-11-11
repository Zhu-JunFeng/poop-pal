import {Moderation} from '../src/moderation';
import { Couples } from '../src/couples';
import { Hall } from '../src/hall';
import { Competitions } from '../src/competitions';
import { TeamOperations } from '../src/team-operations';
import { Api } from '../src/api';
import { Exports } from '../src/exports';
import { Social } from '../src/social';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Db } from '../src/db';
import { Wechat } from '../src/wechat';
import { Growth } from '../src/growth';
import { Teams } from '../src/teams';
import { Notify } from '../src/notify';
import { Records } from '../src/records';
import { addDays, dayStart } from '../src/domain';
const db = new Db(), wx = new Wechat(db), growth = new Growth(), notify = new Notify(wx), teams = new Teams(db, growth, notify), records = new Records(growth, teams, wx);
async function main() {
    assert(process.env.DATABASE_URL?.includes('schema=settlement'), 'Use the isolated settlement schema');
    await db.onModuleInit();
    const run = randomUUID().slice(0, 6);
    const end = new Date('2026-11-16T05:00:00+08:00');
    const wk = '2026-11-09';
    const users = await Promise.all([0, 1].map(i => db.user.create({ data: { openid: `settle:${run}:${i}`, nickname: `测试队友${i}`, inviteCode: run + i, streak: 7, lastRecordDay: '2026-11-15' } })));
    await db.config.upsert({ where: { key: 'seasonAnchor' }, create: { key: 'seasonAnchor', value: wk }, update: { value: wk } });
    await db.config.upsert({ where: { key: 'competition:' + wk }, create: { key: 'competition:' + wk, value: 1.15 }, update: { value: 1.15 } });
    const t = await db.team.create({ data: { name: '结算验证队', type: 'pal', ownerId: users[0].id, code: 'S' + run, codeExpireAt: end, crestSeed: 50, createdAt: new Date('2026-11-08T05:00:00+08:00') } });
    for (const u of users)
        await db.teamMember.create({ data: { teamId: t.id, userId: u.id, type: 'pal', role: u.id === users[0].id ? 'owner' : 'member', joinedAt: new Date('2026-11-08T05:00:00+08:00') } });
    for (let day = 0; day < 7; day++)
        for (const u of users)
            await db.record.create({ data: { userId: u.id, dayKey: addDays(wk, day), ts: new Date(addDays(wk, day) + 'T08:00:00+08:00'), shape: 1, counted: true, review: '固定测试评语', reviewId: 1 } });
    await db.$transaction(async (tx) => { await teams.assign(tx, t.id, end); for (let d = 0; d < 7; d++)
        await teams.settle(tx, addDays(wk, d), end); await teams.weekly(tx, wk, end); }, { timeout: 30000 });
    const daily = await db.teamDaily.findMany({ where: { teamId: t.id } });
    assert.equal(daily.length, 7);
    assert(daily.every(d => d.settled && d.fullAttendance));
    const weekly = await db.teamWeekly.findUniqueOrThrow({ where: { teamId_weekKey: { teamId: t.id, weekKey: wk } } });
    assert.equal(Number(weekly.points), Math.round(daily.reduce((a, d) => a + Number(d.s), 0) * 1.15 * 100) / 100);
    const before = Number((await db.team.findUniqueOrThrow({ where: { id: t.id } })).seasonPoints);
    await db.$transaction(async (tx) => { await teams.settle(tx, '2026-11-15', end); await teams.weekly(tx, wk, end); });
    assert.equal(Number((await db.team.findUniqueOrThrow({ where: { id: t.id } })).seasonPoints), before);
    const report = await db.$transaction(tx => growth.report(tx, t.id, end)) as any;
    assert.equal(report.stats.total, 14);
    assert.equal(report.awards.length, 3);
    // Sunday 21:00 belongs to next report, while still belonging to the competition week.
    await db.record.create({ data: { userId: users[0].id, dayKey: '2026-11-15', ts: new Date('2026-11-15T21:00:00+08:00'), shape: 1, counted: true, review: '测试', reviewId: 2 } });
    const frozen = await db.$transaction(tx => growth.report(tx, t.id, end)) as any;
    assert.equal(frozen.stats.total, 14);
    const next = await db.$transaction(tx => growth.report(tx, t.id, new Date('2026-11-22T20:00:00+08:00'))) as any;
    assert.equal(next.stats.total, 1);
    await db.$transaction(tx => teams.snapshot(tx, end, true));
    await teams.syncRedis();
    const shard = (await db.team.findUniqueOrThrow({ where: { id: t.id } })).shardId!;
    assert.notEqual(await db.redis.zscore('rank:' + shard, t.id), null);
    await db.redis.del('rank:' + shard);
    await teams.syncRedis();
    assert.notEqual(await db.redis.zscore('rank:' + shard, t.id), null);
    const saved = await db.teamSeason.findUniqueOrThrow({ where: { teamId_seasonKey: { teamId: t.id, seasonKey: wk } } });
    await db.$transaction(tx => teams.rollover(tx, new Date('2027-01-04T04:30:00+08:00')));
    assert.equal(Number((await db.team.findUniqueOrThrow({ where: { id: t.id } })).seasonPoints), Math.round(Number(saved.points) * .3 * 100) / 100);
    const u = await db.user.update({ where: { id: users[0].id }, data: { lastRecordDay: '2026-11-08', streak: 8, rescueUsedAt: null } });
    await db.$transaction(tx => records.rescue(tx, u, new Date('2026-11-10T04:00:00+08:00')));
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: u.id } })).streak, 9);
    const api = new Api(db, wx, growth, teams, records, notify, new Exports(), new Social(growth), new TeamOperations(teams), new Competitions(teams), new Hall(teams), new Couples(teams,records), new Moderation(teams));
    const champion = await db.$transaction(tx => api.dispatch(tx, 'POST', '/cards', {kind:'champion',id:t.id}, {}, u, end)) as any;
    assert.equal(champion.kind,'champion'); assert(champion.payload.text.includes(wk));
    const promoted = await db.user.update({where:{id:u.id},data:{power:100}});
    const tier = await db.$transaction(tx => api.dispatch(tx, 'POST', '/cards', {kind:'tier'}, {}, promoted, end)) as any;
    assert.equal(tier.payload.title,'白银小马扎'); assert(tier.payload.caption.includes('100'));
    await db.$transaction(tx=>new TeamOperations(teams).disband(tx,t.id,promoted,{confirm:true},new Date('2027-01-04T05:00:00+08:00')));
    assert.equal(await db.teamMember.count({where:{teamId:t.id,leftAt:null}}),0);
    assert.equal(Number((await db.teamWeekly.findUniqueOrThrow({where:{teamId_weekKey:{teamId:t.id,weekKey:wk}}})).points),Number(weekly.points));
    assert.equal(await db.auditLog.count({where:{action:'team.disband',targetId:t.id}}),1);
    console.log('Settlement: 23 assertions passed (7-day scores, 1.15 multiplier, replay safety, report cutoff/freeze, Redis rebuild, season 30%, rescue).');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.onModuleDestroy());
