import {Prisma, User} from '@prisma/client';
import {dayKeyOf} from './domain';

// Aggregate only visible members; uncounted normal records still describe their day.
export async function memberRecordSummaries(tx: Prisma.TransactionClient, users: User[], viewer: string, now: Date) {
    const visible = users.filter(u=>u.id===viewer || (u.settings as Record<string,unknown>).visibility!=='self');
    const rows = visible.length ? await tx.record.groupBy({by:['userId'], where:{userId:{in:visible.map(u=>u.id)},dayKey:dayKeyOf(now),isBackfill:false},_count:{_all:true},_max:{ts:true}}) : [];
    return new Map(users.map(u=>{
        const allowed=visible.some(v=>v.id===u.id), row=rows.find(r=>r.userId===u.id);
        return [u.id,{todayCount:allowed?(row?row._count._all:0):null,latestRecordAt:allowed?(row?row._max.ts:null):null}];
    }));
}
