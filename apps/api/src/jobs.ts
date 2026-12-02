import {DirectChat} from './direct-chat';
import {TeamChat} from './team-chat';
import {MaintenanceDetails} from './maintenance-details';
import {SettlementRunner} from './settlement-runner';
import {operationalHealth} from './monitoring';
import {RiskRunner} from './risk-runner';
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
import { dayKeyOf, dayStart } from './domain';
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
            const checkOwnership=()=>{lease.assert();check();};
            let settlementComplete = false;
            try {
                settlementComplete = await new SettlementRunner(this.db,this.teams).run(now,checkOwnership);
            } catch (error) {
                checkOwnership();
                console.error(JSON.stringify({module:'jobs.settlement',day,error:error instanceof Error?error.name:'unknown'}));
            }
            // Bound cleanup work before taking the mutation barrier; recheck expiry in the transaction.
            const expiredExports=await this.db.dataExport.findMany({where:{expiresAt:{lte:now}},select:{id:true},take:100});
            const expiredKeys=await this.db.idempotency.findMany({where:{expiresAt:{lt:now}},select:{key:true},take:100});
            const deletedUsers=await this.db.user.findMany({where:{deletedAt:{lt:new Date(+now-7*86400000)},NOT:{openid:{startsWith:'deleted:'}}},select:{id:true},take:100});
            await this.db.$transaction(async (tx) => {
                await tx.$executeRaw `SELECT pg_advisory_xact_lock(734822)`;
                checkOwnership();
                await this.teams.closeBosses(tx,now);
                await new TeamChat().maintenance(tx,this.notify,now);
                await new DirectChat().maintenance(tx,this.notify,now);
                if (settlementComplete && +now >= +dayStart(day) + 1800000) await this.teams.rollover(tx, now);
                checkOwnership();
                if(expiredExports.length)await tx.dataExport.deleteMany({ where: { id:{in:expiredExports.map(r=>r.id)},expiresAt: { lte: now } } });
                if(expiredKeys.length)await tx.idempotency.deleteMany({ where: { key:{in:expiredKeys.map(r=>r.key)},expiresAt: { lt: now } } });
                // Remove direct identifiers after the seven-day tombstone period. Tokens remain revoked.
                for (const u of await tx.user.findMany({ where: { id:{in:deletedUsers.map(r=>r.id)},deletedAt: { lt: new Date(+now - 7 * 86400000) } } })) {
                    if (u.openid.startsWith('deleted:'))
                        continue;
                    await tx.user.update({ where: { id: u.id }, data: { openid: `deleted:${u.id}`, inviteCode: `deleted:${u.id}`, birthday: null } });
                }
                checkOwnership();
            }, { timeout: 45000, maxWait: 5000 });
            const details=new MaintenanceDetails(this.db,this.teams,this.growth,this.notify);
            await new RiskRunner(this.db).run(now,checkOwnership);
            await details.snapshots(now,checkOwnership);
            await details.reports(now,checkOwnership);
            await details.reminders(now,checkOwnership);
            checkOwnership();
            await this.teams.syncRedis();
            for (const n of await this.db.notification.findMany({ where: { status: 'queued' }, take: 100 })) {
                checkOwnership();
                const chatPayload=n.payload as {chatId?:string;teamId?:string;memberId?:string;episode?:number};
                if(n.template==='team_chat'&&!await new TeamChat().eligible(this.db,n.userId,chatPayload.memberId||'',chatPayload.episode||0,now)){await this.db.notification.update({where:{id:n.id},data:{status:'cancelled'}});continue;}
                if(n.template==='direct_chat'&&!await new DirectChat().eligible(this.db,n.userId,chatPayload.chatId||'',chatPayload.episode||0,now)){await this.db.notification.update({where:{id:n.id},data:{status:'cancelled'}});continue;}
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
                    }).text,chatPayload.teamId,chatPayload.chatId);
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
