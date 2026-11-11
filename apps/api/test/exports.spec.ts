import { csvCell, serializeRecords, Exports } from '../src/exports';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
describe('private raw exports', () => {
    test('preserves explicit zero, null and false without exporting internal fields', () => {
        const data = JSON.parse(serializeRecords([{ durationS: 0, feeling: null, counted: false, note: '私密', userId: 'secret', openid: 'secret' }], 'json', new Date(0)));
        expect(data.records[0]).toMatchObject({ durationS: 0, feeling: null, counted: false, note: '私密' });
        expect(JSON.stringify(data)).not.toContain('secret');
    });
    test.each(['=1+1', '+SUM(A1)', '-1+1', '@SUM(A1)', '  =cmd', '\ttext', '\n=cmd'])('neutralizes spreadsheet formula %s', value => expect(csvCell(value)).toBe('"\'' + value + '"'));
    test('quotes commas, line breaks and quotes; null differs from numeric zero', () => {
        expect(csvCell('一,"二"\n三')).toBe('"一,""二""\n三"');
        expect(csvCell(null)).toBe('""'); expect(csvCell(0)).toBe('"0"');
    });
    test('expired, revoked and incorrect download credentials never return the body', async () => {
        const id = '11111111-1111-4111-8111-111111111111', token = 'a'.repeat(64), now = new Date('2026-11-11');
        const item = { body: 'private', format: 'json', createdAt: now, expiresAt: new Date(+now+1000), tokenHash: createHash('sha256').update(token).digest('hex'), user: { deletedAt: null as Date|null } };
        const lookup = jest.fn().mockResolvedValue(item);
        const tx = { dataExport: { findUnique: lookup } } as unknown as Prisma.TransactionClient;
        const service = new Exports();
        expect((await service.download(tx,id,token,now)).body).toBe('private');
        await expect(service.download(tx,id,'b'.repeat(64),now)).rejects.toThrow();
        await expect(service.download(tx,id,token,item.expiresAt)).rejects.toThrow();
        item.user.deletedAt=now;
        await expect(service.download(tx,id,token,now)).rejects.toThrow();
        lookup.mockResolvedValue(null);
        await expect(service.download(tx,id,token,now)).rejects.toThrow();
    });
});
