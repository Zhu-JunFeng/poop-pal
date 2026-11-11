import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { notFound } from './errors';

const columns = ['id', 'ts', 'dayKey', 'shape', 'feeling', 'durationS', 'placeTag', 'note', 'counted', 'isBackfill', 'createdAt'] as const;
// Quote every cell; prevent spreadsheet applications from evaluating user text.
export function csvCell(value: unknown): string {
    let text = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
    if (/^[\s\uFEFF]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
}
export function serializeRecords(rows: Array<Record<string, unknown>>, format: 'csv' | 'json', now: Date): string {
    const records = rows.map(row => Object.fromEntries(columns.map(k => [k, row[k] ?? null])));
    return format === 'json' ? JSON.stringify({ version: 1, exportedAt: now, timezone: 'Asia/Shanghai', records }, null, 2)
        : '\uFEFF' + [columns.map(csvCell).join(','), ...records.map(row => columns.map(k => csvCell(row[k])).join(','))].join('\r\n');
}
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
@Injectable()
export class Exports {
    async create(tx: Prisma.TransactionClient, userId: string, body: unknown, now: Date) {
        const { format } = z.object({ format: z.enum(['json', 'csv']) }).strict().parse(body);
        const rows = await tx.record.findMany({ where: { userId }, orderBy: [{ ts: 'asc' }, { id: 'asc' }] });
        const token = randomBytes(32).toString('hex');
        const item = await tx.dataExport.create({ data: { userId, format, body: serializeRecords(rows, format, now), tokenHash: hash(token), expiresAt: new Date(+now + 600000), createdAt: now } });
        return { id: item.id, format, records: rows.length, expiresAt: item.expiresAt, downloadPath: `/exports/${item.id}?token=${token}` };
    }
    async download(tx: Prisma.TransactionClient, id: string, token: unknown, now: Date) {
        if (!z.string().uuid().safeParse(id).success || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw notFound();
        const item = await tx.dataExport.findUnique({ where: { id }, include: { user: { select: { deletedAt: true } } } });
        if (!item || item.user.deletedAt || item.expiresAt <= now || !timingSafeEqual(Buffer.from(item.tokenHash, 'hex'), Buffer.from(hash(token), 'hex'))) throw notFound();
        return { body: item.body, format: item.format, filename: `tongtong-records-${item.createdAt.toISOString().slice(0, 10)}.${item.format}` };
    }
}
