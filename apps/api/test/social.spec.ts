import { Social } from '../src/social';
import { Growth } from '../src/growth';
import { Prisma } from '@prisma/client';
test('buddy landing rejects expiration, revocation and missing/deleted owners', async () => {
 const service=new Social({} as Growth), now=new Date('2026-11-11T00:00:00Z');
 const row:any={kind:'buddy',payload:{expiresAt:new Date(+now+1000).toISOString()},user:{id:'owner',deletedAt:null}};
 const tx={share:{findUnique:jest.fn(async()=>row)}} as unknown as Prisma.TransactionClient;
 expect((await service.preview(tx,'scene',now)).user.id).toBe('owner');
 await expect(service.preview(tx,'scene',new Date(+now+1000))).rejects.toThrow();
 row.payload.revoked=true;await expect(service.preview(tx,'scene',now)).rejects.toThrow();
 row.payload.revoked=false;row.user.deletedAt=now;await expect(service.preview(tx,'scene',now)).rejects.toThrow();
 row.user=null;await expect(service.preview(tx,'scene',now)).rejects.toThrow();
});
