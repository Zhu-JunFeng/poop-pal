import {operationalHealth} from './monitoring';
import { reviewRisks } from './risk';
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Lease } from './lease';
import { Tasks } from './tasks';
import { PaymentFlow } from './payment-flow';
import { paymentConfig } from './payment-adapter';
import { Wechat } from './wechat';
import { Notify } from './notify';
import { Db } from './db';
import { Teams } from './teams';
import { Growth } from './growth';
import { dayKeyOf, addDays, dayStart, reportWindow, weekKeyOf } from './domain';
@Injectable()
export class Jobs {
    constructor(private db: Db, private teams: Teams, private growth: Growth, private notify: Notify, private wx:Wechat) { }
    @Cron('0 * * * * *')
    async tick() {
        const lease = await Lease.acquire(this.db.redis,'jobs:lock');
        if (!lease)
            return;
        try {
            const now = await this.db.now();
            const tasks=new Tasks(this.db);
            await tasks.run('maintenance','maintenance',async check=>{
            const day = dayKeyOf(now);
            await this.db.$transaction(async (tx) => {
                await tx.$executeRaw `SELECT pg_advisory_xact_lock(734822)`;
                const oldest = await tx.record.findFirst({ where: { counted: true }, orderBy: { ts: 'asc' } });
                if (oldest && +now >= +dayStart(day) + 600000) {
                    for (let d = oldest.dayKey; d < day; d = addDays(d, 1)) {
                        lease.assert();
                        const key = `settle:${d}`;
                        if (await tx.jobRun.findUnique({ where: { key } }))
                            continue;
                        await this.teams.settle(tx, d, now);
                        await tx.jobRun.create({ data: { key } });
                        if (weekKeyOf(addDays(d, 1)) === addDays(d, 1))
                            await this.teams.weekly(tx, weekKeyOf(d), now);
                    }
                }
                await this.teams.closeBosses(tx,now);
                if (+now >= +dayStart(day) + 1800000) await this.teams.rollover(tx, now);
                const riskKey='risk-hour:'+Math.floor(+now/3600000);
                if(!await tx.jobRun.findUnique({where:{key:riskKey}})){await reviewRisks(tx,now);await tx.jobRun.create({data:{key:riskKey}});}
                const w = reportWindow(now);
                for (const t of await tx.team.findMany({ where: { disbandedAt: null, createdAt: { lt: w.end } } }))
                    await this.growth.report(tx, t.id, now);
                await this.teams.snapshot(tx, now);
                const local = new Date(+now + 8 * 3600000);
                if (local.getUTCHours() === 21) {
                    for (const u of await tx.user.findMany({ where: { deletedAt: null } })) {
                        const s = u.settings as Record<string, unknown>;
                        if (!await tx.record.count({ where: { userId: u.id, dayKey: day, counted: true } }))
                            await this.notify.queue(tx, u, 'daily_remind', `daily:${u.id}:${day}`, now);
                        if (local.getUTCDay() === 0 && await tx.teamMember.count({ where: { userId: u.id, leftAt: null } }))
                            await this.notify.queue(tx, u, 'weekly_report', `report:${u.id}:${w.key}`, now);
                        if (s.lastOneNotify) {
                            for (const t of await this.teams.active(tx, u.id)) {
                                const ms = await tx.teamMember.findMany({ where: { teamId: t.id, leftAt: null } });
                                const done = await tx.record.findMany({ where: { userId: { in: ms.map(m => m.userId) }, dayKey: day, counted: true }, select: { userId: true }, distinct: ['userId'] });
                                if (ms.length >= 2 && done.length === ms.length - 1 && !done.some(r => r.userId === u.id))
                                    await this.notify.queue(tx, u, 'last_one', `last:${u.id}:${weekKeyOf(day)}`, now);
                            }
                        }
                    }
                }
                check();
                await tx.dataExport.deleteMany({ where: { expiresAt: { lte: now } } });
                await tx.idempotency.deleteMany({ where: { expiresAt: { lt: now } } });
                // Remove direct identifiers after the seven-day tombstone period. Tokens remain revoked.
                for (const u of await tx.user.findMany({ where: { deletedAt: { lt: new Date(+now - 7 * 86400000) } } })) {
                    if (u.openid.startsWith('deleted:'))
                        continue;
                    await tx.user.update({ where: { id: u.id }, data: { openid: `deleted:${u.id}`, inviteCode: `deleted:${u.id}`, birthday: null } });
                }
            }, { timeout: 45000, maxWait: 5000 });
            lease.assert();
            await this.teams.syncRedis();
            for (const n of await this.db.notification.findMany({ where: { status: 'queued' }, take: 100 })) {
                lease.assert();
                const claimed = await this.db.notification.updateMany({ where: { id: n.id, status: 'queued' }, data: { status: 'unknown' } });
                if (!claimed.count)
                    continue;
                const u = await this.db.user.findUnique({ where: { id: n.userId } });
                if (!u || u.deletedAt) {
                    await this.db.notification.update({ where: { id: n.id }, data: { status: 'cancelled' } });
                    continue;
                }
                try {
                    const status = await this.notify.send(u.openid, n.template, (n.payload as {
                        text: string;
                    }).text);
                    await this.db.notification.update({ where: { id: n.id }, data: { status } });
                }
                catch { /* Unknown delivery is never retried automatically. */ }
            }
            check();return 'pending';
            },now);
            const health=await operationalHealth(this.db,now);if(health.alerts.length)console.warn(JSON.stringify({module:'alerts',codes:health.alerts,at:now.toISOString()}));
            if(paymentConfig().enabled){
                const flow=new PaymentFlow(this.db,this.wx);
                for(const refund of await this.db.refundRequest.findMany({where:{status:{in:['requested','accepted','unknown']}},take:100})){lease.assert();await tasks.run('refund:'+refund.id,'refund_reconcile',async check=>{check();const status=await flow.reconcileRefund(refund.orderId,now);return status==='succeeded'||status==='failed'?'complete':'pending';},now,300000);}
                const orders=await this.db.order.findMany({where:{OR:[{status:'created',createdAt:{gte:new Date(+now-7*86400000)}},{status:'delivered',deliveryError:'PROVIDER_ACK_FAILED'}]},orderBy:{createdAt:'asc'},take:100});
                for(const order of orders){lease.assert();await tasks.run('payment:'+order.id,'payment_reconcile',async check=>{check();const r=await flow.refresh(order.userId,order.id,now);const current=await this.db.order.findUniqueOrThrow({where:{id:order.id}});return r.confirmed&&!current.deliveryError?'complete':'pending';},now,300000);}
            }
        }
        catch (e) {
            console.error(JSON.stringify({ module: 'jobs', error: e instanceof Error ? e.name : 'unknown' }));
        }
        finally {
            await lease.release().catch(()=>console.error(JSON.stringify({module:'jobs',error:'LeaseReleaseFailed'})));
        }
    }
}
