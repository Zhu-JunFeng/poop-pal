import {RequestTiming} from '../src/request-timing';
test('diagnostics expose stages and Prisma codes but never messages or query parameters',()=>{
 const t=new RequestTiming();t.mark('connection');t.mark('lock');
 expect(t.failure({code:'P2028',message:'secret',meta:{query:'private'}})).toEqual({phase:'lock',prismaCode:'P2028'});
 expect(t.failure({code:'secret'}).prismaCode).toBeUndefined();
 expect(t.ms.connection).toBeGreaterThanOrEqual(0);
});
