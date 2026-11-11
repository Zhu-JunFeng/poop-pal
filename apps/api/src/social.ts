import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ensure, BizError } from './errors';
import { Growth } from './growth';
@Injectable()
export class Social {
    constructor(private growth: Growth) {}
    async preview(tx: Prisma.TransactionClient, scene: string, now: Date) {
        const link = await tx.share.findUnique({ where: { scene }, include: { user: true } });
        const metadata = link?.payload as { expiresAt?: string; revoked?: boolean } | undefined;
        if (!link || link.kind !== 'buddy' || !link.user || link.user.deletedAt || metadata?.revoked || !metadata?.expiresAt || !(Date.parse(metadata.expiresAt) > +now)) throw new BizError(404,3001,'邀请已失效，请让对方重新生成');
        return { link, user: link.user, expiresAt: metadata.expiresAt };
    }
    async invite(tx: Prisma.TransactionClient, user: User, body: unknown, now: Date) {
        const { refresh } = z.object({ refresh: z.boolean().optional() }).strict().parse(body);
        const links = await tx.share.findMany({ where: { userId: user.id, kind: 'buddy' }, orderBy: { createdAt: 'desc' } });
        if (!refresh) for (const link of links) {
            const data = link.payload as { expiresAt?: string; revoked?: boolean };
            if (!data.revoked && data.expiresAt && Date.parse(data.expiresAt) > +now) return { scene: link.scene, nickname: user.nickname, expiresAt: data.expiresAt };
        }
        await tx.share.updateMany({ where: { userId: user.id, kind: 'buddy' }, data: { payload: { revoked: true } } });
        const expiresAt = new Date(+now + 7 * 86400000).toISOString();
        const link = await tx.share.create({ data: { scene: randomUUID().replace(/-/g, ''), userId: user.id, kind: 'buddy', payload: { expiresAt }, createdAt: now } });
        return { scene: link.scene, nickname: user.nickname, expiresAt };
    }
    async accept(tx: Prisma.TransactionClient, user: User, body: unknown, now: Date) {
        const { scene } = z.object({ scene: z.string().regex(/^[a-f0-9]{32}$/) }).strict().parse(body);
        const { user: inviter } = await this.preview(tx, scene, now);
        ensure(inviter.id !== user.id, '这是你自己的邀请卡');
        const previous = await tx.buddy.findFirst({ where: { OR: [{ aUser: inviter.id, bUser: user.id }, { aUser: user.id, bUser: inviter.id }] } });
        if (previous?.status === 'active') return { id: previous.id, ok: true };
        // The inviter explicitly creates the invitation; the recipient explicitly accepts it.
        const buddy = previous ? await tx.buddy.update({ where: { id: previous.id }, data: { aUser: inviter.id, bUser: user.id, status: 'active', acceptedAt: now } }) : await tx.buddy.create({ data: { aUser: inviter.id, bUser: user.id, status: 'active', acceptedAt: now } });
        await this.growth.evaluate(tx, user, now);
        await this.growth.evaluate(tx, inviter, now);
        await tx.shareEvent.create({ data: { scene, action: 'buddy_accept', createdAt: now } });
        return { id: buddy.id, ok: true };
    }
}
