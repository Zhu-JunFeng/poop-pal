import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { Wechat } from './wechat';
import { dayKeyOf, dayStart, weekKeyOf } from './domain';
import { config } from './config';
import { ensure } from './errors';
export const templates = JSON.parse(process.env.WX_NOTIFY_TEMPLATES || '{}') as Record<string, {
    id: string;
    field: string;
}>;
const copy: Record<string, string> = { daily_remind: '今天还没留下记录。', weekly_report: '本周战报出来了。', rank_up: '圈内的队伍排名有变化。', last_one: '全队就等你一个了。', direct_chat:'队友给你发来新消息，来看看吧。', team_chat:'队友发来新消息，来聊聊吧。' };
@Injectable()
export class Notify {
    constructor(private wx: Wechat) { }
    list() { return { available: Object.keys(templates).length > 0, items: Object.entries(templates).map(([key, t]) => ({ key, id: t.id })), reason: Object.keys(templates).length ? '' : '尚未配置微信订阅消息模板' }; }
    async grant(tx: Prisma.TransactionClient, userId: string, template: string, now: Date) { ensure(!!templates[template] && !!copy[template], '尚未配置此通知'); await tx.notificationGrant.create({ data: { userId, template, createdAt: now } }); return { ok: true }; }
    async history(tx: Prisma.TransactionClient, userId: string) {
        const grants = await tx.notificationGrant.groupBy({ by: ['template'], where: { userId, usedAt: null }, _count: true });
        const items = await tx.notification.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50, select: { id: true, template: true, status: true, createdAt: true } });
        return { remaining: Object.fromEntries(grants.map(g => [g.template, g._count])), items };
    }
    async revoke(tx: Prisma.TransactionClient, userId: string, template: string, now: Date) {
        // Remove only unused local permission; an already claimed delivery cannot be recalled.
        const grants = await tx.notificationGrant.deleteMany({ where: { userId, template, usedAt: null } });
        const queued = await tx.notification.updateMany({ where: { userId, template, status: 'queued' }, data: { status: 'cancelled' } });
        await tx.auditLog.create({ data: { actor: userId, action: 'notification.revoke', targetId: userId, detail: { template, grants: grants.count, cancelled: queued.count }, createdAt: now } });
        return { ok: true, cancelled: queued.count };
    }
    async queue(tx: Prisma.TransactionClient, u: User, template: string, key: string, now: Date) {
        if (!templates[template] || !copy[template] || u.deletedAt)
            return;
        if (await tx.notification.findUnique({ where: { key } }))
            return;
        const day = dayKeyOf(now), start = dayStart(day), week = dayStart(weekKeyOf(day));
        const cap = template === 'daily_remind' ? 3 : 1;
        const since = template === 'rank_up' ? start : week;
        if (await tx.notification.count({ where: { userId: u.id, createdAt: { gte: start }, status: { in: ['queued', 'sent', 'unknown', 'mock'] } } }) >= 2)
            return;
        if (!['team_chat','direct_chat'].includes(template) && await tx.notification.count({ where: { userId: u.id, template, createdAt: { gte: since }, status: { in: ['queued', 'sent', 'unknown', 'mock'] } } }) >= cap)
            return;
        const grant = await tx.notificationGrant.findFirst({ where: { userId: u.id, template, usedAt: null }, orderBy: { createdAt: 'asc' } });
        if (!grant)
            return;
        await tx.notificationGrant.update({ where: { id: grant.id }, data: { usedAt: now } });
        await tx.notification.create({ data: { userId: u.id, template, key, status: 'queued', payload: { text: copy[template] }, createdAt: now } });
    }
    async send(openid: string, template: string, text: string, teamId?:string,chatId?:string) { if (config.WX_MOCK === 'true')
        return 'mock'; const t = templates[template]; if (!t) return 'failed'; const r = await this.wx.json(`https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${await this.wx.token()}`, { touser: openid, template_id: t.id, page: template==='direct_chat'&&chatId?'pages/direct-chat/index?id='+encodeURIComponent(chatId):template==='team_chat'&&teamId?'pages/team-chat/index?id='+encodeURIComponent(teamId):template === 'weekly_report' ? 'pages/team/index' : 'pages/home/index', data: { [t.field]: { value: text } }, miniprogram_state: config.APP_ENV === 'prod' ? 'formal' : 'trial' }); return r.errcode === 0 ? 'sent' : 'failed'; }
}
