import { dayKeyOf, dayStart, addDays, RARITY } from '@tongtong/shared';
export * from '@tongtong/shared';
export function localMinutes(ts: Date) { return (ts.getUTCHours() * 60 + ts.getUTCMinutes() + 480) % 1440; }
export function regularMinutes(ts: Date) { return (localMinutes(ts) + 1200) % 1440; }
export function countedRecord(records: Array<{
    ts: Date;
    counted: boolean;
    dayKey: string;
}>, ts: Date, day: string, max: number, interval: number) { return records.filter(r => r.counted && r.dayKey === day).length < max && !records.some(r => Math.abs(+r.ts - +ts) < interval * 1000); }
export function factors(record: {
    ts: Date;
    shape: number;
    feeling: number | null;
    durationS: number | null;
    note: string | null;
}, history: Array<{
    ts: Date;
}>, streak: number, received: number, sent: number) { const t = regularMinutes(record.ts), avg = history.length ? history.reduce((a, r) => a + regularMinutes(r.ts), 0) / history.length : null; const d = avg === null ? null : Math.abs(t - avg); return { A: localMinutes(record.ts) < 360 ? .95 : 1, R: d === null ? .7 : d <= 60 ? 1 : d <= 120 ? .8 : .6, I: Math.min(1, .3 * received + .2 * sent), D: .4 * RARITY[record.shape - 1] + .2 * Number(record.feeling !== null) + .2 * Number(record.durationS !== null) + .2 * Number(!!record.note), C: Math.min(1, streak / 7) }; }
export function withinRecordWindow(ts: Date, now: Date, backfill: boolean) { if (+ts > +now)
    return false; if (!backfill)
    return +now - +ts <= 12 * 3600000; const day = dayKeyOf(ts), today = dayKeyOf(now); return day >= addDays(today, -2) && day < today; }
export function streakAt(days: string[], day: string) { let n = 0; const set = new Set(days); for (let d = day; set.has(d); d = addDays(d, -1))
    n++; return n; }
export function seasonKey(day: string, anchor: string) { const weeks = Math.floor((+dayStart(day) - +dayStart(anchor)) / (7 * 86400000)); return addDays(anchor, Math.floor(weeks / 8) * 56); }
